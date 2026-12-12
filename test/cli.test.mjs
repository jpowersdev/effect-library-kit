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

describe("elk init and add", () => {
  it("adds individual scaffolded and managed pieces and tracks manage in package.json", () => {
    const dir = makeTempDir()
    try {
      fs.writeFileSync(
        path.join(dir, "package.json"),
        JSON.stringify({
          name: "@jpowersdev/demo-lib",
          repository: { type: "git", url: "git+https://github.com/jpowersdev/demo-lib.git" }
        })
      )

      const added = runCli(["add", "oxlint", "changesets"], dir)
      assert.equal(added.status, 0, added.stderr)
      assert.ok(fs.existsSync(path.join(dir, "oxlint.config.ts")), "scaffolds oxlint.config.ts")
      assert.ok(fs.existsSync(path.join(dir, ".changeset/config.json")), "syncs .changeset/config.json")

      const csConfig = JSON.parse(fs.readFileSync(path.join(dir, ".changeset/config.json"), "utf8"))
      assert.deepEqual(csConfig.changelog, ["@changesets/changelog-github", { repo: "jpowersdev/demo-lib" }])

      const pkg = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"))
      assert.ok(pkg["effect-library-kit"].manage.includes("changesets"))

      assert.equal(runCli(["sync", "--check"], dir).status, 0)

      // Hand-editing .changeset/config.json is caught by sync --check
      fs.writeFileSync(path.join(dir, ".changeset/config.json"), "{}\n")
      const drifted = runCli(["sync", "--check"], dir)
      assert.notEqual(drifted.status, 0)
      assert.match(drifted.stderr, /\.changeset\/config\.json/)
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  it("elk init --all scaffolds all starter configs and syncs all managed pieces", () => {
    const dir = makeTempDir()
    try {
      fs.writeFileSync(
        path.join(dir, "package.json"),
        JSON.stringify({
          name: "@jpowersdev/demo-lib",
          repository: "https://github.com/jpowersdev/demo-lib"
        })
      )

      const res = runCli(["init", "--all"], dir)
      assert.equal(res.status, 0, res.stderr)
      for (
        const file of [
          "oxlint.config.ts",
          "dprint.json",
          "tsconfig.json",
          "tsconfig.build.json",
          "jsdocs.config.json",
          ".github/workflows/release.yml",
          ".changeset/config.json",
          ".agents/skills/jsdocs/SKILL.md",
          "AGENTS.md"
        ]
      ) {
        assert.ok(fs.existsSync(path.join(dir, file)), `expected ${file} to exist`)
      }
      assert.equal(runCli(["sync", "--check"], dir).status, 0)
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe("elk new", () => {
  it("creates a new Effect library repo with git, starter configs, and synced managed files", () => {
    const dir = makeTempDir()
    try {
      const res = runCli(["new", "effect-sample"], dir)
      assert.equal(res.status, 0, res.stderr)

      const projectDir = path.join(dir, "effect-sample")
      for (
        const file of [
          ".git",
          "package.json",
          "pnpm-workspace.yaml",
          ".gitignore",
          "LICENSE",
          "README.md",
          "CLAUDE.md",
          "AGENTS.md",
          "oxlint.config.ts",
          "dprint.json",
          "tsconfig.json",
          "tsconfig.build.json",
          "jsdocs.config.json",
          "vitest.config.ts",
          ".changeset/config.json",
          ".github/workflows/release.yml",
          ".agents/skills/jsdocs/SKILL.md",
          "src/index.ts",
          "test/index.test.ts"
        ]
      ) {
        assert.ok(fs.existsSync(path.join(projectDir, file)), `expected ${file} to exist`)
      }

      const pkg = JSON.parse(fs.readFileSync(path.join(projectDir, "package.json"), "utf8"))
      assert.equal(pkg.name, "@jpowersdev/effect-sample")
      assert.deepEqual(pkg["effect-library-kit"].manage, ["skills", "agents", "changesets"])

      const cs = JSON.parse(fs.readFileSync(path.join(projectDir, ".changeset/config.json"), "utf8"))
      assert.deepEqual(cs.changelog, ["@changesets/changelog-github", { repo: "jpowersdev/effect-sample" }])

      assert.equal(runCli(["sync", "--check"], projectDir).status, 0)
      assert.equal(runCli(["circular"], projectDir).status, 0)
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})
