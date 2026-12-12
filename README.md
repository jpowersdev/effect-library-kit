# @jpowersdev/effect-library-kit

Shared tooling and agent conventions for Effect libraries:

- **oxlint preset** (`@jpowersdev/effect-library-kit/oxlint`): extends `@effect/tsgo`'s presets (`correctness`,
  `antipattern`, `effectNative`, `style`, `maintainers`) with every Effect rule set to `error` and Effect's repository
  conventions encoded.
- **dprint config** (`@jpowersdev/effect-library-kit/dprint.json`): Effect's formatting config, ready to `extends`.
- **tsconfig base** (`@jpowersdev/effect-library-kit/tsconfig.base.json`): strict TypeScript settings (`ES2023`,
  `NodeNext`, `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`, `erasableSyntaxOnly`).
- **JSDoc checker** (`effect-jsdocs` bin): Effect's JSDoc checker (MIT, copyright Effectful Technologies Inc), with
  support for `dist/` package exports.
- **Agent skills & `AGENTS.md` sync** (`effect-library-kit sync [--check]`): vendors `.agents/skills/jsdocs` and
  maintains a marked conventions block in `AGENTS.md`.

## Usage

### `oxlint.config.ts`

```ts
import preset from "@jpowersdev/effect-library-kit/oxlint"
import { defineConfig } from "oxlint"

export default defineConfig({
  extends: [preset],
  ignorePatterns: ["dist"]
})
```

### `dprint.json`

```json
{
  "$schema": "https://dprint.dev/schemas/v0.json",
  "extends": "./node_modules/@jpowersdev/effect-library-kit/dprint.json",
  "incremental": true,
  "includes": ["**/*.{ts,tsx,js,jsx,json,md}"],
  "excludes": [
    "**/dist",
    "**/build",
    "**/CHANGELOG.md",
    "**/.*",
    "!.agents",
    "!.agents/**/*",
    "!.changeset",
    "!.changeset/**/*",
    "!.github",
    "!.github/**/*"
  ]
}
```

### `tsconfig.json`

```json
{
  "extends": "@jpowersdev/effect-library-kit/tsconfig.base.json",
  "include": ["src", "test", "oxlint.config.ts"]
}
```

### `package.json` scripts and optional config

```json
{
  "scripts": {
    "check": "tsrs --noEmit",
    "lint": "effect-tsgo oxlint && dprint check && effect-library-kit sync --check",
    "lint-fix": "effect-tsgo oxlint --fix && dprint fmt",
    "jsdocs": "effect-jsdocs"
  },
  "effect-library-kit": {
    "jsdocs": {
      "stabilityNote": "Optional package-specific stability guidance.",
      "thirdPartyNote": "Optional note about wrapped third-party dependencies.",
      "publicImports": ["@scope/pkg", "effect"]
    }
  }
}
```

Run `pnpm exec effect-library-kit sync` whenever updating the kit or its config. There is no postinstall hook.
