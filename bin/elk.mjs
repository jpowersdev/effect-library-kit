#!/usr/bin/env node
import * as fs from "node:fs"
import * as path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

const selfCli = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../dist/cli.js")
const localCli = path.resolve(process.cwd(), "node_modules/@jpowersdev/effect-library-kit/dist/cli.js")

const target = fs.existsSync(localCli) && fs.realpathSync(localCli) !== fs.realpathSync(selfCli)
  ? localCli
  : selfCli

await import(pathToFileURL(target).href)
