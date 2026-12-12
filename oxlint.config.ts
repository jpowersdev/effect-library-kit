import { defineConfig } from "oxlint"
import preset from "./src/oxlint.ts"

export default defineConfig({
  extends: [preset],
  overrides: [{
    // Plain Node CLI commands (no Effect runtime dependency).
    files: ["src/circular.ts", "src/pack-check.ts"],
    rules: {
      "effecttsgo/async-function": "off",
      "effecttsgo/global-json": "off",
      "effecttsgo/node-builtin-import": "off",
      "effecttsgo/prefer-effect-array": "off",
      "effecttsgo/prefer-effect-record": "off",
      "effecttsgo/prefer-effect-string": "off"
    }
  }],
  ignorePatterns: ["dist", "bin", "test", "src/jsdocs"]
})
