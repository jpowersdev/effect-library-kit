import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Path from "effect/Path"
import * as ChildProcess from "effect/process/ChildProcess"
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner"
import * as Schema from "effect/Schema"
import * as Str from "effect/String"
import { ALL_SCAFFOLD_PIECES, scaffold } from "./scaffold.ts"
import { ALL_MANAGED_PIECES, resolveKitRoot, sync, updateManagedPieces } from "./sync.ts"

const KitPackageSchema = Schema.Struct({
  name: Schema.String,
  version: Schema.String
})
const KitPackageJson = Schema.fromJsonString(KitPackageSchema)
const PrettyJson = Schema.fromJsonString(Schema.Unknown, { space: 2 })

const parsePackageTarget = (name: string, defaultScope: string) => {
  if (Str.startsWith("@")(name) && Str.includes("/")(name)) {
    const [scope, repoName] = Str.split("/")(name)
    const owner = Str.replace(/^@/, "")(scope ?? defaultScope)
    return {
      pkgName: name,
      repoName: repoName ?? name,
      owner
    }
  }
  const normalizedScope = Str.startsWith("@")(defaultScope) ? defaultScope : `@${defaultScope}`
  const owner = Str.replace(/^@/, "")(normalizedScope)
  return {
    pkgName: `${normalizedScope}/${name}`,
    repoName: name,
    owner
  }
}

export const createProject = Effect.fnUntraced(function*(options: {
  readonly cwd: string
  readonly name: string
  readonly scope: string
  readonly git: boolean
}) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
  const kitRoot = yield* resolveKitRoot()
  const kitPkgRaw = yield* fs.readFileString(path.join(kitRoot, "package.json"))
  const kitPkg = yield* Schema.decodeEffect(KitPackageJson)(kitPkgRaw)

  const { owner, pkgName, repoName } = parsePackageTarget(options.name, options.scope)
  const targetDir = path.resolve(options.cwd, repoName)

  if (yield* fs.exists(targetDir)) {
    const existing = yield* fs.readDirectory(targetDir)
    if (existing.length > 0) {
      return yield* Effect.fail(`Target directory already exists and is not empty: ${targetDir}`)
    }
  }

  yield* fs.makeDirectory(path.join(targetDir, "src"), { recursive: true })
  yield* fs.makeDirectory(path.join(targetDir, "test"), { recursive: true })

  const pkgJson = {
    name: pkgName,
    version: "0.1.0",
    type: "module",
    description: "",
    license: "MIT",
    author: "Jonathan Powers",
    repository: {
      type: "git",
      url: `git+https://github.com/${owner}/${repoName}.git`
    },
    homepage: `https://github.com/${owner}/${repoName}#readme`,
    bugs: {
      url: `https://github.com/${owner}/${repoName}/issues`
    },
    publishConfig: {
      access: "public"
    },
    exports: {
      ".": {
        types: "./dist/index.d.ts",
        default: "./dist/index.js"
      },
      "./*": {
        types: "./dist/*.d.ts",
        default: "./dist/*.js"
      },
      "./internal/*": null
    },
    files: ["dist", "src"],
    scripts: {
      build: "rm -rf dist && tsrs -p tsconfig.build.json",
      check: "tsrs --noEmit",
      lint: "effect-tsgo oxlint && dprint check && elk sync --check",
      "lint-fix": "effect-tsgo oxlint --fix && dprint fmt",
      jsdocs: "elk jsdocs",
      "pack-check": "elk pack-check",
      circular: "elk circular",
      test: "vitest run",
      prepack: "pnpm build"
    },
    peerDependencies: {
      effect: "^4.2.0"
    },
    devDependencies: {
      "@changesets/changelog-github": "1.0.1",
      "@changesets/cli": "3.0.3",
      "@effect/doctest": "4.2.1",
      "@effect/tsgo": "0.76.2",
      "@effect/vitest": "4.2.1",
      "@jpowersdev/effect-library-kit": kitPkg.version,
      "@types/node": "^24.10.0",
      dprint: "0.59.0",
      effect: "4.2.1",
      oxlint: "1.97.0",
      tsrs: "7.1.0-rc.2",
      typescript: "^5.9.3",
      vitest: "^5.1.2"
    }
  }

  const pkgJsonStr = yield* Schema.encodeEffect(PrettyJson)(pkgJson)
  yield* fs.writeFileString(path.join(targetDir, "package.json"), `${pkgJsonStr}\n`)
  yield* fs.writeFileString(
    path.join(targetDir, "pnpm-workspace.yaml"),
    `allowBuilds:\n  dprint: false\n`
  )
  yield* fs.writeFileString(
    path.join(targetDir, ".gitignore"),
    `node_modules/\ndist/\n.data/\n`
  )
  yield* fs.writeFileString(path.join(targetDir, "CLAUDE.md"), `@AGENTS.md\n`)
  yield* fs.writeFileString(path.join(targetDir, "README.md"), `# ${pkgName}\n`)
  yield* fs.writeFileString(
    path.join(targetDir, "LICENSE"),
    `MIT License

Copyright (c) 2026 Jonathan Powers

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
`
  )
  yield* fs.writeFileString(
    path.join(targetDir, "vitest.config.ts"),
    `import { defineConfig } from "vitest/config"

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"]
  }
})
`
  )
  yield* fs.writeFileString(
    path.join(targetDir, "src", "index.ts"),
    `/**
 * Public entry point for \`${pkgName}\`.
 *
 * @stability experimental
 * @since 0.1.0
 */

/**
 * Placeholder export for \`${pkgName}\`.
 *
 * @stability experimental
 * @category constants
 * @since 0.1.0
 */
export const version = "0.1.0"
`
  )
  yield* fs.writeFileString(
    path.join(targetDir, "test", "index.test.ts"),
    `import { describe, expect, it } from "@effect/vitest"
import { version } from "${pkgName}"

describe("${pkgName}", () => {
  it("exports version", () => {
    expect(version).toBe("0.1.0")
  })
})
`
  )
  yield* fs.writeFileString(
    path.join(targetDir, "AGENTS.md"),
    `This is \`${pkgName}\`. Use \`pnpm\` from the repository root.\n`
  )

  yield* scaffold({ cwd: targetDir, pieces: ALL_SCAFFOLD_PIECES, force: true })
  yield* updateManagedPieces(targetDir, ALL_MANAGED_PIECES)
  yield* sync({ cwd: targetDir, check: false })

  if (options.git) {
    const exitCode = yield* spawner.exitCode(
      ChildProcess.make("git", ["init", "-b", "main"], {
        cwd: targetDir,
        stdout: "ignore",
        stderr: "pipe"
      })
    )
    if (exitCode !== 0) {
      return yield* Effect.fail(`git init failed with exit code ${exitCode}`)
    }
  }

  return { targetDir, pkgName, repoName }
})
