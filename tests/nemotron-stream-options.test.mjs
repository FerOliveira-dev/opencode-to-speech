import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { test } from "node:test"
import { readFileSync } from "node:fs"

test("Nemotron does not reset recognition on speech pauses", () => {
  const source = readFileSync("tools/nemotron-local/dictate.py", "utf8")
  assert.match(source, /enable_endpoint_detection=False/)
  assert.doesNotMatch(source, /recognizer\.(?:reset|is_endpoint)\(/)
})

test("Nemotron uses automatic language prompt and preserves punctuation after reset", () => {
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
