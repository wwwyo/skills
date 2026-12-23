---
name: baku
description: "Model, edit, animate, and render 3D scenes headlessly with the `ba` CLI of Baku. Use to build or change a .blend or glTF asset, render stills or sequences of a scene, or bake textures and physics."
disable-model-invocation: true
---

# Baku

[Baku](https://github.com/anomalyco/baku) ships a skill inside each release, written for that release's commands. Read the one from the installed `ba` and follow it:

```sh
cat "$(dirname "$(realpath "$(mise which ba 2>/dev/null || command -v ba)")")/../skills/baku/SKILL.md"
```

Its `references/` sit beside it. `ba guide` prints the same release's command guide.
