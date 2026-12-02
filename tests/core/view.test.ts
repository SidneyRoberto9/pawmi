import assert from "node:assert/strict"
import { test } from "node:test"
import type { Device } from "../../src/core/types.js"
import {
  devicesEqual,
  mergeDevice,
  panelState,
  rowOf,
  STALE_MS,
  seenText,
  sortDevices,
  summary,
} from "../../src/core/view.js"

const NOW = 10_000_000
const dev = (o: Partial<Device>): Device => ({
  id: "x",
  kind: "mouse",
  name: "Rapoo",
  pct: 62,
  charge: "discharging",
  conn: "rf",
  seenAt: null,
  ...o,
})

test("rowOf covers the 8 row states", () => {
  const cases: [Partial<Device>, string, string, number, string][] = [
    [{}, "normal", "62%", 60, ""],
    [{ name: "Soundcore", pct: 18 }, "low", "18%", 20, ""],
    [{ name: "DualSense", pct: 8 }, "critical", "8%", 10, ""],
    [{ name: "JBL Flip 6", pct: 74, charge: "charging" }, "charging", "74%", 70, ""],
    [{ name: "EDIFIER", pct: 100, charge: "full" }, "full", "100%", 100, ""],
    [{ name: "AULA", pct: null, charge: "cable" }, "cable", "no cabo", 0, ""],
    [{ pct: null, charge: "charging" }, "unknown", "carregando", 0, ""],
    [{ name: "AULA", pct: 45, seenAt: NOW - 2 * 3_600_000 }, "stale", "45%", 50, "visto há 2 h"],
  ]
  for (const [o, state, value, fill, seen] of cases) {
    const r = rowOf(dev(o), NOW)
    assert.deepEqual([r.state, r.value, r.fill, r.seen], [state, value, fill, seen])
  }
  const old = NOW - STALE_MS - 1
  for (const [o, value] of [
    [{ pct: null, charge: "cable" }, "no cabo"],
    [{ pct: null, charge: "charging" }, "carregando"],
  ] as [Partial<Device>, string][]) {
    const r = rowOf(dev({ ...o, seenAt: old }), NOW)
    assert.deepEqual([r.state, r.value, r.fill], ["stale", value, 0])
  }
  assert.equal(rowOf(dev({}), NOW).connLabel, "Receptor 2.4 GHz")
})

test("rowOf staleness boundary and empty name", () => {
  assert.equal(rowOf(dev({ seenAt: NOW - STALE_MS }), NOW).state, "normal")
  assert.equal(rowOf(dev({ seenAt: NOW - STALE_MS - 1 }), NOW).state, "stale")
  assert.equal(rowOf(dev({ name: "  ", kind: "speaker" }), NOW).name, "Caixinha de som")
})

test("seenText floors and has a 1 min minimum", () => {
  assert.equal(seenText(1000), "visto há 1 min")
  assert.equal(seenText(59 * 60_000), "visto há 59 min")
  assert.equal(seenText(179 * 60_000), "visto há 2 h")
  assert.equal(seenText(50 * 3_600_000), "visto há 2 d")
})

test("devicesEqual ignores seenAt", () => {
  assert.equal(devicesEqual(dev({ seenAt: 1 }), dev({ seenAt: 2 })), true)
  assert.equal(devicesEqual(dev({}), dev({ pct: 61 })), false)
})

test("mergeDevice keeps the old object with the new seenAt when nothing visible changed", () => {
  const old = dev({ seenAt: 1 })
  const same = mergeDevice(old, dev({ seenAt: 2 }))
  assert.equal(same.device, old)
  assert.equal(same.changed, false)
  assert.equal(old.seenAt, 2)
  const next = dev({ pct: 61, seenAt: 3 })
  assert.deepEqual(mergeDevice(old, next), { device: next, changed: true })
  assert.deepEqual(mergeDevice(undefined, next), { device: next, changed: true })
})

test("sortDevices orders by kind, name, id", () => {
  const out = sortDevices([
    dev({ id: "c", kind: "keyboard" }),
    dev({ id: "b", name: "B" }),
    dev({ id: "a", name: "A" }),
  ])
  assert.deepEqual(
    out.map((d) => d.id),
    ["a", "b", "c"]
  )
})

test("sortDevices sorts by the displayed name", () => {
  const out = sortDevices([
    dev({ id: "a", kind: "speaker", name: "Zeta" }),
    dev({ id: "b", kind: "speaker", name: " " }),
  ])
  assert.deepEqual(
    out.map((d) => d.id),
    ["b", "a"]
  )
})

test("panelState", () => {
  assert.equal(panelState([dev({ pct: 8, seenAt: 0 })]), "critical")
  assert.equal(panelState([dev({ pct: 15 })]), "low")
  assert.equal(panelState([dev({ pct: 8, charge: "charging" })]), "charging")
  assert.equal(panelState([dev({ pct: null, charge: "cable" }), dev({ pct: 100, charge: "full" })]), "normal")
  assert.equal(panelState([dev({})]), "normal")
})

test("summary", () => {
  const rows = [
    rowOf(dev({}), NOW),
    rowOf(dev({ pct: 18 }), NOW),
    rowOf(dev({ pct: 8 }), NOW),
    rowOf(dev({ pct: 74, charge: "charging" }), NOW),
    rowOf(dev({ pct: 100, charge: "full" }), NOW),
  ]
  assert.equal(summary(rows), "5 periféricos · 1 carregando · 2 baixos")
  assert.equal(summary(rows.slice(0, 1)), "1 periférico")
})
