import type { Conn, Device, Kind, PanelState, Row, RowState } from "./types.js"

export const STALE_MS = 330_000

export const KIND_ORDER: Kind[] = [
  "mouse",
  "keyboard",
  "headset",
  "headphones",
  "speaker",
  "gamepad",
  "phone",
  "tablet",
  "pen",
  "touchpad",
  "other",
]

export const KIND_LABEL: Record<Kind, string> = {
  mouse: "Mouse",
  keyboard: "Teclado",
  headset: "Headset",
  headphones: "Fone",
  speaker: "Caixinha de som",
  gamepad: "Controle",
  phone: "Celular",
  tablet: "Tablet",
  pen: "Caneta",
  touchpad: "Touchpad",
  other: "Periférico",
}

export const CONN_LABEL: Record<Conn, string> = {
  rf: "Receptor 2.4 GHz",
  bluetooth: "Bluetooth",
  usb: "USB",
}

export const devicesEqual = (a: Device, b: Device): boolean =>
  a.id === b.id &&
  a.kind === b.kind &&
  a.name === b.name &&
  a.pct === b.pct &&
  a.charge === b.charge &&
  a.conn === b.conn

// A new reading that changes nothing visible only refreshes seenAt on the object the UI already holds, so the
// popover sees the device as live without a rebuild.
export const mergeDevice = (old: Device | undefined, dev: Device): { device: Device; changed: boolean } => {
  if (old && devicesEqual(old, dev)) {
    old.seenAt = dev.seenAt
    return { device: old, changed: false }
  }
  return { device: dev, changed: true }
}

const shownName = (d: Device): string => d.name.trim() || KIND_LABEL[d.kind]

export const sortDevices = (list: Device[]): Device[] =>
  [...list].sort(
    (a, b) =>
      KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) ||
      shownName(a).localeCompare(shownName(b)) ||
      a.id.localeCompare(b.id)
  )

export const seenText = (ms: number): string => {
  const min = Math.max(1, Math.floor(ms / 60_000))
  if (min < 60) {
    return `visto há ${min} min`
  }
  const h = Math.floor(min / 60)
  return h < 24 ? `visto há ${h} h` : `visto há ${Math.floor(h / 24)} d`
}

const stateOf = (d: Device, stale: boolean): RowState => {
  if (stale) {
    return "stale"
  }
  if (d.charge === "cable") {
    return "cable"
  }
  if (d.pct === null) {
    return "unknown"
  }
  if (d.charge === "full" || (d.charge === "charging" && d.pct >= 100)) {
    return "full"
  }
  if (d.charge === "charging") {
    return "charging"
  }
  if (d.pct <= 10) {
    return "critical"
  }
  return d.pct <= 20 ? "low" : "normal"
}

export const rowOf = (d: Device, nowMs: number): Row => {
  const age = d.seenAt === null ? 0 : nowMs - d.seenAt
  const live = stateOf(d, false)
  const state = d.seenAt !== null && age > STALE_MS ? "stale" : live
  let value = d.pct === null ? "" : `${d.pct}%`
  if (live === "cable") {
    value = "no cabo"
  } else if (live === "unknown") {
    value = "carregando"
  }
  return {
    id: d.id,
    kind: d.kind,
    name: shownName(d),
    conn: d.conn,
    connLabel: CONN_LABEL[d.conn],
    state,
    value,
    fill: d.pct === null ? 0 : Math.round(d.pct / 10) * 10,
    seen: state === "stale" ? seenText(age) : "",
  }
}

const isCharging = (d: Device): boolean => d.charge === "charging"
const counts = (d: Device): boolean => d.pct !== null && d.charge !== "full" && d.charge !== "cable" && !isCharging(d)

export const panelState = (list: Device[]): PanelState => {
  const live = list.filter(counts)
  if (live.some((d) => (d.pct as number) <= 10)) {
    return "critical"
  }
  if (live.some((d) => (d.pct as number) <= 20)) {
    return "low"
  }
  return list.some((d) => isCharging(d) || (d.pct === null && d.charge !== "cable")) ? "charging" : "normal"
}

export const summary = (rows: Row[]): string => {
  const charging = rows.filter((r) => r.state === "charging" || r.state === "unknown").length
  const low = rows.filter((r) => r.state === "low" || r.state === "critical").length
  const parts = [`${rows.length} ${rows.length === 1 ? "periférico" : "periféricos"}`]
  if (charging) {
    parts.push(`${charging} carregando`)
  }
  if (low) {
    parts.push(`${low} ${low === 1 ? "baixo" : "baixos"}`)
  }
  return parts.join(" · ")
}
