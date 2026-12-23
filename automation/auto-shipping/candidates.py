#!/usr/bin/env python3
"""List the open PRs that need something from the patrol now, each with an action: review, ship, or notify.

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
# GitHub Apps whose PRs may run on the patrol's machine. Any other App or person may not: some of these repos are public.
DEPENDENCY_BOTS = {"dependabot", "renovate"}
BOTS = DEPENDENCY_BOTS | {"wwwyo-skillctrl-update"}
# They pick up their own PRs from the threads on GitHub, so the owner is not told.
TEAM_AGENTS = {"wwwyo-muse", REVIEWER}
# The worker posts as whichever account gh holds on the PC.
WORKER_ACCOUNTS = {OWNER, REVIEWER}
# The reviewer's GitHub trigger reviews most pushes. The patrol only picks up what the trigger missed.
REVIEW_AFTER = timedelta(minutes=15)
STALLED_AFTER = timedelta(hours=1)

QUERY = """query($owner:String!,$repo:String!){repository(owner:$owner,name:$repo){
 pullRequests(states:OPEN,first:50,orderBy:{field:CREATED_AT,direction:ASC}){nodes{
  number title url isDraft mergeable updatedAt reviewDecision headRefOid baseRefName author{login __typename}
  reviewThreads(first:100){totalCount nodes{isResolved comments(last:30){nodes{createdAt author{login __typename}}}}}
  comments(last:100){nodes{author{login} body createdAt}}
  reviews(last:100){nodes{author{login} body createdAt state}}
  commits(last:1){nodes{commit{statusCheckRollup{state
   contexts(first:100){nodes{__typename ... on CheckRun{conclusion completedAt} ... on StatusContext{state createdAt}}}}}}}}}}}"""


def when(text):
    return datetime.fromisoformat(text.replace("Z", "+00:00"))


def markers(pr, name, authors):
    """(value, time) of each `<name>: <value>` line that one of the authors posted on the PR, oldest first."""
    line = re.compile(rf"^{name}: (.+?)\s*$", re.M)
    found = [(value, when(p["createdAt"])) for p in pr["comments"]["nodes"] + pr["reviews"]["nodes"]
             if (p["author"] or {}).get("login") in authors for value in line.findall(p["body"])]
    return sorted(found, key=lambda m: m[1])


def for_head(pr, name, authors):
    """The word after the current head in the newest such line, and when it was posted, or (None, None)."""
    found = [(value.split()[1:], at) for value, at in markers(pr, name, authors) if value.split()[0] == pr["headRefOid"]]
    return (" ".join(found[-1][0]), found[-1][1]) if found else (None, None)


def answered(threads, reviewed_at):
    """Whether a person wrote in a thread after the last review."""
    return any((c["author"] or {}).get("__typename") == "User" and c["author"]["login"] != REVIEWER
               and when(c["createdAt"]) > reviewed_at for t in threads for c in t["comments"]["nodes"])


def failed_at(rollup):
    """When the newest failed check ended."""
    ends = [c.get("completedAt") or c.get("createdAt") for c in rollup["contexts"]["nodes"]
            if (c.get("conclusion") or c.get("state")) in ("FAILURE", "ERROR", "TIMED_OUT", "STARTUP_FAILURE", "ACTION_REQUIRED", "CANCELLED")]
    return max((when(t) for t in ends if t), default=None)


def decide(pr, now):
    """(action, what the PR waits on), or (None, [])."""
    login, kind = (pr["author"] or {}).get("login"), (pr["author"] or {}).get("__typename")
    if pr["isDraft"] or pr["mergeable"] == "UNKNOWN" or login not in (BOTS if kind == "Bot" else TEAM_AGENTS | {OWNER}):
        return None, []
    rollup = pr["commits"]["nodes"][0]["commit"]["statusCheckRollup"] or {"state": None, "contexts": {"nodes": []}}
    threads = pr["reviewThreads"]
    open_threads = [t for t in threads["nodes"] if not t["isResolved"]]
    review, reviewed_at = for_head(pr, "reviewed-head", {REVIEWER})
    shipping, shipped_at = for_head(pr, "shipping-head", WORKER_ACCOUNTS)
    told, _ = for_head(pr, "stalled-head", WORKER_ACCOUNTS)
    updated = when(pr["updatedAt"])

    if shipping == "ASK":
        return ("notify", ["owner"]) if told is None else (None, [])
    # A head that the worker pushed is a repair or a rebase of a reviewed one, so it needs no new review.
    # A thread closed without a new commit still goes back to the reviewer, who found it.
    if review is None:
        needs_review = shipping is None
    else:
        needs_review = answered(threads["nodes"], reviewed_at) or (review != "LGTM" and not open_threads)
    if needs_review:
        return ("review", []) if now - updated >= REVIEW_AFTER else (None, [])

    waits = {}
    if open_threads or threads["totalCount"] > len(threads["nodes"]):
        waits["open threads"] = max((when(c["createdAt"]) for t in open_threads for c in t["comments"]["nodes"]), default=updated)
    # Shipping repairs a failed check only on a dependency bot's PR, and a conflict on any PR.
    if rollup["state"] in ("FAILURE", "ERROR") and login not in DEPENDENCY_BOTS:
        waits["failed checks"] = failed_at(rollup) or updated
    if pr["reviewDecision"] == "CHANGES_REQUESTED":
        waits["changes requested"] = max((when(r["createdAt"]) for r in pr["reviews"]["nodes"] if r["state"] == "CHANGES_REQUESTED"), default=updated)
    if shipping == "FAIL":
        waits["Shipping FAIL"] = shipped_at
    elif shipping is not None:
        waits["Shipping not finished"] = shipped_at

    if not waits:
        return ("ship", []) if rollup["state"] not in ("PENDING", "EXPECTED") else (None, [])
    if now - max(waits.values()) < STALLED_AFTER or told is not None or login in TEAM_AGENTS:
        return None, []
    return "notify", list(waits)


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
