#!/usr/bin/env python3
"""List the open PRs that need something from mu now, each with an action: review, ship, or notify.

Exits 1 when there are none, so it also serves as the automation's precheck.

usage: candidates.py <owner/repo> [<owner/repo> ...]
"""
import json
import re
import subprocess
import sys
from datetime import datetime, timedelta, timezone

OWNER = "wwwyo"
REVIEWER = "mu-wwwy"
# They fix their own PRs from the threads on GitHub, so mu neither pushes to their branches nor tells the owner.
TEAM_AGENTS = {"wwwyo-muse", REVIEWER}
# The worker posts as whichever account gh holds on the PC.
WORKER_ACCOUNTS = {OWNER, REVIEWER}
# mu's GitHub trigger reviews most pushes. The patrol only picks up what the trigger missed.
REVIEW_AFTER = timedelta(minutes=15)
STALLED_AFTER = timedelta(hours=1)
MAX_REPAIRS = 3

QUERY = """query($owner:String!,$repo:String!){repository(owner:$owner,name:$repo){
 pullRequests(states:OPEN,first:50,orderBy:{field:CREATED_AT,direction:ASC}){nodes{
  number title url isDraft mergeable updatedAt headRefOid baseRefName author{login __typename}
  reviewThreads(first:100){totalCount nodes{isResolved comments(last:30){nodes{createdAt author{login __typename}}}}}
  comments(last:100){nodes{author{login} body createdAt}}
  reviews(last:100){nodes{author{login} body createdAt}}
  commits(last:1){nodes{commit{statusCheckRollup{state}}}}}}}}"""


def when(text):
    return datetime.fromisoformat(text.replace("Z", "+00:00"))


def markers(pr, name, authors):
    """(value, time) of each `<name>: <value>` line that one of the authors posted on the PR."""
    line = re.compile(rf"^{name}: (.+?)\s*$", re.M)
    return [(value, when(p["createdAt"])) for p in pr["comments"]["nodes"] + pr["reviews"]["nodes"]
            if (p["author"] or {}).get("login") in authors for value in line.findall(p["body"])]


def answered(thread, reviewed_at):
    """Whether a person wrote in the open thread after mu's last review."""
    return any((c["author"] or {}).get("__typename") == "User" and c["author"]["login"] != REVIEWER
               and when(c["createdAt"]) > reviewed_at for c in thread["comments"]["nodes"])


def decide(pr, now):
    """(action, what the PR waits on), or (None, [])."""
    author, head = pr["author"] or {}, pr["headRefOid"]
    is_bot = author.get("__typename") == "Bot"
    # PRs by anyone else are never run on mu's PC: some of these repos are public.
    if pr["isDraft"] or pr["mergeable"] == "UNKNOWN" or not (is_bot or author.get("login") in TEAM_AGENTS | {OWNER}):
        return None, []
    quiet = now - when(pr["updatedAt"])
    checks = (pr["commits"]["nodes"][0]["commit"]["statusCheckRollup"] or {}).get("state")
    threads = pr["reviewThreads"]
    open_threads = [t for t in threads["nodes"] if not t["isResolved"]]
    reviews = markers(pr, "reviewed-head", {REVIEWER})
    reviewed = any(value == head for value, _ in reviews)
    reviewed_at = max((t for _, t in reviews), default=datetime.min.replace(tzinfo=timezone.utc))
    verdicts = [value for value, _ in markers(pr, "shipping-head", WORKER_ACCOUNTS) if value.startswith(head)]

    waits = []
    if pr["mergeable"] == "CONFLICTING":
        waits.append("conflict")
    if checks in ("FAILURE", "ERROR"):
        waits.append("failed checks")
    if not waits and (not reviewed or any(answered(t, reviewed_at) for t in open_threads)):
        ready = checks in (None, "SUCCESS") and quiet >= REVIEW_AFTER
        return ("review", []) if ready else (None, [])
    if open_threads or threads["totalCount"] > len(threads["nodes"]):
        waits.append("open threads")
    if verdicts and verdicts[-1].endswith("FAIL"):
        waits.append("Shipping FAIL")

    if not waits:
        return ("ship", []) if checks in (None, "SUCCESS") and not verdicts else (None, [])
    if quiet < STALLED_AFTER or author.get("login") in TEAM_AGENTS:
        return None, []
    repairs = [value for value, _ in markers(pr, "repair-head", WORKER_ACCOUNTS)]
    repairable = {"conflict", "failed checks"} if is_bot else {"conflict"}
    if set(waits) <= repairable and head not in repairs and len(repairs) < MAX_REPAIRS:
        return "ship", waits
    told = any(value == head for value, _ in markers(pr, "stalled-head", WORKER_ACCOUNTS))
    return (None, []) if told else ("notify", waits)


def open_prs(name):
    owner, repo = name.split("/")
    out = subprocess.run(["gh", "api", "graphql", "-f", f"owner={owner}", "-f", f"repo={repo}", "-f", f"query={QUERY}"],
                         check=True, capture_output=True, text=True).stdout
    return json.loads(out)["data"]["repository"]["pullRequests"]["nodes"]


def main(repos):
    found, failed, now = [], False, datetime.now(timezone.utc)
    for repo in repos:
        try:
            prs = open_prs(repo)
        except (subprocess.CalledProcessError, KeyError, TypeError, ValueError) as e:
            print(f"{repo}: {getattr(e, 'stderr', None) or e!r}", file=sys.stderr)
            failed = True
            continue
        for p in prs:
            action, waits = decide(p, now)
            if action:
                found.append({"action": action, "waits_on": waits, "repo": repo, "number": p["number"],
                              "title": p["title"], "url": p["url"], "head": p["headRefOid"], "base": p["baseRefName"]})
    print(json.dumps(found, ensure_ascii=False, indent=1))
    return 0 if found else 2 if failed else 1


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    sys.exit(main(sys.argv[1:]))
