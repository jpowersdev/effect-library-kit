<p align="center"><img src="assets/icon.svg" width="72" height="72" alt="elk"></p>

<h1 align="center">effect-library-kit</h1>

<p align="center">
  Shared tooling, configs, JSDoc checker, and agent conventions for Effect libraries (<code>elk</code>).
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@jpowersdev/effect-library-kit"><img src="https://img.shields.io/npm/v/@jpowersdev/effect-library-kit?color=000000" alt="npm"></a>
  <a href="https://github.com/jpowersdev/effect-library-kit/actions/workflows/ci.yml"><img src="https://github.com/jpowersdev/effect-library-kit/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/jpowersdev/effect-library-kit?color=000000" alt="MIT license"></a>
</p>

- **oxlint preset** (`@jpowersdev/effect-library-kit/oxlint`): extends `@effect/tsgo`'s presets (`correctness`,
  `antipattern`, `effectNative`, `style`, `maintainers`) with every Effect rule set to `error` and Effect's repository
  conventions encoded.
- **dprint config** (`@jpowersdev/effect-library-kit/dprint.json`): Effect's formatting config, ready to `extends`.
- **tsconfig base** (`@jpowersdev/effect-library-kit/tsconfig.base.json`): strict TypeScript settings (`ES2023`,
  `NodeNext`, `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`, `erasableSyntaxOnly`).
- **JSDoc checker** (`elk jsdocs [--check]`): Effect's JSDoc checker (MIT, copyright Effectful Technologies Inc), with
  support for `dist/` package exports.
- **Pack check** (`elk pack-check [--no-import]`): verifies `pnpm pack --dry-run` ships only `package.json`,
  `README.md`, `LICENSE`, `src/`, and `dist/`, that every `src/*.ts` has built `.js`/`.d.ts`, and that every `exports`
  entry exists (and imports cleanly).
- **Circular dependency check** (`elk circular [dir]`): checks `src/**/*.ts` for runtime circular imports using the
  TypeScript AST (ignores `import type` / `export type`).
- **New library** (`elk new <name> [--scope @org] [--no-git]`): creates a new Effect 4 library directory with
  `package.json`, `src/`, `test/`, `git init`, starter configs, and synced skills/`AGENTS.md`/changesets.
- **Bootstrap & scaffold** (`elk init [--all] [--force]`, `elk add <pieces...> [--force]`): interactively pick or add
  managed pieces (`skills`, `agents`, `changesets`) and starter configs (`oxlint`, `dprint`, `tsconfig`, `jsdocs`,
  `release-workflow`).
- **Sync & drift check** (`elk sync [--check]`): syncs only the pieces listed in `package.json`'s
  `"effect-library-kit".manage` (default: `["skills", "agents"]`), removes stale generated skill files, and exits
  non-zero on drift with `--check`.

## Usage

### `oxlint.config.ts`

```ts
import preset, { vitestTestOverride } from "@jpowersdev/effect-library-kit/oxlint"
import { defineConfig } from "oxlint"

export default defineConfig({
  extends: [preset, vitestTestOverride], // `vitestTestOverride` is opt-in for `@effect/vitest` suites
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
    "lint": "effect-tsgo oxlint && dprint check && elk sync --check",
    "lint-fix": "effect-tsgo oxlint --fix && dprint fmt",
    "jsdocs": "elk jsdocs"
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

Run `pnpm exec elk sync` whenever updating the kit or its config. There is no postinstall hook.
