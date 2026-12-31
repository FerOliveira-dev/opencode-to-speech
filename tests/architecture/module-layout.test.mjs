import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { test } from "node:test"

// Architecture regressions for the domain layout migration. These checks read
// the real tree: no bundler is involved, so import.meta.url-based asset
// locations are verified at their true source depth.
const root = fileURLToPath(new URL("../..", import.meta.url))
const srcDir = join(root, "src")

function sourceFiles(dir) {
  const files = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) files.push(...sourceFiles(path))
    else if (entry.name.endsWith(".ts")) files.push(path)
  }
  return files
}

test("removed module paths and compatibility facades stay absent from src", () => {
  for (const path of [
    "src/gui-ps", "src/gui", "src/stt", "src/tts", "src/capture",
    "src/service.ts", "src/settings.ts", "src/rpc.ts", "src/tts.ts", "src/libra.ts",
    "src/gpus.ts", "src/owned-process.ts", "src/desktop-process.ts", "src/model-recovery.ts",
    "src/model-catalog.ts", "src/local-setup.ts", "src/local-model-install.ts",
  ]) {
    assert.equal(existsSync(join(root, path)), false, path)
  }
})

test("package exports and scripts point to existing entries", () => {
  const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"))
  assert.equal(pkg.exports["."], "./src/index.ts")
  assert.equal(pkg.exports["./rpc"], "./src/server/rpc.ts")
  assert.equal(pkg.exports["./gui-experimental"], "./gui/plugin.toml")
  for (const target of Object.values(pkg.exports)) assert.ok(existsSync(resolve(root, target)), target)
  assert.match(pkg.scripts["build:gui"], /src\/ui\/entry\.ts/)
  assert.match(pkg.scripts["build:gui"], /--outfile=gui\/init\.js/)
  assert.ok(existsSync(join(root, "src/ui/entry.ts")))
  assert.ok(existsSync(join(root, "gui/plugin.toml")))
  assert.ok(existsSync(join(root, "gui/init.js")))
  assert.ok(readFileSync(join(root, "gui/plugin.toml"), "utf8").includes('entry = "init.js"'))
})

test("every relative asset URL in src resolves at its real depth", () => {
  let checked = 0
  for (const file of sourceFiles(srcDir)) {
    const source = readFileSync(file, "utf8")
    let cursor = 0
    while ((cursor = source.indexOf("new URL(", cursor)) !== -1) {
      // Balanced call window: only the URL arguments belong to this call.
      let depth = 0
      let end = cursor + "new URL".length
      for (; end < source.length; end++) {
        if (source[end] === "(") depth++
        else if (source[end] === ")") { depth--; if (!depth) { end++; break } }
      }
      const args = source.slice(cursor, end)
      for (const match of args.matchAll(/["']((?:\.{1,2}\/)[^"']+)["']/g)) {
        const target = resolve(dirname(file), match[1])
        assert.ok(existsSync(target), `${file}: asset ausente em ${match[1]}`)
        checked++
      }
      cursor = end
    }
  }
  assert.ok(checked >= 8, `esperava vários assets referenciados, encontrei ${checked}`)
})

test("every relative import in src resolves to a real module", () => {
  let checked = 0
  for (const file of sourceFiles(srcDir)) {
    const source = readFileSync(file, "utf8")
    for (const match of source.matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)) {
      const specifier = match[1]
      if (!specifier.startsWith(".")) continue
      const base = resolve(dirname(file), specifier)
      const found = existsSync(base) || (specifier.endsWith(".ts") === false && existsSync(`${base}.ts`))
      assert.ok(found, `${file}: import ausente ${specifier}`)
      checked++
    }
  }
  assert.ok(checked > 60, `esperava o grafo de imports inteiro, contagem ${checked}`)
})

test("reading synthesis imports and runs from a checkout-external working directory", () => {
  // The test process bundles sources through esbuild, which hides the real
  // import.meta.url depth. This spawns a real node process with a temporary
  // cwd outside the checkout and imports the source module directly, proving
  // the vendored WASM and speech pack are located from src/reading/ itself.
  const outside = mkdtempSync(join(realpathSync(tmpdir()), "module-layout-"))
  try {
    const target = pathToFileURL(join(srcDir, "reading/synthesis.ts")).href
    const script = [
      `const { cleanForSpeech } = await import(${JSON.stringify(target)})`,
      `const out = cleanForSpeech("2 + 3")`,
      `if (!out.includes("dois mais três")) { console.error("saída inesperada:", out); process.exit(1) }`,
      `console.log(out)`,
    ].join("\n")
    const result = spawnSync(process.execPath, ["--experimental-strip-types", "--input-type=module", "-e", script], {
      cwd: outside, encoding: "utf8", timeout: 60_000,
    })
    assert.equal(result.status, 0, result.stderr || result.stdout || String(result.error))
    assert.match(result.stdout, /dois mais três/)
  } finally {
    rmSync(outside, { recursive: true, force: true })
  }
})
