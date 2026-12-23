---
name: baku
description: "Model, edit, animate, and render 3D scenes headlessly with the `ba` CLI of Baku. Use to build or change a .blend or glTF asset, render stills or sequences of a scene, or bake textures and physics. Needs `ba` on the machine."
disable-model-invocation: true
---

# Baku

[Baku](https://github.com/anomalyco/baku) ships a skill inside each release, written for that release's commands. Read the one from the installed `ba` and follow it:

```sh
ba="$(mise which ba 2>/dev/null || command -v ba)" &&
  cat "$(dirname "$(realpath "$ba")")/../skills/baku/SKILL.md" ||
  echo "Baku is not installed on this machine" >&2
```

Its `references/` sit beside it. `ba guide` prints the same release's command guide.

When it reports that Baku is not installed, stop and pass that on.

In a sandboxed Claude Code session, make each `ba` call the whole Bash command, because one joined to a heredoc, pipe, redirect, or `cd` runs in the sandbox and can't open a session. Write the script to a file and pass its absolute path: `ba --session <name> script /abs/path.js`.
