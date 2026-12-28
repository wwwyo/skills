# break-ui の適応意図

自動で読まれる skill を減らすため、`disable-model-invocation: true` を付けて command only にする。core の入口 mode の playbook から `../<name>/SKILL.md` で辿られる。本文は原本のまま保つ。ただし、この repo に無い skill への言及は外す。開けない skill を agent に探させないため。

範囲外の説明で core plugin の mode（Prototype playbook）を名指ししない（別 plugin の skill は名前でも参照しない）。
