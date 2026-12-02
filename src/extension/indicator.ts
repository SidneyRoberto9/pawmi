import * as PanelMenu from "resource:///org/gnome/shell/ui/panelMenu.js"
import type * as PopupMenu from "resource:///org/gnome/shell/ui/popupMenu.js"
import type { Device, PanelState } from "../core/types.js"
import { KIND_LABEL, panelState } from "../core/view.js"
import { gicon, type IconName, makeIcon, type Tone } from "./icons.js"
import { Popover } from "./popover.js"

const NAME = "Bateria dos periféricos"

const GLYPH: Record<PanelState, [IconName, Tone]> = {
  normal: ["battery-medium", "ink"],
  low: ["battery-low", "warn"],
  critical: ["battery-warning", "danger"],
  charging: ["battery-charging", "accent"],
}

// ui/popupMenu.js signals are untyped in @girs/gnome-shell.
type OpenStateSource = {
  connect(signal: "open-state-changed", callback: (menu: unknown, open: boolean) => void): number
  disconnect(id: number): void
}

const label = (d: Device): string =>
  `${d.name.trim() || KIND_LABEL[d.kind]} ${d.pct === null ? "carregando" : `${d.pct}%`}`

// The device behind a non-normal panel state, mirroring the rules of panelState in core/view.ts.
const worst = (list: Device[], state: PanelState): string => {
  const d =
    state === "charging"
      ? list.find((x) => x.charge === "charging" || (x.pct === null && x.charge !== "cable"))
      : list
          .filter((x) => x.pct !== null && x.charge === "discharging")
          .sort((a, b) => (a.pct as number) - (b.pct as number))[0]
  return d ? label(d) : ""
}

// The top-bar button: one battery glyph coloured by the worst device; hidden when there is no device.
export class Indicator {
  readonly button = new PanelMenu.Button(0.5, "sid-battery", false)
  private popover = new Popover()
  private icon = makeIcon("battery-medium", "ink")
  private openId = 0

  constructor() {
    this.button.add_style_class_name("sid-battery-indicator")
    this.button.add_child(this.icon)
    this.button.accessible_name = NAME
    this.button.visible = false

    const menu = this.button.menu as PopupMenu.PopupMenu
    menu.actor.add_style_class_name("sid-battery-menu")
    menu.box.add_child(this.popover.actor)
    this.openId = (menu as unknown as OpenStateSource).connect("open-state-changed", (_menu, open) =>
      this.popover.setOpen(open)
    )
  }

  setDevices(list: Device[]): void {
    const state = panelState(list)
    const [name, tone] = GLYPH[state]
    this.icon.gicon = gicon(name, tone)
    const detail = state === "normal" ? "" : worst(list, state)
    this.button.accessible_name = detail ? `${NAME}: ${detail}` : NAME
    this.button.visible = list.length > 0
    if (list.length === 0) {
      this.button.menu.close(false)
    }
    this.popover.setDevices(list)
  }

  destroy(): void {
    ;(this.button.menu as unknown as OpenStateSource).disconnect(this.openId)
    this.popover.destroy()
    this.button.destroy()
  }
}
