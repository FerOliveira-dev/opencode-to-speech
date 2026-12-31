import assert from "node:assert/strict"
import { test } from "node:test"
import { AudioCache } from "../../src/reading/audio-cache.ts"

test("audio cache evicts least recently read audio by byte budget", () => {
  const cache = new AudioCache(4)
  cache.put("a", Buffer.from("aa"))
  cache.put("b", Buffer.from("bb"))
  assert.equal(cache.get("a").toString(), "aa")
  cache.put("c", Buffer.from("cc"))
  assert.equal(cache.get("b"), undefined)
  assert.equal(cache.get("a").toString(), "aa")
  assert.equal(cache.get("c").toString(), "cc")
})

test("oversized audio does not evict useful entries and instances are isolated", () => {
  const cache = new AudioCache(2)
  cache.put("a", Buffer.from("aa"))
  cache.put("large", Buffer.from("large"))
  assert.equal(cache.get("a").toString(), "aa")
  assert.equal(cache.get("large"), undefined)
  assert.equal(new AudioCache(2).get("a"), undefined)
})
