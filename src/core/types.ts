export type Kind =
  | "mouse"
  | "keyboard"
  | "headset"
  | "headphones"
  | "speaker"
  | "gamepad"
  | "phone"
  | "tablet"
  | "pen"
  | "touchpad"
  | "other"

export type Conn = "rf" | "bluetooth" | "usb"

export type Charge = "discharging" | "charging" | "full" | "cable"

// seenAt: monotonic ms of the last good hidraw reading; null for UPower devices (event driven, never stale).
export type Device = {
  id: string
  kind: Kind
  name: string
  pct: number | null
  charge: Charge
  conn: Conn
  seenAt: number | null
}

export type RowState = "normal" | "low" | "critical" | "charging" | "full" | "cable" | "unknown" | "stale"

export type PanelState = "normal" | "low" | "critical" | "charging"

export type Row = {
  id: string
  kind: Kind
  name: string
  conn: Conn
  connLabel: string
  state: RowState
  value: string
  fill: number
  seen: string
}
