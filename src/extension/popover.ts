import Clutter from "gi://Clutter"
import GLib from "gi://GLib"
import St from "gi://St"
import type { Device, Row } from "../core/types.js"
import { rowOf, summary } from "../core/view.js"
import { type IconName, makeIcon, type Tone } from "./icons.js"

const REFRESH_SECONDS = 30
// 398 content - 2x16 row padding - 36 icon tile - 12 column gap (Doop BatteryRow grid). Overlay scrollbars
// take no width, so the track never changes size.
const TRACK_WIDTH = 318

// Value glyph per state (Doop BatteryRow): zap while charging, plug on the charger or the cable.
const GLYPH: Partial<Record<Row["state"], [IconName, Tone]>> = {
  charging: ["zap", "accent"],
  unknown: ["zap", "accent"],
  full: ["plug", "ok"],
  cable: ["plug", "dim"],
}

const label = (styleClass: string, text = ""): St.Label => new St.Label({ style_class: styleClass, text })

const center = { y_align: Clutter.ActorAlign.CENTER }

const rowActor = (row: Row): St.BoxLayout => {
  const actor = new St.BoxLayout({ vertical: true, style_class: `sid-battery-row sid-battery-${row.state}` })

  const head = new St.BoxLayout({ style_class: "sid-battery-row-head" })
  const tile = new St.Bin({ style_class: "sid-battery-tile", ...center })
  const icon = makeIcon(row.kind, "ink", 20)
  icon.set({ x_align: Clutter.ActorAlign.CENTER, ...center })
  tile.set_child(icon)
  if (row.state === "stale") {
    tile.opacity = 128
  }

  const text = new St.BoxLayout({ vertical: true, x_expand: true, style_class: "sid-battery-row-text", ...center })
  const name = label("sid-battery-row-name", row.name)
  name.x_expand = true
  const detail = new St.BoxLayout({ style_class: "sid-battery-row-detail" })
  const conn = makeIcon(row.conn, "dim", 12)
  conn.set(center)
  detail.add_child(conn)
  detail.add_child(label("sid-battery-row-conn", row.connLabel))
  if (row.seen) {
    detail.add_child(label("sid-battery-row-conn", `· ${row.seen}`))
  }
  text.add_child(name)
  text.add_child(detail)

  const value = new St.BoxLayout({ style_class: "sid-battery-row-value", ...center })
  const glyph = GLYPH[row.state]
  if (glyph) {
    const glyphIcon = makeIcon(glyph[0], glyph[1], 12)
    glyphIcon.set(center)
    value.add_child(glyphIcon)
  }
  value.add_child(label("sid-battery-row-value-text", row.value))

  head.add_child(tile)
  head.add_child(text)
  head.add_child(value)

  // The track stays in every state so the row height never changes; cable and unknown have no fill.
  const track = new St.Widget({ style_class: "sid-battery-track", clip_to_allocation: true })
  track.set_width(TRACK_WIDTH)
  if (row.state !== "cable" && row.state !== "unknown") {
    const fill = new St.Widget({ style_class: "sid-battery-fill" })
    fill.set_width(Math.round((row.fill / 100) * TRACK_WIDTH))
    track.add_child(fill)
  }

  actor.add_child(head)
  actor.add_child(track)
  return actor
}

// Doop frame 1.1: header, section label, scrolling rows, footer with the summary. Rows are rebuilt only while
// the popover is open and only when a row changed; a 30 s tick keeps "visto há" current.
export class Popover {
  readonly actor = new St.BoxLayout({ vertical: true, style_class: "sid-battery-popover" })
  private scroll = new St.ScrollView({
    style_class: "sid-battery-scroll",
    hscrollbar_policy: St.PolicyType.NEVER,
    vscrollbar_policy: St.PolicyType.AUTOMATIC,
    overlay_scrollbars: true,
  })
  private body = new St.BoxLayout({ vertical: true })
  private footer = label("sid-battery-footer")
  private list: Device[] = []
  private open = false
  private tickId = 0
  // The rows on screen, serialised: equal rows build identical actors, so a tick that changes nothing skips the rebuild.
  private shown = ""

  constructor() {
    this.scroll.add_child(this.body)
    this.footer.y_align = Clutter.ActorAlign.CENTER
    this.actor.add_child(label("sid-battery-header", "sid-battery"))
    this.actor.add_child(label("sid-battery-section", "periféricos"))
    this.actor.add_child(this.scroll)
    this.actor.add_child(this.footer)
  }

  setDevices(list: Device[]): void {
    this.list = list
    if (this.open) {
      this.render()
    }
  }

  setOpen(open: boolean): void {
    this.open = open
    this.stopTick()
    if (open) {
      this.render()
      this.tickId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, REFRESH_SECONDS, () => {
        this.render()
        return GLib.SOURCE_CONTINUE
      })
    }
  }

  destroy(): void {
    this.open = false
    this.stopTick()
    this.actor.destroy()
  }

  private stopTick(): void {
    if (this.tickId !== 0) {
      GLib.source_remove(this.tickId)
      this.tickId = 0
    }
  }

  private render(): void {
    const now = GLib.get_monotonic_time() / 1000
    const rows = this.list.map((d) => rowOf(d, now))
    const shown = JSON.stringify(rows)
    if (shown === this.shown) {
      return
    }
    this.shown = shown
    this.body.destroy_all_children()
    for (const row of rows) {
      this.body.add_child(rowActor(row))
    }
    this.footer.text = summary(rows)
  }
}
