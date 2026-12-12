import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { describe, it } from "node:test"
import { fileURLToPath } from "node:url"

const kitRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const cli = path.join(kitRoot, "bin", "elk.mjs")

function runCli(args, cwd) {
  try {
    const stdout = execFileSync(process.execPath, [cli, ...args], {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"]
    })
    return { status: 0, stdout, stderr: "" }
  } catch (error) {
    return {
      status: error.status ?? 1,
      stdout: error.stdout ?? "",
      stderr: error.stderr ?? ""
    }
  }
}

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "elk-cli-test-"))
}

describe("elk circular", () => {
  it("passes on an acyclic graph and ignores type-only cycles", () => {
    const dir = makeTempDir()
    try {
      fs.mkdirSync(path.join(dir, "src"), { recursive: true })
      fs.writeFileSync(
        path.join(dir, "src/a.ts"),
        `import { b } from "./b.ts"\nexport type A = { value: number }\nexport const a = b + 1\n`
      )
      fs.writeFileSync(
        path.join(dir, "src/b.ts"),
        `import type { A } from "./a.ts"\nimport { type A as A2 } from "./a.ts"\nexport const b: number = 1\nexport type B = A | A2\n`
      )

      const res = runCli(["circular"], dir)
      assert.equal(res.status, 0, res.stderr)
      assert.match(res.stdout, /2 files, 0 circular dependencies/)
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  it("fails and prints the cycle on runtime circular imports", () => {
    const dir = makeTempDir()
    try {
      fs.mkdirSync(path.join(dir, "src"), { recursive: true })
      fs.writeFileSync(path.join(dir, "src/a.ts"), `import { b } from "./b.js"\nexport const a = b + 1\n`)
      fs.writeFileSync(path.join(dir, "src/b.ts"), `import { a } from "./a.js"\nexport const b = a + 1\n`)

      const res = runCli(["circular"], dir)
      assert.notEqual(res.status, 0)
      assert.match(res.stderr, /src\/a\.ts -> src\/b\.ts -> src\/a\.ts/)
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe("elk pack-check", () => {
  it("passes on a valid built package and catches missing dist files or unexpected tarball entries", () => {
    const dir = makeTempDir()
    try {
      fs.mkdirSync(path.join(dir, "src"), { recursive: true })
      fs.mkdirSync(path.join(dir, "dist"), { recursive: true })
      fs.writeFileSync(
        path.join(dir, "package.json"),
        JSON.stringify({
          name: "@jpowersdev/test-pkg",
          version: "0.1.0",
          type: "module",
          bin: { "test-pkg": "./bin/cli.mjs" },
          files: ["bin", "dist", "src"],
          exports: {
            ".": { types: "./dist/index.d.ts", default: "./dist/index.js" },
            "./*": { types: "./dist/*.d.ts", default: "./dist/*.js" },
            "./internal/*": null
          }
        })
      )
      fs.mkdirSync(path.join(dir, "bin"), { recursive: true })
      fs.writeFileSync(path.join(dir, "bin/cli.mjs"), "#!/usr/bin/env node\n")
      fs.writeFileSync(path.join(dir, "README.md"), "# test\n")
      fs.writeFileSync(path.join(dir, "LICENSE"), "MIT\n")
      fs.writeFileSync(path.join(dir, "src/index.ts"), "export const x = 1\n")
      fs.writeFileSync(path.join(dir, "dist/index.js"), "export const x = 1\n")
      fs.writeFileSync(path.join(dir, "dist/index.d.ts"), "export declare const x: number\n")

      const ok = runCli(["pack-check"], dir)
      assert.equal(ok.status, 0, ok.stderr)
      assert.match(ok.stdout, /elk pack-check: ok/)

      fs.rmSync(path.join(dir, "dist/index.d.ts"))
      const missing = runCli(["pack-check", "--no-import"], dir)
      assert.notEqual(missing.status, 0)
      assert.match(missing.stderr, /missing from tarball: dist\/index\.d\.ts/)
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})
