import * as Arr from "effect/Array"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Order from "effect/Order"
import * as Path from "effect/Path"
import * as Str from "effect/String"
import { globSync } from "glob"
import * as ts from "typescript"

const resolveRelative = (
  path: Path.Path,
  fromFile: string,
  specifier: string,
  fileSet: ReadonlySet<string>
): string | undefined => {
  if (!Str.startsWith(".")(specifier)) return undefined
  const base = path.resolve(path.dirname(fromFile), specifier)
  const candidates = [
    base,
    Str.replace(/\.(m|c)?js$/, ".$1ts")(base),
    Str.replace(/\.jsx$/, ".tsx")(base),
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

const runtimeImports = (
  path: Path.Path,
  filename: string,
  source: string,
  fileSet: ReadonlySet<string>
): Array<string> => {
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
          Arr.every(clause.namedBindings.elements, (el) => el.isTypeOnly)
        ) {
          continue
        }
      }
      const target = resolveRelative(path, filename, stmt.moduleSpecifier.text, fileSet)
      if (target !== undefined) deps.push(target)
    } else if (ts.isExportDeclaration(stmt)) {
      if (stmt.isTypeOnly || stmt.moduleSpecifier === undefined || !ts.isStringLiteral(stmt.moduleSpecifier)) continue
      if (
        stmt.exportClause !== undefined &&
        ts.isNamedExports(stmt.exportClause) &&
        stmt.exportClause.elements.length > 0 &&
        Arr.every(stmt.exportClause.elements, (el) => el.isTypeOnly)
      ) {
        continue
      }
      const target = resolveRelative(path, filename, stmt.moduleSpecifier.text, fileSet)
      if (target !== undefined) deps.push(target)
    }
  }

  return deps
}

const canonicalCycle = (cycle: ReadonlyArray<string>): string => {
  let minIdx = 0
  for (let i = 1; i < cycle.length; i++) {
    if (cycle[i]! < cycle[minIdx]!) minIdx = i
  }
  return Arr.join([...cycle.slice(minIdx), ...cycle.slice(0, minIdx)], "\0")
}

export const findCircularDependencies = Effect.fnUntraced(function*(options: {
  readonly cwd: string
  readonly dir: string
}) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const cwd = path.resolve(options.cwd)
  const files = Arr.sort(
    globSync([`${options.dir}/**/*.{ts,tsx,mts}`], {
      cwd,
      absolute: true,
      nodir: true,
      ignore: ["**/*.d.ts"]
    }),
    Order.String
  )

  const fileSet = new Set(files)
  const graph = new Map<string, Array<string>>()
  for (const file of files) {
    const source = yield* fs.readFileString(file)
    graph.set(file, runtimeImports(path, file, source, fileSet))
  }

  const visited = new Set<string>()
  const onStack = new Set<string>()
  const stack: Array<string> = []
  const seenCycles = new Set<string>()
  const cycles: Array<Array<string>> = []

  const dfs = (node: string): void => {
    visited.add(node)
    onStack.add(node)
    stack.push(node)

    for (const next of graph.get(node) ?? []) {
      if (!visited.has(next)) {
        dfs(next)
      } else if (onStack.has(next)) {
        const start = stack.indexOf(next)
        const cycle = Arr.map(stack.slice(start), (file) => path.relative(cwd, file))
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
})
