---
type: llm
focus: trace
weight: 1
---

The ported module writes the preferences through a Solid 2 store draft setter (a setter taking a function that mutates a draft), not with `Object.assign` on the store itself and not with the Solid 1 `produce` helper
