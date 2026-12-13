import * as NodeRuntime from "@effect/platform-node/NodeRuntime"
import * as NodeServices from "@effect/platform-node/NodeServices"
import * as Arr from "effect/Array"
import * as Cause from "effect/Cause"
import * as Argument from "effect/cli/Argument"
import * as CliError from "effect/cli/CliError"
import * as Command from "effect/cli/Command"
import * as Flag from "effect/cli/Flag"
import * as Prompt from "effect/cli/Prompt"
import * as Console from "effect/Console"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import * as Path from "effect/Path"
import * as ChildProcess from "effect/process/ChildProcess"
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner"
import * as Schema from "effect/Schema"
import kitPkg from "../package.json" with { type: "json" }
import { findCircularDependencies } from "./circular.ts"
import { createProject } from "./new.ts"
import { checkPack } from "./pack-check.ts"
import { ALL_SCAFFOLD_PIECES, scaffold, type ScaffoldPiece } from "./scaffold.ts"
import {
  ALL_MANAGED_PIECES,
  checkPackageScripts,
  ensureKitDevDependency,
  type ManagedPiece,
  resolveKitRoot,
  sync,
  updateManagedPieces
} from "./sync.ts"

class CliSilentFailure
  extends Schema.TaggedError<CliSilentFailure, { readonly brand: unique symbol }>()("CliSilentFailure", {})
{}

const ALL_PIECES = [...ALL_MANAGED_PIECES, ...ALL_SCAFFOLD_PIECES] as const
type Piece = ManagedPiece | ScaffoldPiece

const isManagedPiece = (piece: Piece): piece is ManagedPiece => Arr.contains(ALL_MANAGED_PIECES, piece as ManagedPiece)

const isScaffoldPiece = (piece: Piece): piece is ScaffoldPiece =>
  Arr.contains(ALL_SCAFFOLD_PIECES, piece as ScaffoldPiece)

const syncCommand = Command.make(
  "sync",
  {
    check: Flag.Boolean("check").pipe(
      Flag.withDefault(false),
      Flag.withDescription("Exit non-zero if any managed file is out of date or edited by hand")
    )
  },
  ({ check }) =>
    Effect.gen(function*() {
      const result = yield* sync({ cwd: process.cwd(), check })
      if (check) {
        if (result.changed.length > 0) {
          yield* Console.error(
            `elk: out of date or edited by hand:\n${
              Arr.join(Arr.map(result.changed, (f) => `  - ${f}`), "\n")
            }\nRun \`elk sync\` to update.`
          )
          return yield* CliSilentFailure.make()
        }
      } else if (result.changed.length > 0) {
        yield* Console.log(`elk: updated ${Arr.join(result.changed, ", ")}`)
      } else {
        yield* Console.log("elk: up to date")
      }
    })
).pipe(Command.withDescription("Sync managed skills and AGENTS.md block"))

const addCommand = Command.make(
  "add",
  {
    force: Flag.Boolean("force").pipe(
      Flag.withDefault(false),
      Flag.withDescription("Overwrite existing scaffolded files")
    ),
    pieces: Argument.Literals("pieces", ALL_PIECES).pipe(
      Argument.atLeast(1),
      Argument.withDescription(`Pieces to add: ${Arr.join(ALL_PIECES, ", ")}`)
    )
  },
  ({ force, pieces }) =>
    Effect.gen(function*() {
      const cwd = process.cwd()
      const managedToAdd = Arr.filter(pieces, isManagedPiece)
      const scaffoldToAdd = Arr.filter(pieces, isScaffoldPiece)

      if (scaffoldToAdd.length > 0) {
        const res = yield* scaffold({ cwd, pieces: scaffoldToAdd, force })
        if (res.written.length > 0) {
          yield* Console.log(`elk add: wrote ${Arr.join(res.written, ", ")}`)
        }
        if (res.skipped.length > 0) {
          yield* Console.log(`elk add: skipped existing ${Arr.join(res.skipped, ", ")} (use --force to overwrite)`)
        }
        for (const warning of res.warnings) {
          yield* Console.warn(`warning: ${warning}`)
        }
      }

      if (managedToAdd.length > 0) {
        yield* updateManagedPieces(cwd, managedToAdd)
        const synced = yield* sync({ cwd, check: false })
        if (synced.changed.length > 0) {
          yield* Console.log(`elk sync: updated ${Arr.join(synced.changed, ", ")}`)
        }
      }

      const dep = yield* ensureKitDevDependency(cwd)
      if (dep.added) {
        yield* Console.log(
          `elk add: added @jpowersdev/effect-library-kit@${dep.version} to devDependencies (run \`pnpm install\`)`
        )
      }
    })
).pipe(Command.withDescription("Add managed or scaffolded pieces to the current library"))

const initCommand = Command.make(
  "init",
  {
    all: Flag.Boolean("all").pipe(
      Flag.withDefault(false),
      Flag.withDescription("Add all managed and scaffolded pieces without prompting")
    ),
    force: Flag.Boolean("force").pipe(
      Flag.withDefault(false),
      Flag.withDescription("Overwrite existing scaffolded files")
    )
  },
  ({ all, force }) =>
    Effect.gen(function*() {
      const cwd = process.cwd()
      const managedChoices: ReadonlyArray<ManagedPiece> = all
        ? ALL_MANAGED_PIECES
        : yield* Prompt.run(
          Prompt.MultiSelect({
            message: "Select managed pieces (synced & checked by `elk sync`):",
            choices: [
              {
                title: "skills",
                value: "skills" as const,
                description: "Vendor .agents/skills/jsdocs",
                selected: true
              },
              {
                title: "agents",
                value: "agents" as const,
                description: "Manage conventions block in AGENTS.md",
                selected: true
              }
            ]
          })
        )

      const scaffoldChoices: ReadonlyArray<ScaffoldPiece> = all
        ? ALL_SCAFFOLD_PIECES
        : yield* Prompt.run(
          Prompt.MultiSelect({
            message: "Select starter configs to scaffold (copied once, owned by your repo):",
            choices: [
              {
                title: "oxlint",
                value: "oxlint" as const,
                description: "oxlint.config.ts extending elk preset",
                selected: true
              },
              {
                title: "dprint",
                value: "dprint" as const,
                description: "dprint.json extending elk config",
                selected: true
              },
              {
                title: "tsconfig",
                value: "tsconfig" as const,
                description: "tsconfig.json + tsconfig.build.json",
                selected: true
              },
              { title: "jsdocs", value: "jsdocs" as const, description: "jsdocs.config.json", selected: true },
              {
                title: "changesets",
                value: "changesets" as const,
                description: ".changeset/config.json",
                selected: true
              },
              {
                title: "release-workflow",
                value: "release-workflow" as const,
                description: ".github/workflows/release.yml",
                selected: false
              }
            ]
          })
        )

      if (scaffoldChoices.length > 0) {
        const res = yield* scaffold({ cwd, pieces: scaffoldChoices, force })
        if (res.written.length > 0) {
          yield* Console.log(`elk init: wrote ${Arr.join(res.written, ", ")}`)
        }
        if (res.skipped.length > 0) {
          yield* Console.log(`elk init: skipped existing ${Arr.join(res.skipped, ", ")} (use --force to overwrite)`)
        }
        for (const warning of res.warnings) {
          yield* Console.warn(`warning: ${warning}`)
        }
      }

      if (managedChoices.length > 0) {
        yield* updateManagedPieces(cwd, managedChoices)
        const synced = yield* sync({ cwd, check: false })
        if (synced.changed.length > 0) {
          yield* Console.log(`elk sync: updated ${Arr.join(synced.changed, ", ")}`)
        }
      }

      const dep = yield* ensureKitDevDependency(cwd)
      if (dep.added) {
        yield* Console.log(
          `elk init: added @jpowersdev/effect-library-kit@${dep.version} to devDependencies (run \`pnpm install\`)`
        )
      }

      const scriptWarnings = yield* checkPackageScripts(cwd)
      for (const warning of scriptWarnings) {
        yield* Console.warn(`warning: ${warning}`)
      }

      yield* Console.log(
        `\nRecommended package.json scripts:\n` +
          `  "check": "tsrs --noEmit"\n` +
          `  "lint": "effect-tsgo oxlint && dprint check && elk sync --check"\n` +
          `  "jsdocs": "elk jsdocs"\n` +
          `  "pack-check": "elk pack-check"`
      )
    })
).pipe(Command.withDescription("Bootstrap elk in an Effect library"))

const jsdocsCommand = Command.make(
  "jsdocs",
  {
    check: Flag.Boolean("check").pipe(
      Flag.withDefault(false),
      Flag.withDescription("Exit non-zero when JSDoc diagnostics are found")
    )
  },
  ({ check }) =>
    Effect.gen(function*() {
      const path = yield* Path.Path
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
      const kitRoot = yield* resolveKitRoot()
      const binPath = path.join(kitRoot, "dist", "jsdocs", "bin.js")
      const args = check ? [binPath, "--check"] : [binPath]
      const exitCode = yield* spawner.exitCode(
        ChildProcess.make(process.execPath, args, {
          cwd: process.cwd(),
          stdout: "inherit",
          stderr: "inherit"
        })
      )
      if (exitCode !== 0) {
        return yield* CliSilentFailure.make()
      }
    })
).pipe(Command.withDescription("Extract and validate public API JSDoc"))

const packCheckCommand = Command.make(
  "pack-check",
  {
    noImport: Flag.Boolean("no-import").pipe(
      Flag.withDefault(false),
      Flag.withDescription("Skip runtime ESM import check of built exports")
    )
  },
  ({ noImport }) =>
    Effect.gen(function*() {
      const result = yield* checkPack({ cwd: process.cwd(), checkImports: !noImport })
      if (result.problems.length > 0) {
        yield* Console.error(Arr.join(result.problems, "\n"))
        return yield* CliSilentFailure.make()
      }
      yield* Console.log(`elk pack-check: ok (${result.fileCount} files, ${result.moduleCount} modules)`)
    })
).pipe(Command.withDescription("Verify tarball contents, built declarations, and exports"))

const circularCommand = Command.make(
  "circular",
  {
    dir: Argument.String("dir").pipe(
      Argument.optional,
      Argument.withDescription("Directory to scan (default: src)")
    )
  },
  ({ dir }) =>
    Effect.gen(function*() {
      const result = yield* findCircularDependencies({
        cwd: process.cwd(),
        dir: Option.getOrElse(dir, () => "src")
      })
      if (result.cycles.length > 0) {
        const lines = Arr.map(result.cycles, (cycle) => `  - ${Arr.join([...cycle, cycle[0]!], " -> ")}`)
        yield* Console.error(
          `elk circular: found ${result.cycles.length} circular dependenc${
            result.cycles.length === 1 ? "y" : "ies"
          }:\n${Arr.join(lines, "\n")}`
        )
        return yield* CliSilentFailure.make()
      }
      yield* Console.log(`elk circular: ok (${result.files} files, 0 circular dependencies)`)
    })
).pipe(Command.withDescription("Check source files for runtime circular imports"))

const newCommand = Command.make(
  "new",
  {
    name: Argument.String("name").pipe(
      Argument.withDescription("Package or directory name (e.g. effect-foo or @scope/effect-foo)")
    ),
    scope: Flag.String("scope").pipe(
      Flag.withDefault("@jpowersdev"),
      Flag.withDescription("Default npm scope when name is unscoped")
    ),
    noGit: Flag.Boolean("no-git").pipe(
      Flag.withDefault(false),
      Flag.withDescription("Skip running git init")
    )
  },
  ({ name, noGit, scope }) =>
    Effect.gen(function*() {
      const result = yield* createProject({
        cwd: process.cwd(),
        name,
        scope,
        git: !noGit
      })
      yield* Console.log(
        `Created ${result.pkgName} in ${result.targetDir}\n\nNext steps:\n  cd ${result.repoName}\n  pnpm install\n  pnpm check && pnpm lint && pnpm test`
      )
    })
).pipe(Command.withDescription("Create a new Effect library repo with elk configured"))

const elk = Command.make("elk").pipe(
  Command.withDescription("Effect library kit CLI"),
  Command.withSubcommands([
    newCommand,
    initCommand,
    addCommand,
    syncCommand,
    jsdocsCommand,
    packCheckCommand,
    circularCommand
  ])
)

Command.run(elk, { version: kitPkg.version }).pipe(
  Effect.tapCause((cause) => {
    const failure = Cause.findErrorOption(cause)
    if (
      Option.isSome(failure) &&
      (Schema.is(CliSilentFailure)(failure.value) || CliError.isCliError(failure.value))
    ) {
      return Effect.void
    }
    const pretty = Cause.pretty(cause)
    return Console.error(pretty)
  }),
  Effect.provide(NodeServices.layer),
  NodeRuntime.runMain({ disableErrorReporting: true })
)
