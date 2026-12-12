import { defineConfig } from "oxlint"
import preset from "./src/oxlint.ts"

export default defineConfig({
  extends: [preset],
  ignorePatterns: ["dist", "bin", "test", "src/jsdocs"]
})
