import type { Extension } from "resource:///org/gnome/shell/extensions/extension.js"
import * as Main from "resource:///org/gnome/shell/ui/main.js"
import { Devices } from "./devices.js"
import { clearIconCache } from "./icons.js"
import { Indicator } from "./indicator.js"

// Carregada pelo extension.js da pasta build-* mais nova (ver deploy.sh).
export default class SidBattery {
  private devices: Devices | null = null
  private indicator: Indicator | null = null

  constructor(private readonly ext: Extension) {}

  enable(): void {
    const indicator = new Indicator()
    const devices = new Devices(() => indicator.setDevices(devices.list()))
    this.indicator = indicator
    this.devices = devices
    Main.panel.addToStatusArea(this.ext.uuid, indicator.button)
    devices.start()
  }

  disable(): void {
    this.devices?.destroy()
    this.indicator?.destroy()
    this.devices = null
    this.indicator = null
    clearIconCache()
  }
}
