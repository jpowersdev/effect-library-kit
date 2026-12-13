// Shared oxlint preset for Effect libraries: oxlint's default rules plus every
// rule of the Effect language service (@effect/tsgo) as an error, including
// those its presets leave off. Its rules are type-aware (`effect-tsgo oxlint`).
import { antipattern, correctness, effectNative, maintainers, style } from "@effect/tsgo/oxlint-presets"
import * as Arr from "effect/Array"
import * as Record from "effect/Record"
import { defineConfig, type OxlintConfig } from "oxlint"

const effect = [correctness, antipattern, effectNative, style, maintainers]

export const preset: OxlintConfig = defineConfig({
  // The presets turn on the effecttsgo plugin and type-aware linting.
  extends: effect,
  options: { typeAware: true, typeCheck: true, reportUnusedDisableDirectives: "error" },
  rules: {
    ...Record.fromEntries(
      Arr.flatMap(
        effect,
        (config) => Arr.map(Record.keys<string, unknown>(config.rules ?? {}), (rule) => [rule, "error"] as const)
      )
    ),
    // As in Effect's own repository: these warn an app that it depends on an
    // API that may break. Libraries built on experimental/unstable Effect APIs
    // mark their own public APIs accordingly.
    "effecttsgo/experimental-api-usage": "off",
    "effecttsgo/unstable-api-usage": "off",
    // Only the public API promises a stability.
    "effecttsgo/api-stability-leak": "off",
    // As effect/ui's hosts (html, native, opentui): commands, subscriptions
    // and constructors start a value rather than transform one, so they have
    // no data-last form. A combinator that transforms a value should get one,
    // through `dual`.
    "effecttsgo/missing-pipeable-signature": "off"
  },
  overrides: [{
    files: ["src/**"],
    excludeFiles: ["src/internal/**", "src/index.ts", "src/**/index.ts"],
    rules: { "effecttsgo/api-stability-leak": "error" }
  }, {
    // Effect convention: internal modules use lowerCamelCase filenames.
    files: ["src/internal/**"],
    plugins: ["unicorn"],
    rules: { "unicorn/filename-case": ["error", { case: "camelCase" }] }
  }, {
    // Plain Node build scripts, outside Effect (Effect's own repository lets
    // its scripts log to the console too).
    files: ["scripts/**"],
    rules: {
      "effecttsgo/global-console": "off",
      "effecttsgo/node-builtin-import": "off",
      "effecttsgo/process-env": "off"
    }
  }]
})

/**
 * Opt-in oxlint preset for `@effect/vitest` test suites: enables the `vitest`
 * plugin, registers Effect test block helpers with `vitest/no-standalone-expect`,
 * and relaxes runtime-boundary Effect rules inside `test/**`.
 *
 * Usage: `extends: [preset, vitestTestOverride]`
 */
export const vitestTestOverride: OxlintConfig = defineConfig({
  plugins: ["vitest"],
  overrides: [{
    files: ["test/**"],
    rules: {
      "effecttsgo/async-function": "off",
      "effecttsgo/crypto-random-uuid": "off",
      "effecttsgo/crypto-random-uuid-in-effect": "off",
      "effecttsgo/extends-native-error": "off",
      "effecttsgo/global-console": "off",
      "effecttsgo/global-console-in-effect": "off",
      "effecttsgo/global-date": "off",
      "effecttsgo/global-date-in-effect": "off",
      "effecttsgo/global-fetch": "off",
      "effecttsgo/global-fetch-in-effect": "off",
      "effecttsgo/global-json": "off",
      "effecttsgo/global-json-in-effect": "off",
      "effecttsgo/global-random": "off",
      "effecttsgo/global-random-in-effect": "off",
      "effecttsgo/global-timers": "off",
      "effecttsgo/global-timers-in-effect": "off",
      "effecttsgo/instance-of-schema": "off",
      "effecttsgo/new-promise": "off",
      "effecttsgo/node-builtin-import": "off",
      "effecttsgo/prefer-effect-array": "off",
      "effecttsgo/prefer-effect-number": "off",
      "effecttsgo/prefer-effect-record": "off",
      "effecttsgo/prefer-effect-string": "off",
      "effecttsgo/process-env": "off",
      "effecttsgo/process-env-in-effect": "off",
      "effecttsgo/promise-all-in-effect": "off",
      "effecttsgo/promise-race-in-effect": "off",
      "effecttsgo/schema-sync": "off",
      "effecttsgo/strict-effect-provide": "off",
      "vitest/no-standalone-expect": [
        "error",
        {
          additionalTestBlockFunctions: [
            "it.effect",
            "it.live",
            "it.scoped",
            "it.scopedLive",
            "it.layer",
            "it.effect.skipIf",
            "it.live.skipIf",
            "layer"
          ]
        }
      ]
    }
  }]
})

export default preset
