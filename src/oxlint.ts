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

export default preset
