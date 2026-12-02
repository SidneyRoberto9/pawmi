import assert from "node:assert/strict"
import { test } from "node:test"
import { chargeOf, connOf, kindOf } from "../../src/core/upower.js"

test("kindOf maps UPower kinds", () => {
  assert.equal(kindOf("speakers"), "speaker")
  assert.equal(kindOf("headset"), "headset")
  assert.equal(kindOf("gaming-input"), "gamepad")
  assert.equal(kindOf("monitor"), "other")
})

test("connOf infers the connection from the native path", () => {
  assert.equal(connOf("/org/bluez/hci0/dev_AA_BB_CC_DD_EE_FF"), "bluetooth")
  assert.equal(connOf("ps-controller-battery-a0:5a:5d:11:22:33"), "bluetooth")
  assert.equal(connOf("hidpp_battery_0"), "rf")
  assert.equal(connOf("usb-0000:00:14.0-3"), "usb")
})

test("chargeOf maps UPower states", () => {
  assert.equal(chargeOf("charging"), "charging")
  assert.equal(chargeOf("pending-charge"), "charging")
  assert.equal(chargeOf("fully-charged"), "full")
  assert.equal(chargeOf("discharging"), "discharging")
})
