import { globSync } from "glob"
import * as fs from "node:fs"
import * as path from "node:path"
import * as ts from "typescript"

function resolveRelative(fromFile: string, specifier: string, fileSet: ReadonlySet<string>): string | undefined {
  if (!specifier.startsWith(".")) return undefined
  const base = path.resolve(path.dirname(fromFile), specifier)
  const candidates = [
    base,
    base.replace(/\.(m|c)?js$/, ".$1ts"),
    base.replace(/\.jsx$/, ".tsx"),
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.mts`,
    path.join(base, "index.ts"),
    path.join(base, "index.tsx")
  ]
  for (const candidate of candidates) {
    if (fileSet.has(candidate)) return candidate
  }
  return undefined
}

function runtimeImports(filename: string, fileSet: ReadonlySet<string>): Array<string> {
  const source = fs.readFileSync(filename, "utf8")
  const sf = ts.createSourceFile(filename, source, ts.ScriptTarget.Latest, false)
  const deps: Array<string> = []

  for (const stmt of sf.statements) {
    if (ts.isImportDeclaration(stmt)) {
      if (!ts.isStringLiteral(stmt.moduleSpecifier)) continue
      const clause = stmt.importClause
      if (clause !== undefined) {
        if (clause.isTypeOnly) continue
        if (
          clause.name === undefined &&
          clause.namedBindings !== undefined &&
          ts.isNamedImports(clause.namedBindings) &&
          clause.namedBindings.elements.length > 0 &&
          clause.namedBindings.elements.every((el) => el.isTypeOnly)
        ) {
          continue
        }
      }
      const target = resolveRelative(filename, stmt.moduleSpecifier.text, fileSet)
      if (target !== undefined) deps.push(target)
    } else if (ts.isExportDeclaration(stmt)) {
      if (stmt.isTypeOnly || stmt.moduleSpecifier === undefined || !ts.isStringLiteral(stmt.moduleSpecifier)) continue
      if (
        stmt.exportClause !== undefined &&
        ts.isNamedExports(stmt.exportClause) &&
        stmt.exportClause.elements.length > 0 &&
        stmt.exportClause.elements.every((el) => el.isTypeOnly)
      ) {
        continue
      }
      const target = resolveRelative(filename, stmt.moduleSpecifier.text, fileSet)
      if (target !== undefined) deps.push(target)
    }
  }

  return deps
}

function canonicalCycle(cycle: ReadonlyArray<string>): string {
  let minIdx = 0
  for (let i = 1; i < cycle.length; i++) {
    if (cycle[i]! < cycle[minIdx]!) minIdx = i
  }
  return [...cycle.slice(minIdx), ...cycle.slice(0, minIdx)].join("\0")
}

export function findCircularDependencies(
  options: { readonly cwd?: string; readonly dir?: string } = {}
): { readonly files: number; readonly cycles: ReadonlyArray<ReadonlyArray<string>> } {
  const cwd = path.resolve(options.cwd ?? process.cwd())
  const dir = options.dir ?? "src"
  const files = globSync([`${dir}/**/*.{ts,tsx,mts}`], {
    cwd,
    absolute: true,
    nodir: true,
    ignore: ["**/*.d.ts"]
  }).sort()

  const fileSet = new Set(files)
  const graph = new Map<string, Array<string>>()
  for (const file of files) {
    graph.set(file, runtimeImports(file, fileSet))
  }

  const visited = new Set<string>()
  const onStack = new Set<string>()
  const stack: Array<string> = []
  const seenCycles = new Set<string>()
  const cycles: Array<Array<string>> = []

  function dfs(node: string) {
    visited.add(node)
    onStack.add(node)
    stack.push(node)

    for (const next of graph.get(node) ?? []) {
      if (!visited.has(next)) {
        dfs(next)
      } else if (onStack.has(next)) {
        const start = stack.indexOf(next)
        const cycle = stack.slice(start).map((file) => path.relative(cwd, file))
        const key = canonicalCycle(cycle)
        if (!seenCycles.has(key)) {
          seenCycles.add(key)
          cycles.push(cycle)
        }
      }
    }

    stack.pop()
    onStack.delete(node)
  }

  for (const file of files) {
    if (!visited.has(file)) dfs(file)
  }

  return { files: files.length, cycles }
}
