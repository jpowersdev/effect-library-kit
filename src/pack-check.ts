import { execFileSync } from "node:child_process"
import * as fs from "node:fs"
import * as path from "node:path"

interface PackageJson {
  readonly name?: string
  readonly bin?: string | Record<string, string>
  readonly exports?: Record<string, unknown>
}

interface PackOutput {
  readonly files: ReadonlyArray<{ readonly path: string }>
}

function collectExportTargets(value: unknown, out: Array<string>) {
  if (typeof value === "string") {
    out.push(value)
  } else if (value !== null && typeof value === "object") {
    for (const nested of Object.values(value)) {
      collectExportTargets(nested, out)
    }
  }
}

function globPatternToRegex(pattern: string): RegExp {
  const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".+")
  return new RegExp(`^${escaped}$`)
}

export async function checkPack(
  options: { readonly cwd?: string; readonly checkImports?: boolean } = {}
): Promise<{ readonly problems: ReadonlyArray<string>; readonly fileCount: number; readonly moduleCount: number }> {
  const cwd = path.resolve(options.cwd ?? process.cwd())
  const pkg = JSON.parse(fs.readFileSync(path.join(cwd, "package.json"), "utf8")) as PackageJson
  const raw = execFileSync("pnpm", ["pack", "--dry-run", "--json", "--ignore-scripts"], {
    cwd,
    encoding: "utf8"
  })
  const packed = JSON.parse(raw) as PackOutput
  const files = new Set(packed.files.map((file) => file.path))
  const problems: Array<string> = []

  const declaredBins = new Set<string>()
  if (typeof pkg.bin === "string") declaredBins.add(pkg.bin.replace(/^\.\//, ""))
  else if (pkg.bin !== undefined) {
    for (const target of Object.values(pkg.bin)) declaredBins.add(target.replace(/^\.\//, ""))
  }

  for (const file of files) {
    if (
      !/^(src|dist|bin)\//.test(file) &&
      !declaredBins.has(file) &&
      !["package.json", "README.md", "LICENSE"].includes(file)
    ) {
      problems.push(`unexpected file in tarball: ${file}`)
    }
  }
  for (const binFile of declaredBins) {
    if (!files.has(binFile)) problems.push(`bin target missing from tarball: ${binFile}`)
  }
  for (const required of ["package.json", "README.md", "LICENSE"]) {
    if (!files.has(required)) problems.push(`missing from tarball: ${required}`)
  }

  const sources = [...files].filter((file) =>
    file.startsWith("src/") && file.endsWith(".ts") && !file.endsWith(".d.ts")
  )
  if (sources.length === 0) problems.push("no src/ files in tarball")
  for (const source of sources) {
    const base = source.replace(/^src\//, "dist/").replace(/\.ts$/, "")
    for (const built of [`${base}.js`, `${base}.d.ts`]) {
      if (!files.has(built)) problems.push(`missing from tarball: ${built} (for ${source})`)
    }
  }

  const exportsMap = pkg.exports ?? {}
  for (const [subpath, value] of Object.entries(exportsMap)) {
    if (value === null) continue
    const targets: Array<string> = []
    collectExportTargets(value, targets)
    for (const target of targets) {
      const normalized = target.replace(/^\.\//, "")
      if (normalized.includes("*")) {
        const re = globPatternToRegex(normalized)
        const matched = [...files].some((file) => re.test(file))
        if (!matched) problems.push(`exports["${subpath}"] -> ${target} matches no file in the tarball`)
      } else {
        if (!files.has(normalized)) {
          problems.push(`exports["${subpath}"] -> ${target} is not in the tarball`)
        } else if (options.checkImports !== false && normalized.endsWith(".js") && pkg.name !== undefined) {
          const specifier = subpath === "." ? pkg.name : `${pkg.name}/${subpath.replace(/^\.\//, "")}`
          try {
            execFileSync(
              process.execPath,
              ["--input-type=module", "-e", `await import(${JSON.stringify(specifier)})`],
              { cwd, stdio: ["ignore", "pipe", "pipe"] }
            )
          } catch (cause) {
            const detail = cause instanceof Error && "stderr" in cause
              ? String((cause as { stderr?: unknown }).stderr).trim()
              : String(cause)
            problems.push(`import("${specifier}") failed: ${detail}`)
          }
        }
      }
    }
  }

  return { problems, fileCount: files.size, moduleCount: sources.length }
}
