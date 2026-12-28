---
'nuxt-layerscope': minor
---

`drift` now says when the config is looser than on the base ref, for example a wider `allow` or a rule that is `off`, and lists the errors that this hides. The new `--fail-on-loosening` flag (and the action input `fail-on-loosening`) fails the run then; the label `layerscope: accept loosening` accepts it on a pull request.
