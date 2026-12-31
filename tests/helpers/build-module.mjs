import { build } from "esbuild"
import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { Script } from "node:vm"

// Bundles used by tests live in real files with inline source maps so V8
// coverage and c8 can attribute execution back to the TypeScript sources.
const directory = join(process.cwd(), ".test-build-cache")
mkdirSync(directory, { recursive: true })
let sequence = 0

export async function compileBundle(options = {}, format = "esm", transform = (code) => code) {
  const extension = format === "cjs" ? "cjs" : "mjs"
  const result = await build({
    bundle: true, platform: "node", ...options, format, write: false,
    sourcemap: "inline", sourcesContent: true, sourceRoot: "../",
  })
  const filename = join(directory, `${process.pid}-${sequence++}.${extension}`)
  const code = transform(result.outputFiles[0].text)
  writeFileSync(filename, code)
  return { code, filename }
}

export async function importBuild(options = {}, transform) {
  const { filename } = await compileBundle(options, "esm", transform)
  return import(pathToFileURL(filename).href)
}

export function importCode(code, options = {}) {
  return importBuild({ ...options, stdin: { contents: code, loader: "js", resolveDir: process.cwd(), ...options.stdin } })
}

export async function prepareCommonJs(options = {}) {
  const { code, filename } = await compileBundle(options, "cjs")
  return {
    filename,
    run(globals = {}) {
      const module = { exports: {} }
      new Script(code, { filename }).runInNewContext({ module, exports: module.exports, ...globals })
      return module.exports
    },
  }
}

export async function runCommonJs(options = {}, globals = {}) {
  const prepared = await prepareCommonJs(options)
  return prepared.run(globals)
}

export function runCodeCommonJs(code, globals = {}, filename = join(directory, `${process.pid}-${sequence++}.cjs`)) {
  writeFileSync(filename, code)
  const module = { exports: {} }
  new Script(code, { filename }).runInNewContext({ module, exports: module.exports, ...globals })
  return module.exports
}
