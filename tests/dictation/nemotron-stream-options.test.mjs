import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { test } from "node:test"
import { readFileSync } from "node:fs"

test("Nemotron uses the official cache-aware stream without endpoint resets", () => {
  const backend = readFileSync("tools/nemotron-local/official_streaming.py", "utf8")
  assert.match(backend, /is_streaming=True/)
  assert.match(backend, /use_decoder_cache=True/)
  assert.match(backend, /encoder_cache/)
  assert.doesNotMatch(backend, /endpoint_detection|is_endpoint|\.reset\(/)
})

test("Nemotron keeps automatic language and protocol stream options", () => {
  const result = spawnSync(process.env.TEST_PYTHON || "python3", ["-c", `
import importlib.util
spec = importlib.util.spec_from_file_location("dictate", "tools/nemotron-local/dictate.py")
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
class Stream:
    def __init__(self):
        self.options = {}
    def set_option(self, key, value):
        self.options[key] = value
stream = Stream()
expected = {"language": "auto", "keep_leading_punct": "1"}
module.configure_stream(stream)
assert stream.options == expected
stream.options.clear()
module.configure_stream(stream)
assert stream.options == expected
`], { encoding: "utf8", env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" } })
  assert.equal(result.status, 0, result.stderr || result.stdout)
})
