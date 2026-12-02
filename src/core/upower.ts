import type { Charge, Conn, Kind } from "./types.js"

const KINDS: Record<string, Kind> = {
  mouse: "mouse",
  keyboard: "keyboard",
  headset: "headset",
  headphones: "headphones",
  speakers: "speaker",
  "gaming-input": "gamepad",
  phone: "phone",
  tablet: "tablet",
  pen: "pen",
  touchpad: "touchpad",
}

export const kindOf = (upowerKind: string): Kind => KINDS[upowerKind] ?? "other"

// ponytail: a DualSense on the USB cable still reports its MAC and shows Bluetooth.
export const connOf = (nativePath: string): Conn => {
  if (nativePath.includes("bluez") || /([0-9a-f]{2}[:_]){5}[0-9a-f]{2}/i.test(nativePath)) {
    return "bluetooth"
  }
  return nativePath.startsWith("hidpp_battery") ? "rf" : "usb"
}

export const chargeOf = (state: string): Charge => {
  if (state === "charging" || state === "pending-charge") {
    return "charging"
  }
  return state === "fully-charged" ? "full" : "discharging"
}
