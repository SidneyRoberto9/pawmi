import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { fileURLToPath } from "node:url"

const root = fileURLToPath(new URL("../../../", import.meta.url))

test("embedded icon colours mirror the design tokens", () => {
  const source = readFileSync(`${root}src/extension/icons.ts`, "utf8")
  const tokens = JSON.parse(readFileSync(`${root}src/tokens.json`, "utf8")) as Record<string, string>
  const expected = {
    ink: "color-ink",
    dim: "color-ink-dim",
    faint: "color-ink-faint",
    ok: "color-ok",
    warn: "color-warn",
    danger: "color-danger",
    accent: "color-accent",
  }
  for (const [tone, token] of Object.entries(expected)) {
    const match = new RegExp(`${tone}: "(#[0-9A-Fa-f]{6})"`).exec(source)
    assert.equal(match?.[1]?.toUpperCase(), tokens[token]?.toUpperCase(), tone)
  }
})
