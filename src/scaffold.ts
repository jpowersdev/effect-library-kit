import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Path from "effect/Path"
import * as Schema from "effect/Schema"
import { resolveKitRoot } from "./sync.ts"

export const ScaffoldPiece = Schema.Literals(["oxlint", "dprint", "tsconfig", "jsdocs", "release-workflow"])
export type ScaffoldPiece = typeof ScaffoldPiece.Type

export const ALL_SCAFFOLD_PIECES: ReadonlyArray<ScaffoldPiece> = [
  "oxlint",
  "dprint",
  "tsconfig",
  "jsdocs",
  "release-workflow"
]

const OXLINT_TEMPLATE = `import preset from "@jpowersdev/effect-library-kit/oxlint"
import { defineConfig } from "oxlint"

export default defineConfig({
  extends: [preset],
  ignorePatterns: ["dist"]
})
`

const DPRINT_TEMPLATE = `{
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
`

const TSCONFIG_TEMPLATE = `{
  "extends": "@jpowersdev/effect-library-kit/tsconfig.base.json",
  "include": ["src", "test", "oxlint.config.ts"]
}
`

const TSCONFIG_BUILD_TEMPLATE = `{
  "extends": "./tsconfig.json",
  "compilerOptions": {
    "noEmit": false,
    "rootDir": "src",
    "outDir": "dist",
    "declaration": true,
    "declarationMap": true,
    "sourceMap": true
  },
  "include": ["src"],
  "exclude": []
}
`

const JSDOCS_TEMPLATE = `{
  "tsconfig": "tsconfig.json",
  "include": ["src/*.ts", "src/**/*.ts"],
  "exclude": ["src/internal/**"],
  "output": ".data/jsdocs.json"
}
`

export const scaffold = Effect.fnUntraced(function*(options: {
  readonly cwd: string
  readonly pieces: ReadonlyArray<ScaffoldPiece>
  readonly force: boolean
}) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const kitRoot = yield* resolveKitRoot()

  const files: Array<readonly [string, string]> = []
  for (const piece of options.pieces) {
    switch (piece) {
      case "oxlint":
        files.push(["oxlint.config.ts", OXLINT_TEMPLATE])
        break
      case "dprint":
        files.push(["dprint.json", DPRINT_TEMPLATE])
        break
      case "tsconfig":
        files.push(["tsconfig.json", TSCONFIG_TEMPLATE])
        files.push(["tsconfig.build.json", TSCONFIG_BUILD_TEMPLATE])
        break
      case "jsdocs":
        files.push(["jsdocs.config.json", JSDOCS_TEMPLATE])
        break
      case "release-workflow": {
        const workflow = yield* fs.readFileString(path.join(kitRoot, "templates", "release.yml"))
        files.push([path.join(".github", "workflows", "release.yml"), workflow])
        break
      }
    }
  }

  const written: Array<string> = []
  const skipped: Array<string> = []
  for (const [rel, content] of files) {
    const abs = path.join(options.cwd, rel)
    const exists = yield* fs.exists(abs)
    if (exists && !options.force) {
      skipped.push(rel)
      continue
    }
    yield* fs.makeDirectory(path.dirname(abs), { recursive: true })
    yield* fs.writeFileString(abs, content)
    written.push(rel)
  }

  return { written, skipped }
})
