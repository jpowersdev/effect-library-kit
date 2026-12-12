import * as Arr from "effect/Array"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Path from "effect/Path"
import * as ChildProcess from "effect/process/ChildProcess"
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner"
import * as Record from "effect/Record"
import * as Schema from "effect/Schema"
import * as Str from "effect/String"

const PackageJsonSchema = Schema.Struct({
  name: Schema.optional(Schema.String),
  bin: Schema.optional(
    Schema.Union([
      Schema.String,
      Schema.Record(Schema.String, Schema.String)
    ])
  ),
  exports: Schema.optional(Schema.Record(Schema.String, Schema.Unknown))
})

const PackOutputSchema = Schema.Struct({
  files: Schema.Array(Schema.Struct({ path: Schema.String }))
})

const PackageJson = Schema.fromJsonString(PackageJsonSchema)
const PackOutput = Schema.fromJsonString(PackOutputSchema)
const JsonString = Schema.fromJsonString(Schema.String)

const collectExportTargets = (value: unknown, out: Array<string>): void => {
  if (typeof value === "string") {
    out.push(value)
  } else if (value !== null && typeof value === "object") {
    for (const nested of Record.values(value as Record<string, unknown>)) {
      collectExportTargets(nested, out)
    }
  }
}

const globPatternToRegex = (pattern: string): RegExp => {
  const escaped = Str.replace(/\*/g, ".+")(Str.replace(/[.+?^${}()|[\]\\]/g, "\\$&")(pattern))
  return new RegExp(`^${escaped}$`)
}

export const checkPack = Effect.fnUntraced(function*(options: {
  readonly cwd: string
  readonly checkImports: boolean
}) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
  const cwd = path.resolve(options.cwd)

  const pkgRaw = yield* fs.readFileString(path.join(cwd, "package.json"))
  const pkg = yield* Schema.decodeEffect(PackageJson)(pkgRaw)

  const raw = yield* spawner.string(
    ChildProcess.make("pnpm", ["pack", "--dry-run", "--json", "--ignore-scripts"], { cwd })
  )
  const packed = yield* Schema.decodeEffect(PackOutput)(raw)
  const fileList = Arr.map(packed.files, (file) => file.path)
  const files = new Set(fileList)
  const problems: Array<string> = []

  const declaredBins = new Set<string>()
  if (typeof pkg.bin === "string") {
    declaredBins.add(Str.replace(/^\.\//, "")(pkg.bin))
  } else if (pkg.bin !== undefined) {
    for (const target of Record.values(pkg.bin)) {
      declaredBins.add(Str.replace(/^\.\//, "")(target))
    }
  }

  const requiredRootFiles = ["package.json", "README.md", "LICENSE"]
  for (const file of files) {
    if (
      !/^(src|dist|bin)\//.test(file) &&
      !declaredBins.has(file) &&
      !Arr.contains(requiredRootFiles, file)
    ) {
      problems.push(`unexpected file in tarball: ${file}`)
    }
  }
  for (const binFile of declaredBins) {
    if (!files.has(binFile)) problems.push(`bin target missing from tarball: ${binFile}`)
  }
  for (const required of requiredRootFiles) {
    if (!files.has(required)) problems.push(`missing from tarball: ${required}`)
  }

  const sources = Arr.filter(
    fileList,
    (file) => Str.startsWith("src/")(file) && Str.endsWith(".ts")(file) && !Str.endsWith(".d.ts")(file)
  )
  if (sources.length === 0) problems.push("no src/ files in tarball")
  for (const source of sources) {
    const base = Str.replace(/\.ts$/, "")(Str.replace(/^src\//, "dist/")(source))
    for (const built of [`${base}.js`, `${base}.d.ts`]) {
      if (!files.has(built)) problems.push(`missing from tarball: ${built} (for ${source})`)
    }
  }

  const exportsMap = pkg.exports ?? {}
  for (const [subpath, value] of Record.toEntries(exportsMap)) {
    if (value === null) continue
    const targets: Array<string> = []
    collectExportTargets(value, targets)
    for (const target of targets) {
      const normalized = Str.replace(/^\.\//, "")(target)
      if (Str.includes("*")(normalized)) {
        const re = globPatternToRegex(normalized)
        const matched = Arr.some(fileList, (file) => re.test(file))
        if (!matched) problems.push(`exports["${subpath}"] -> ${target} matches no file in the tarball`)
      } else {
        if (!files.has(normalized)) {
          problems.push(`exports["${subpath}"] -> ${target} is not in the tarball`)
        } else if (options.checkImports && Str.endsWith(".js")(normalized) && pkg.name !== undefined) {
          const specifier = subpath === "." ? pkg.name : `${pkg.name}/${Str.replace(/^\.\//, "")(subpath)}`
          const encodedSpecifier = yield* Schema.encodeEffect(JsonString)(specifier)
          const exitCode = yield* spawner.exitCode(
            ChildProcess.make(
              process.execPath,
              ["--input-type=module", "-e", `await import(${encodedSpecifier})`],
              { cwd, stdout: "ignore", stderr: "pipe" }
            )
          )
          if (exitCode !== 0) {
            problems.push(`import("${specifier}") failed (exit ${exitCode})`)
          }
        }
      }
    }
  }

  return { problems, fileCount: files.size, moduleCount: sources.length }
})
