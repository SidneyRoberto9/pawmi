import Gio from "gi://Gio"
import GLib from "gi://GLib"
import St from "gi://St"
import type { Conn, Kind } from "../core/types.js"

// Lucide outline icons (Doop components DeviceIcon, Connection, BatteryRow, BatteryPanelIcon), embedded as
// Gio.BytesIcon with the stroke colour baked in: St recolours symbolic icons by overriding `fill`, which would
// fill the open strokes. Hex values mirror src/tokens.json (checked by tests/core/icons.test.ts).
export const TONES = {
  ink: "#E8E9EB", // color-ink
  dim: "#A2A6AD", // color-ink-dim
  faint: "#6C7179", // color-ink-faint
  ok: "#5FC98A", // color-ok
  warn: "#E6D05C", // color-warn
  danger: "#EE6A5F", // color-danger
  accent: "#A970FF", // color-accent
} as const

export type Tone = keyof typeof TONES

export type IconName =
  | Kind
  | Conn
  | "zap"
  | "plug"
  | "battery-medium"
  | "battery-low"
  | "battery-warning"
  | "battery-charging"

const SHAPES: Record<IconName, string> = {
  mouse: '<rect width="14" height="20" x="5" y="2" rx="7"/><path d="M12 6v4"/>',
  keyboard:
    '<path d="M10 8h.01M12 12h.01M14 8h.01M16 12h.01M18 8h.01M6 8h.01M7 16h10m-9-4h.01"/><rect width="20" height="16" x="2" y="4" rx="2"/>',
  headset:
    '<path d="M3 11h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zm0 0a9 9 0 1 1 18 0m0 0v5a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2z"/><path d="M21 16v2a4 4 0 0 1-4 4h-5"/>',
  headphones:
    '<path d="M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3"/>',
  speaker:
    '<rect width="16" height="20" x="4" y="2" rx="2"/><path d="M12 6h.01"/><circle cx="12" cy="14" r="4"/><path d="M12 14h.01"/>',
  gamepad:
    '<path d="M6 11h4M8 9v4m7-1h.01M18 10h.01m-.69-5H6.68a4 4 0 0 0-3.978 3.59l-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258q-.01-.075-.017-.151A4 4 0 0 0 17.32 5"/>',
  phone: '<rect width="14" height="20" x="5" y="2" rx="2"/><path d="M12 18h.01"/>',
  tablet: '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="M18 12h.01"/>',
  pen: '<path d="M13 21h8m.174-14.188a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/>',
  touchpad: '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="M2 15h20M12 15v5"/>',
  other: '<path d="M22 14v-4"/><rect width="16" height="12" x="2" y="6" rx="2"/>',
  bluetooth: '<path d="m7 7l10 10l-5 5V2l5 5L7 17"/>',
  rf: '<path d="M5 16v2m14-2v2"/><rect width="20" height="8" x="2" y="8" rx="2"/><path d="M18 12h.01"/>',
  usb: '<circle cx="10" cy="7" r="1"/><circle cx="4" cy="20" r="1"/><path d="M4.7 19.3L19 5m2-2l-3 1l2 2ZM9.26 7.68L5 12l2 5m3-3l5 2l3.5-3.5"/><path d="m18 12l1-1l1 1l-1 1Z"/>',
  zap: '<path d="M15.914 4a1.5 1.5 0 0 0-2.474-1.561l-9 9A1.5 1.5 0 0 0 5.5 14h4.002a.5.5 0 0 1 .471.666L8.086 20a1.5 1.5 0 0 0 2.475 1.56l9-9A1.5 1.5 0 0 0 18.5 10h-3.997a.5.5 0 0 1-.472-.667z"/>',
  plug: '<path d="M12 22v-5m3-9V2m2 6a1 1 0 0 1 1 1v4a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1zM9 8V2"/>',
  "battery-medium": '<path d="M10 14v-4m12 4v-4M6 14v-4"/><rect width="16" height="12" x="2" y="6" rx="2"/>',
  "battery-low": '<path d="M22 14v-4M6 14v-4"/><rect width="16" height="12" x="2" y="6" rx="2"/>',
  "battery-warning":
    '<path d="M10 16h.01M10 8v4m4-6h2a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2m8-4v-4M6 18H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h2"/>',
  "battery-charging":
    '<path d="m11 7l-3 5h4l-3 5m5.856-11H16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.935M22 14v-4M5.14 18H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h2.936"/>',
}

const cache = new Map<string, Gio.Icon>()
const encoder = new TextEncoder()

export const gicon = (name: IconName, tone: Tone): Gio.Icon => {
  const key = `${name}:${tone}`
  let icon = cache.get(key)
  if (!icon) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="64" height="64" fill="none" stroke="${TONES[tone]}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${SHAPES[name]}</svg>`
    icon = new Gio.BytesIcon({ bytes: GLib.Bytes.new(encoder.encode(svg)) })
    cache.set(key, icon)
  }

  return icon
}

export const makeIcon = (name: IconName, tone: Tone, size = 16): St.Icon =>
  new St.Icon({ gicon: gicon(name, tone), icon_size: size, style_class: "sid-battery-icon" })

export const clearIconCache = (): void => cache.clear()
