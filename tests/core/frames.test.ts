import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { fileURLToPath } from "node:url"
import { AULA_REQUEST, aulaReply, rapooFrame, receiverKind } from "../../src/core/frames.js"

const hex = (s: string) => Uint8Array.from(s.match(/../g) ?? [], (h) => Number.parseInt(h, 16))
const toHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("")
const dir = fileURLToPath(new URL("../../../tests/fixtures/", import.meta.url))
const fixture = (name: string) => hex(readFileSync(dir + name, "utf8").trim())
const withSum = (s: string) => {
  const b = hex(s.padEnd(38, "0"))
  return Uint8Array.from([...b, b.reduce((a, x) => a + x, 0) & 0xff])
}

test("rapooFrame", () => {
  assert.deepEqual(rapooFrame(hex("bbb00120030120")), { pct: 32, charge: "discharging" })
  assert.deepEqual(rapooFrame(hex("bbb00120030250")), { pct: 80, charge: "charging" })
  assert.deepEqual(rapooFrame(hex("bbb0012003027f")), { pct: null, charge: "charging" })
  assert.equal(rapooFrame(hex("bbb0012003017f")), null)
  assert.equal(rapooFrame(hex("bbb10120030120")), null)
  assert.equal(rapooFrame(hex("bbb001200301")), null)
})

test("AULA_REQUEST", () => {
  assert.equal(toHex(AULA_REQUEST), `134a${"00".repeat(17)}5d`)
})

test("aulaReply", () => {
  assert.deepEqual(aulaReply(hex("134A0100026101000000000000000000000000C2")), { pct: 97, charge: "discharging" })
  assert.deepEqual(aulaReply(hex("134A0100026410000000000000000000000000D4")), { pct: null, charge: "cable" })
  assert.deepEqual(aulaReply(withSum("13ca0100026101")), { pct: 97, charge: "discharging" })
  assert.equal(aulaReply(hex("134A0100026101000000000000000000000000C3")), null)
  assert.equal(aulaReply(withSum("134b0100026101")), null)
  assert.equal(aulaReply(withSum("134a0100020001")), null)
  assert.equal(aulaReply(hex("134A0100026101000000000000000000000000")), null)
})

test("receiverKind", () => {
  assert.equal(receiverKind("24ae", fixture("rapoo-24ae-1230-bb.hex")), "rapoo")
  assert.equal(receiverKind("24ae", fixture("rapoo-24ae-1230-mouse.hex")), null)
  assert.equal(receiverKind("3554", fixture("compx-3554-fa09-ff02.hex")), "aula")
  assert.equal(receiverKind("3554", fixture("compx-3554-fa09-kbd.hex")), null)
  assert.equal(receiverKind("24ae", fixture("compx-3554-fa09-ff02.hex")), null)
})
