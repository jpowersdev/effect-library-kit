---
"@jpowersdev/effect-library-kit": patch
---

Bundle `typescript@^5.9.3` as a direct dependency (instead of a peerDependency) so `elk jsdocs` and `elk circular` work in TypeScript 7 repositories, report unexpected CLI errors/defects to stderr instead of exiting silently, and default `elk new` to `typescript@^7.0.2`.
