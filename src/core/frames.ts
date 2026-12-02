import type { Charge } from "./types.js"

// Parsers puros dos frames HID, sem gi://, testados por tests/core/frames.test.ts.

export type Reading = { pct: number | null; charge: Charge }

// Receptor Rapoo VT legado (24ae:12xx): o mouse empurra sozinho, a cada ~3 s, o report
// BB B0 <modo> <dpi lo> <dpi hi> <estado 1=descarregando 2=carregando> <porcentagem; 7F=desconhecida>.
export const rapooFrame = (b: Uint8Array): Reading | null => {
  if (b.length < 7 || b[0] !== 0xbb || b[1] !== 0xb0 || (b[5] !== 1 && b[5] !== 2)) {
    return null
  }
  const pct = b[6] as number
  if (pct > 100 && !(b[5] === 2 && pct === 0x7f)) {
    return null
  }
  return { pct: pct <= 100 ? pct : null, charge: b[5] === 2 ? "charging" : "discharging" }
}

const sum = (b: Uint8Array) => b.reduce((a, x) => a + x, 0) & 0xff

// Receptor Compx dos AULA (3554:*): report 0x13 de 20 bytes, comando 0x4A, último byte = soma dos anteriores.
export const AULA_REQUEST = Uint8Array.from([0x13, 0x4a, ...new Array<number>(17).fill(0), 0x5d])

// O receptor manda outros frames 0x13, então só vale comando 0x4A (bit alto ignorado) com checksum certo.
// Byte 5 = nível 1–100; byte 6 = 0x01 na bateria, 0x10 no cabo (aí o nível sempre diz 100).
export const aulaReply = (b: Uint8Array): Reading | null => {
  if (b.length < 20 || b[0] !== 0x13 || ((b[1] as number) & 0x7f) !== 0x4a || b[19] !== sum(b.subarray(0, 19))) {
    return null
  }
  if (b[6] === 0x10) {
    return { pct: null, charge: "cable" }
  }
  const pct = b[5] as number
  return pct >= 1 && pct <= 100 ? { pct, charge: "discharging" } : null
}

const has = (b: Uint8Array, seq: number[]) => b.some((_, i) => seq.every((x, j) => b[i + j] === x))

export const receiverKind = (vendor: string, descriptor: Uint8Array): "rapoo" | "aula" | null => {
  if (vendor === "24ae" && has(descriptor, [0x85, 0xbb])) {
    return "rapoo"
  }
  if (vendor === "3554" && has(descriptor, [0x06, 0x02, 0xff]) && has(descriptor, [0x85, 0x13])) {
    return "aula"
  }
  return null
}
