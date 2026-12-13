import * as Arr from "effect/Array"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Option from "effect/Option"
import * as Order from "effect/Order"
import * as Path from "effect/Path"
import type * as PlatformError from "effect/PlatformError"
import * as Record from "effect/Record"
import * as Schema from "effect/Schema"
import * as Str from "effect/String"

export const ManagedPiece = Schema.Literals(["skills", "agents", "changesets"])
export type ManagedPiece = typeof ManagedPiece.Type

export const ALL_MANAGED_PIECES: ReadonlyArray<ManagedPiece> = ["skills", "agents", "changesets"]
export const DEFAULT_MANAGED_PIECES: ReadonlyArray<ManagedPiece> = ["skills", "agents"]

const JsdocsConfigSchema = Schema.Struct({
  testNote: Schema.optional(Schema.String),
  sinceNote: Schema.optional(Schema.String),
  stabilityNote: Schema.optional(Schema.String),
  thirdPartyNote: Schema.optional(Schema.String),
  examplesRunnerNote: Schema.optional(Schema.String),
  nonExecutableExampleNote: Schema.optional(Schema.String),
  publicImports: Schema.String.pipe(Schema.Array, Schema.optional)
})

const KitConfigSchema = Schema.Struct({
  manage: ManagedPiece.pipe(Schema.Array, Schema.optional),
  repo: Schema.optional(Schema.String),
  jsdocs: Schema.optional(JsdocsConfigSchema)
})

const TargetPackageJsonSchema = Schema.Struct({
  name: Schema.optional(Schema.String),
  repository: Schema.optional(
    Schema.Union([
      Schema.String,
      Schema.Struct({ url: Schema.optional(Schema.String) })
    ])
  ),
  "effect-library-kit": Schema.optional(KitConfigSchema)
})

const KitPackageJsonSchema = Schema.Struct({
  name: Schema.String,
  version: Schema.String
})

const UnknownJson = Schema.fromJsonString(Schema.Unknown)
const PrettyJson = Schema.fromJsonString(Schema.Unknown, { space: 2 })
const TargetPackageJson = Schema.fromJsonString(TargetPackageJsonSchema)
const KitPackageJson = Schema.fromJsonString(KitPackageJsonSchema)

const START_MARKER = "<!-- effect-library-kit:start -->"
const END_MARKER = "<!-- effect-library-kit:end -->"

/** @stability unstable */
export const resolveKitRoot = Effect.fnUntraced(function*() {
  const path = yield* Path.Path
  const here = yield* path.fromFileUrl(new URL(import.meta.url))
  return path.resolve(path.dirname(here), "..")
})

const parseGitHubRepo = (repository: typeof TargetPackageJsonSchema.Type["repository"]): string | undefined => {
  const raw = typeof repository === "string" ? repository : repository?.url
  if (raw === undefined) return undefined
  return Str.match(/github\.com[:/]([^/]+\/[^/]+?)(?:\.git)?$/)(raw).pipe(
    Option.flatMap((match) => Option.fromNullishOr(match[1])),
    Option.getOrUndefined
  )
}

const formatNote = (value: string | undefined): string => {
  if (value === undefined) return ""
  const trimmed = Str.trim(value)
  return trimmed === "" ? "" : ` ${trimmed}`
}

const renderTemplate = (source: string, vars: Record<string, string>): string => {
  let out = source
  for (const [key, value] of Record.toEntries(vars)) {
    out = Str.replaceAll(`{{${key}}}`, value)(out)
  }
  return out
}

const withHeader = (content: string, header: string): string => {
  if (Str.startsWith("---\n")(content)) {
    const rest = Str.slice(4)(content)
    const end = Str.indexOf("\n---\n")(rest)
    if (Option.isSome(end)) {
      const split = 4 + end.value + 5
      return `${Str.slice(0, split)(content)}\n${header}\n${Str.slice(split)(content)}`
    }
  }
  return `${header}\n\n${content}`
}

const renderAgentsMd = (existing: string | undefined, block: string, header: string): string => {
  const wrapped = `${START_MARKER}\n${header}\n\n${Str.trim(block)}\n\n${END_MARKER}`
  if (existing === undefined) return `${wrapped}\n`
  const start = Str.indexOf(START_MARKER)(existing)
  const end = Str.indexOf(END_MARKER)(existing)
  if (Option.isSome(start) && Option.isSome(end) && end.value >= start.value) {
    return `${Str.slice(0, start.value)(existing)}${wrapped}${Str.slice(end.value + END_MARKER.length)(existing)}`
  }
  const trimmed = Str.trimEnd(existing)
  return trimmed === "" ? `${wrapped}\n` : `${trimmed}\n\n${wrapped}\n`
}

const renderChangesetConfig = Effect.fnUntraced(function*(repo: string | undefined) {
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

const listFiles = (
  fs: FileSystem.FileSystem,
  path: Path.Path,
  dir: string,
  prefix = ""
): Effect.Effect<Array<string>, PlatformError.PlatformError> =>
  Effect.gen(function*() {
    const entries = yield* fs.readDirectory(dir)
    const sorted = Arr.sort(entries, Order.String)
    const results: Array<string> = []
    for (const name of sorted) {
      const full = path.join(dir, name)
      const rel = prefix === "" ? name : path.join(prefix, name)
      const info = yield* fs.stat(full)
      if (info.type === "Directory") {
        const nested = yield* listFiles(fs, path, full, rel)
        for (const item of nested) results.push(item)
      } else {
        results.push(rel)
      }
    }
    return results
  })

const readTargetPackageJson = Effect.fnUntraced(function*(cwd: string) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const pkgPath = path.join(cwd, "package.json")
  const exists = yield* fs.exists(pkgPath)
  if (!exists) return undefined
  const raw = yield* fs.readFileString(pkgPath)
  return yield* Schema.decodeEffect(TargetPackageJson)(raw)
})

export const updateManagedPieces = Effect.fnUntraced(function*(
  cwd: string,
  addPieces: ReadonlyArray<ManagedPiece>
) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const pkgPath = path.join(cwd, "package.json")
  const exists = yield* fs.exists(pkgPath)
  const raw = exists ? yield* fs.readFileString(pkgPath) : "{}\n"
  const parsed = yield* Schema.decodeEffect(UnknownJson)(raw)
  const obj: Record<string, unknown> = typeof parsed === "object" && parsed !== null
    ? { ...(parsed as Record<string, unknown>) }
    : {}
  const existingKit = typeof obj["effect-library-kit"] === "object" && obj["effect-library-kit"] !== null
    ? { ...(obj["effect-library-kit"] as Record<string, unknown>) }
    : {}
  const rawManage = existingKit["manage"]
  const currentManage = Arr.isArray(rawManage)
    ? Arr.filter(
      rawManage,
      (item): item is ManagedPiece => typeof item === "string" && Arr.contains(ALL_MANAGED_PIECES, item as ManagedPiece)
    )
    : [...DEFAULT_MANAGED_PIECES]

  const merged = Arr.dedupe([...currentManage, ...addPieces])
  existingKit["manage"] = merged
  obj["effect-library-kit"] = existingKit
  const formatted = yield* Schema.encodeEffect(PrettyJson)(obj)
  yield* fs.writeFileString(pkgPath, `${formatted}\n`)
  return merged
})

/** @stability unstable */
export const ensureKitDevDependency = Effect.fnUntraced(function*(cwd: string) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const pkgPath = path.join(cwd, "package.json")
  if (!(yield* fs.exists(pkgPath))) return { added: false, version: undefined }

  const kitRoot = yield* resolveKitRoot()
  const kitPkgRaw = yield* fs.readFileString(path.join(kitRoot, "package.json"))
  const kitPkg = yield* Schema.decodeEffect(KitPackageJson)(kitPkgRaw)

  const raw = yield* fs.readFileString(pkgPath)
  const parsed = yield* Schema.decodeEffect(UnknownJson)(raw)
  if (typeof parsed !== "object" || parsed === null) return { added: false, version: undefined }
  const obj: Record<string, unknown> = { ...(parsed as Record<string, unknown>) }

  const deps = typeof obj["dependencies"] === "object" && obj["dependencies"] !== null
    ? (obj["dependencies"] as Record<string, unknown>)
    : undefined
  const devDeps = typeof obj["devDependencies"] === "object" && obj["devDependencies"] !== null
    ? { ...(obj["devDependencies"] as Record<string, unknown>) }
    : {}

  if (deps?.[kitPkg.name] !== undefined || devDeps[kitPkg.name] !== undefined) {
    return { added: false, version: kitPkg.version }
  }

  devDeps[kitPkg.name] = kitPkg.version
  const sortedDevDeps = Record.fromEntries(
    Arr.sort(
      Record.toEntries(devDeps),
      Order.mapInput(Order.String, (entry: readonly [string, unknown]) => entry[0])
    )
  )
  obj["devDependencies"] = sortedDevDeps
  const formatted = yield* Schema.encodeEffect(PrettyJson)(obj)
  yield* fs.writeFileString(pkgPath, `${formatted}\n`)
  return { added: true, version: kitPkg.version }
})

/** @stability unstable */
export const checkPackageScripts = Effect.fnUntraced(function*(cwd: string) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const pkgPath = path.join(cwd, "package.json")
  const warnings: Array<string> = []
  if (!(yield* fs.exists(pkgPath))) return warnings

  const raw = yield* fs.readFileString(pkgPath)
  const parsed = yield* Schema.decodeEffect(UnknownJson)(raw)
  if (typeof parsed !== "object" || parsed === null) return warnings
  const obj = parsed as Record<string, unknown>
  const scripts = typeof obj["scripts"] === "object" && obj["scripts"] !== null
    ? (obj["scripts"] as Record<string, unknown>)
    : {}

  if (typeof scripts["check"] !== "string") {
    if (typeof scripts["typecheck"] === "string") {
      warnings.push(
        `package.json has "typecheck" but no "check" script (AGENTS.md references \`pnpm check\`).`
      )
    } else {
      warnings.push(`package.json is missing a "check" script (recommended: "tsrs --noEmit").`)
    }
  }

  if (typeof scripts["lint"] !== "string") {
    warnings.push(
      `package.json is missing a "lint" script (recommended: "effect-tsgo oxlint && dprint check && elk sync --check").`
    )
  } else if (!Str.includes("elk sync --check")(scripts["lint"])) {
    warnings.push(`package.json "lint" script does not run \`elk sync --check\`.`)
  }

  if ((yield* fs.exists(path.join(cwd, "jsdocs.config.json"))) && typeof scripts["jsdocs"] !== "string") {
    warnings.push(`jsdocs.config.json exists, but package.json has no "jsdocs" script (recommended: "elk jsdocs").`)
  }

  return warnings
})

export const sync = Effect.fnUntraced(function*(options: {
  readonly cwd: string
  readonly check: boolean
}) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const kitRoot = yield* resolveKitRoot()
  const kitPkgRaw = yield* fs.readFileString(path.join(kitRoot, "package.json"))
  const kitPkg = yield* Schema.decodeEffect(KitPackageJson)(kitPkgRaw)

  const headerPrefix = `<!-- Generated by ${kitPkg.name} `
  const header = `${headerPrefix}${kitPkg.version}; edit upstream, not here -->`

  const pkg = yield* readTargetPackageJson(options.cwd)
  const kitCfg = pkg?.["effect-library-kit"]
  const managed = kitCfg?.manage ?? DEFAULT_MANAGED_PIECES
  const jsdocs = kitCfg?.jsdocs

  const imports = jsdocs?.publicImports !== undefined && jsdocs.publicImports.length > 0
    ? jsdocs.publicImports
    : pkg?.name !== undefined
    ? [pkg.name, "effect"]
    : ["effect"]

  const vars: Record<string, string> = {
    testNote: formatNote(jsdocs?.testNote),
    sinceNote: formatNote(jsdocs?.sinceNote),
    stabilityNote: formatNote(jsdocs?.stabilityNote),
    thirdPartyNote: formatNote(jsdocs?.thirdPartyNote),
    examplesRunnerNote: formatNote(jsdocs?.examplesRunnerNote),
    nonExecutableExampleNote: formatNote(jsdocs?.nonExecutableExampleNote),
    publicImports: Arr.join(Arr.map(imports, (entry) => `\`${entry}\``), ", ")
  }

  const desired = new Map<string, string>()
  const ownedSkillDirs: Array<string> = []

  if (Arr.contains(managed, "skills")) {
    const skillsRoot = path.join(kitRoot, "skills")
    const skillEntries = yield* fs.readDirectory(skillsRoot)
    for (const entry of skillEntries) {
      const info = yield* fs.stat(path.join(skillsRoot, entry))
      if (info.type === "Directory") {
        ownedSkillDirs.push(path.join(".agents", "skills", entry))
      }
    }
    const skillFiles = yield* listFiles(fs, path, skillsRoot)
    for (const rel of skillFiles) {
      const template = yield* fs.readFileString(path.join(skillsRoot, rel))
      const dest = path.join(".agents", "skills", rel)
      desired.set(dest, withHeader(renderTemplate(template, vars), header))
    }
  }

  if (Arr.contains(managed, "agents")) {
    const agentsPath = path.join(options.cwd, "AGENTS.md")
    const existingAgents = (yield* fs.exists(agentsPath))
      ? yield* fs.readFileString(agentsPath)
      : undefined
    const blockTemplate = yield* fs.readFileString(path.join(kitRoot, "templates", "AGENTS.md"))
    const agentsBlock = renderTemplate(blockTemplate, vars)
    desired.set("AGENTS.md", renderAgentsMd(existingAgents, agentsBlock, header))
  }

  if (Arr.contains(managed, "changesets")) {
    const repo = kitCfg?.repo ?? parseGitHubRepo(pkg?.repository)
    const rendered = yield* renderChangesetConfig(repo)
    desired.set(path.join(".changeset", "config.json"), rendered)
  }

  const changed: Array<string> = []
  for (const [rel, expected] of desired) {
    const abs = path.join(options.cwd, rel)
    const current = (yield* fs.exists(abs))
      ? yield* fs.readFileString(abs)
      : undefined
    if (current !== expected) {
      changed.push(rel)
      if (!options.check) {
        yield* fs.makeDirectory(path.dirname(abs), { recursive: true })
        yield* fs.writeFileString(abs, expected)
      }
    }
  }

  for (const skillDir of ownedSkillDirs) {
    const absDir = path.join(options.cwd, skillDir)
    if (!(yield* fs.exists(absDir))) continue
    const existingFiles = yield* listFiles(fs, path, absDir, skillDir)
    for (const rel of existingFiles) {
      if (desired.has(rel)) continue
      const abs = path.join(options.cwd, rel)
      const current = yield* fs.readFileString(abs)
      if (Str.includes(headerPrefix)(current)) {
        changed.push(rel)
        if (!options.check) {
          yield* fs.remove(abs)
        }
      }
    }
  }

  return { changed, managed }
})
