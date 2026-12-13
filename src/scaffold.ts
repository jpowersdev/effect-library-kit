import * as Arr from "effect/Array"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Option from "effect/Option"
import * as Path from "effect/Path"
import * as Record from "effect/Record"
import * as Schema from "effect/Schema"
import * as Str from "effect/String"
import { resolveKitRoot } from "./sync.ts"

export const ScaffoldPiece = Schema.Literals([
  "oxlint",
  "dprint",
  "tsconfig",
  "jsdocs",
  "changesets",
  "release-workflow"
])
export type ScaffoldPiece = typeof ScaffoldPiece.Type

export const ALL_SCAFFOLD_PIECES: ReadonlyArray<ScaffoldPiece> = [
  "oxlint",
  "dprint",
  "tsconfig",
  "jsdocs",
  "changesets",
  "release-workflow"
]

const PackageMetadataSchema = Schema.Struct({
  exports: Schema.optional(Schema.Record(Schema.String, Schema.Unknown)),
  repository: Schema.optional(
    Schema.Union([
      Schema.String,
      Schema.Struct({ url: Schema.optional(Schema.String) })
    ])
  ),
  "effect-library-kit": Schema.optional(
    Schema.Struct({
      repo: Schema.optional(Schema.String)
    })
  )
})
const PackageMetadataJson = Schema.fromJsonString(PackageMetadataSchema)
const PrettyJson = Schema.fromJsonString(Schema.Unknown, { space: 2 })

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

const parseGitHubRepo = (repository: typeof PackageMetadataSchema.Type["repository"]): string | undefined => {
  const raw = typeof repository === "string" ? repository : repository?.url
  if (raw === undefined) return undefined
  return Str.match(/github\.com[:/]([^/]+\/[^/]+?)(?:\.git)?$/)(raw).pipe(
    Option.flatMap((match) => Option.fromNullishOr(match[1])),
    Option.getOrUndefined
  )
}

const renderChangesetConfig = Effect.fnUntraced(function*(cwd: string) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const pkgPath = path.join(cwd, "package.json")
  let repo: string | undefined
  if (yield* fs.exists(pkgPath)) {
    const raw = yield* fs.readFileString(pkgPath)
    const pkg = yield* Schema.decodeEffect(PackageMetadataJson)(raw)
    repo = pkg["effect-library-kit"]?.repo ?? parseGitHubRepo(pkg.repository)
  }
  const config: Record<string, unknown> = {
    $schema: "https://unpkg.com/@changesets/config@4.0.1/schema.json",
    baseBranch: "main",
    access: "public",
    format: "auto",
    changelog: repo === undefined
      ? "@changesets/cli/changelog"
      : ["@changesets/changelog-github", { repo }],
    commit: false,
    ignore: [],
    fixed: [],
    linked: [],
    updateInternalDependencies: "patch",
    privatePackages: {
      version: false,
      tag: false
    }
  }
  const encoded = yield* Schema.encodeEffect(PrettyJson)(config)
  return `${encoded}\n`
})

const collectExportStrings = (value: unknown, out: Array<string>): void => {
  if (typeof value === "string") {
    out.push(value)
  } else if (value !== null && typeof value === "object") {
    for (const nested of Record.values(value as Record<string, unknown>)) {
      collectExportStrings(nested, out)
    }
  }
}

const deriveJsdocsInclude = Effect.fnUntraced(function*(cwd: string) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const pkgPath = path.join(cwd, "package.json")
  const fallback = ["src/*.ts", "src/**/*.ts"]
  if (!(yield* fs.exists(pkgPath))) return fallback

  const raw = yield* fs.readFileString(pkgPath)
  const pkg = yield* Schema.decodeEffect(PackageMetadataJson)(raw)
  const exportsMap = pkg.exports
  if (exportsMap === undefined) return fallback

  const entries = Record.toEntries(exportsMap)
  const hasWildcard = Arr.some(entries, ([subpath, value]) => value !== null && Str.includes("*")(subpath))
  if (hasWildcard) return fallback

  const derived: Array<string> = []
  for (const [, value] of entries) {
    if (value === null) continue
    const targets: Array<string> = []
    collectExportStrings(value, targets)
    for (const target of targets) {
      const normalized = Str.replace(/^\.\//, "")(target)
      if (Str.startsWith("dist/")(normalized) && Str.endsWith(".js")(normalized)) {
        derived.push(Str.replace(/\.js$/, ".ts")(Str.replace(/^dist\//, "src/")(normalized)))
      } else if (
        Str.startsWith("src/")(normalized) && Str.endsWith(".ts")(normalized) && !Str.endsWith(".d.ts")(normalized)
      ) {
        derived.push(normalized)
      }
    }
  }

  const unique = Arr.dedupe(derived)
  return unique.length > 0 ? unique : fallback
})

const ensureDataIgnored = Effect.fnUntraced(function*(cwd: string) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const gitignorePath = path.join(cwd, ".gitignore")
  if (!(yield* fs.exists(gitignorePath))) {
    yield* fs.writeFileString(gitignorePath, ".data/\n")
    return true
  }
  const content = yield* fs.readFileString(gitignorePath)
  const lines = Arr.map(Str.split("\n")(content), (line) => Str.trim(line))
  if (Arr.contains(lines, ".data/") || Arr.contains(lines, ".data")) {
    return false
  }
  const suffix = content === "" || Str.endsWith("\n")(content) ? ".data/\n" : "\n.data/\n"
  yield* fs.writeFileString(gitignorePath, `${content}${suffix}`)
  return true
})

/** @stability unstable */
export const scaffold = Effect.fnUntraced(function*(options: {
  readonly cwd: string
  readonly pieces: ReadonlyArray<ScaffoldPiece>
  readonly force: boolean
}) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const kitRoot = yield* resolveKitRoot()

  const files: Array<readonly [string, string]> = []
  const warnings: Array<string> = []
  const skipped: Array<string> = []
  const written: Array<string> = []

  for (const piece of options.pieces) {
    switch (piece) {
      case "oxlint": {
        const hasLegacyRc = yield* fs.exists(path.join(options.cwd, ".oxlintrc.json"))
        if (hasLegacyRc && !options.force) {
          skipped.push("oxlint.config.ts")
          warnings.push(
            "Found existing .oxlintrc.json — skipped oxlint.config.ts to avoid duplicate config errors. Migrate or remove .oxlintrc.json, or re-run with --force."
          )
        } else {
          if (hasLegacyRc) {
            warnings.push("Existing .oxlintrc.json detected — remove it so oxlint does not fail on both config files.")
          }
          files.push(["oxlint.config.ts", OXLINT_TEMPLATE])
        }
        break
      }
      case "dprint":
        files.push(["dprint.json", DPRINT_TEMPLATE])
        break
      case "tsconfig":
        files.push(["tsconfig.json", TSCONFIG_TEMPLATE])
        files.push(["tsconfig.build.json", TSCONFIG_BUILD_TEMPLATE])
        break
      case "jsdocs": {
        const include = yield* deriveJsdocsInclude(options.cwd)
        const config = {
          tsconfig: "tsconfig.json",
          include,
          exclude: ["src/internal/**"],
          output: ".data/jsdocs.json"
        }
        const encoded = yield* Schema.encodeEffect(PrettyJson)(config)
        files.push(["jsdocs.config.json", `${encoded}\n`])
        if (yield* ensureDataIgnored(options.cwd)) {
          written.push(".gitignore")
        }
        break
      }
      case "changesets": {
        const rendered = yield* renderChangesetConfig(options.cwd)
        files.push([path.join(".changeset", "config.json"), rendered])
        break
      }
      case "release-workflow": {
        const workflow = yield* fs.readFileString(path.join(kitRoot, "templates", "release.yml"))
        files.push([path.join(".github", "workflows", "release.yml"), workflow])
        break
      }
    }
  }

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

  return { written, skipped, warnings }
})
