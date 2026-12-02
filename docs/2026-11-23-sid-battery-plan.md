# sid-battery Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A standalone GNOME 46 extension on the `sid` machine showing an icon + battery % in the top bar for every wireless device (Rapoo mouse, AULA keyboards on Compx receivers, anything UPower knows).

**Architecture:** Pure GJS inside gnome-shell, no helper process. `frames.js` holds pure byte parsers; `devices.js` owns the sources (UPowerGlib signals, GUdev hidraw hotplug, pollable hidraw streams) and exposes a sorted device list; `extension.js` only renders that list.

**Tech Stack:** GJS 1.80 ES modules, GNOME Shell 46, `gi://UPowerGlib`, `gi://GUdev`, `gi://Gio`, `gi://GioUnix`, `gi://GLib`, `gi://St`.

**Spec:** `/home/sid/www/personal/sid-battery/docs/2026-11-23-sid-battery-design.md`

## Global Constraints

- Project dir: `/home/sid/www/personal/sid-battery/` (written on sid-pc, deployed to sid with `deploy.sh`). Not a git repo: no commits.
- Target: sid, GNOME Shell 46, Wayland, Zorin OS 18. UUID `sid-battery@sid.local`.
- No helper process, no polling except the AULA query every 300 s. All I/O async; hidraw reads go through a pollable stream (`can_poll()` true), so no worker thread is parked in `read()`.
- Never write to the Rapoo receiver. Only write to AULA the 20-byte battery request.
- Code style follows `/home/sid/www/personal/sid-monitor/gnome/extension.js`: 4-space indent, single quotes, arrow functions, comments only for the non-obvious, in pt-BR.
- Colors: yellow `#f6d32d` at ≤ 20 %, red `#f66151` at ≤ 10 %, none when charging or `pct === null`.
- On Wayland, new extension code loads only after logout/login. Agents never touch `~/.local/share/gnome-shell/extensions` on sid; test from `~/.cache/sid-battery-dev/` there.

## Review Focus

1. Receiver unplugged with a read pending → device disappears, stream closed, no error loop, shell not blocked. (Task 3 probe: manual unplug check listed.)
2. Lock screen calls `disable()`, unlock calls `enable()` → every stream, timeout, signal and cancellable released; no fd leak. (Task 3 probe: start/destroy twice, compare `/proc/self/fd` count.)
3. hidraw permission denied (rule not installed yet) → node skipped silently, picked up on the udev `change` event that `udevadm trigger` emits. (Task 3: handle `add` and `change` the same.)
4. AULA receiver sends other `0x13` frames, keyboard asleep, or cable in → only valid `0x4A` replies count; no reply keeps the last value; never answered → hidden. (Task 1 parser tests.)
5. Laptop battery, line power, UPower devices without a battery → never shown. (Task 3: filter on `power-supply` and kind.)

---

### Task 1: frame parsers (`frames.js` + `check.js`)

**Files:** Create `frames.js`, `check.js`. Fixtures (real descriptors, hex) already in `fixtures/`.

**Interfaces — Produces:**
- `rapooFrame(b: Uint8Array) -> {pct: number|null, charging: boolean} | null` — port of `rapoo_frame()` in `/home/sid/www/personal/sid-monitor/gnome/stats.py`: needs `len >= 7`, `b[0] == 0xBB`, `b[1] == 0xB0`, `b[5]` in (1, 2); `b[6] > 100` is rejected unless `b[5] == 2 && b[6] == 0x7F`; `pct = b[6] <= 100 ? b[6] : null`, `charging = b[5] == 2`.
- `AULA_REQUEST: Uint8Array` — 20 bytes: `0x13, 0x4A`, 17 × `0x00`, `0x5D`.
- `aulaReply(b: Uint8Array) -> {pct: number|null, charging: boolean} | null` — valid only if `b.length >= 20`, `b[0] == 0x13`, `(b[1] & 0x7F) == 0x4A`, `b[19] == (sum of b[0..18]) & 0xFF`. `b[6] == 0x10` → `{pct: null, charging: true}`. Else `b[5]` in 1–100 → `{pct: b[5], charging: false}`, otherwise `null`.
- `receiverKind(vendor: string, descriptor: Uint8Array) -> 'rapoo' | 'aula' | null` — `'rapoo'`: vendor `'24ae'` and descriptor contains bytes `85 BB`. `'aula'`: vendor `'3554'` and descriptor contains `06 02 FF` and `85 13`.

- [ ] **Step 1: Write failing `check.js`** (plain `throw` asserts, reads fixtures relative to `import.meta.url`, prints `ok` and exits 0):
  - `rapooFrame([BB B0 01 20 03 01 20])` → `{pct: 32, charging: false}`; `[BB B0 01 20 03 02 50]` → `{pct: 80, charging: true}`; `[BB B0 01 20 03 02 7F]` → `{pct: null, charging: true}`; `[BB B0 01 20 03 01 7F]` → `null`; `[BB B1 …]` → `null`; 6 bytes → `null`.
  - `AULA_REQUEST` hex == `134a` + `00`×17 + `5d`.
  - `aulaReply(hex 134A0100026101000000000000000000000000C2)` → `{pct: 97, charging: false}`; `134A0100026410000000000000000000000000D4` → `{pct: null, charging: true}`; `13CA0100026101000000000000000000000000C2` with checksum fixed for `CA` → `{pct: 97, charging: false}`; `…C2` with last byte `C3` → `null`; command `0x4B` with valid checksum → `null`; level `0x00` with state `01` and valid checksum → `null`; 19 bytes → `null`.
  - `receiverKind('24ae', rapoo-24ae-1230-bb.hex)` → `'rapoo'`; `('24ae', rapoo-24ae-1230-mouse.hex)` → `null`; `('3554', compx-3554-fa09-ff02.hex)` → `'aula'`; `('3554', compx-3554-fa09-kbd.hex)` → `null`; `('24ae', compx-3554-fa09-ff02.hex)` → `null`.
- [ ] **Step 2:** `cd /home/sid/www/personal/sid-battery && gjs -m check.js` → fails (module missing).
- [ ] **Step 3:** Implement `frames.js` per the interfaces above (no `gi://` imports).
- [ ] **Step 4:** `gjs -m check.js` → prints `ok`, exit 0.

### Task 2: remove the mouse from sid-monitor

**Files:** Modify `/home/sid/www/personal/sid-monitor/gnome/stats.py`, `extension.js`, `stylesheet.css`.

- [ ] **Step 1:** `stats.py`: delete `mouse = {...}`, the Rapoo comment block, `rapoo_frame`, `rapoo_hidraw`, `mouse_loop`, the `threading.Thread(target=mouse_loop, …)` line and the `'mouse': mouse['now'],` key. Keep `import glob`/`threading` (still used).
- [ ] **Step 2:** `extension.js`: delete the `this._mouse`/`this._mouseLabel` block in `enable()`, both names from the null-out line in `disable()`, and the mouse lines at the end of `_updatePanel()` (from `const m = …` to the last `setClass`). Keep `level` (used elsewhere).
- [ ] **Step 3:** `stylesheet.css`: delete `.sm-mouse`.
- [ ] **Step 4:** Verify: `python3 -c "import ast;ast.parse(open('stats.py').read())"`, ESM syntax check `cp extension.js /tmp/sm-check.mjs && node --check /tmp/sm-check.mjs`, and `grep -n -i "mouse\|rapoo" stats.py extension.js stylesheet.css` → no output. `python3 stats.py < /dev/null` must exit without traceback (stdin EOF ends `main()`).

### Task 3: device sources (`devices.js` + `probe.js`)

**Files:** Create `devices.js`, `probe.js`.

**Interfaces:**
- Consumes (Task 1): `rapooFrame`, `AULA_REQUEST`, `aulaReply`, `receiverKind` from `./frames.js`.
- Produces: `export class Devices { constructor(onChange: () => void); start(): void; destroy(): void; list(): Device[] }` where `Device = {id: string, kind: 'mouse'|'keyboard'|'headphones'|'gaming'|'other', name: string, pct: number|null, charging: boolean}`. `list()` sorted by kind order `mouse, keyboard, headphones, gaming, other`, then `id`. `onChange` fires after any visible change. `start()` after `destroy()` must work again. No `St`/shell imports.

Behavior (values from the spec):
- **UPower:** `UPowerGlib.Client` (async constructor), `device-added`/`device-removed`, `notify::percentage` and `notify::state` per device. Skip `power-supply == true` and kinds `LINE_POWER`, `BATTERY`, `UPS`. Kind map: `MOUSE`→mouse, `KEYBOARD`→keyboard, `HEADSET`/`HEADPHONES`/`SPEAKERS`→headphones, `GAMING_INPUT`→gaming, else other. `pct = Math.round(percentage)`, `charging = state == CHARGING`, `name = model`, `id = object path`.
- **hidraw:** `GUdev.Client({subsystems: ['hidraw']})`: scan `query_by_subsystem('hidraw')` at start; on `uevent` treat `add` and `change` as (re)check, `remove` as drop. Vendor = `idVendor` sysfs attr of the parent `usb`/`usb_device`; descriptor = `<sysfs_path>/device/report_descriptor`. `receiverKind()` decides. Open failure (EACCES before the udev rule) → skip silently.
- **Rapoo** (`kind: 'mouse'`, name `Rapoo`): read-only open; every input report goes through `rapooFrame`; non-null replaces the value.
- **AULA** (`kind: 'keyboard'`, name `AULA`): read-write open; write `AULA_REQUEST` at open and every 300 s; if no valid `aulaReply` within 1000 ms, write once more. Not shown until the first valid reply; later misses keep the last value.
- Read error or `remove` → close streams, drop device, `onChange`. `destroy()` disconnects every signal, removes every timeout, cancels the shared `Gio.Cancellable`, closes every stream.
- Pollable read: get the fd from the opened `Gio` stream (`get_fd()` of the local file stream) and wrap it in `GioUnix.InputStream`/`OutputStream` (`close_fd` on one side only), so `read_bytes_async` waits on the main loop. Confirm `can_poll()` is true in the probe.

- [ ] **Step 1: Write `probe.js`** (`gjs -m probe.js [seconds=10]`): creates `Devices`, prints `JSON.stringify(list())` on each `onChange`, after N s destroys, then runs start→destroy a second time and prints `fd before/after` (count of `/proc/self/fd`); exits 1 if the counts differ.
- [ ] **Step 2:** On sid: `rsync -a /home/sid/www/personal/sid-battery/{frames.js,devices.js,probe.js} sid:.cache/sid-battery-dev/ && ssh sid 'cd ~/.cache/sid-battery-dev && gjs -m probe.js 12'` → fails (no `devices.js`).
- [ ] **Step 3:** Implement `devices.js`.
- [ ] **Step 4:** Rerun Step 2. Expected: a `mouse` entry with a pct (Rapoo pushes every ~3 s), a `headphones` entry for the Soundcore Q45 if connected, a `keyboard` entry if the AULA rule is installed and the keyboard is awake, no laptop battery, matching fd counts, exit 0, no GJS warnings on stderr.

### Task 4: panel UI + packaging

**Files:** Create `extension.js`, `stylesheet.css`, `metadata.json`, `deploy.sh`.

**Interfaces — Consumes (Task 3):** `Devices` from `./devices.js` (signature above).

- [ ] **Step 1:** `metadata.json`: `uuid` `sid-battery@sid.local`, `name` `Sid Battery`, `description` `Bateria do mouse, teclados e fones sem fio do sid.`, `shell-version` `["46"]`.
- [ ] **Step 2:** `extension.js`: `enable()` creates `PanelMenu.Button(0.5, name, true)` (no menu) holding an `St.BoxLayout`, `Main.panel.addToStatusArea(this.uuid, button)`, then `new Devices(() => this._render()).start()`. `_render()` rebuilds the box from `list()`: per device an `St.BoxLayout` (`sb-item`, `accessible_name` = `${name} ${pct}%` or `${name} carregando`) with `St.Icon` (`system-status-icon`) and `St.Label` (`sb-label sb-t<level>`, `y_align` center). Icons: mouse `input-mouse-symbolic`, keyboard `input-keyboard-symbolic`, headphones `audio-headphones-symbolic`, gaming `input-gaming-symbolic`, other `battery-symbolic`. Text: `pct === null` → `⚡`, else `${pct}%` plus ` ⚡` when charging. Level: 0 when charging or `pct === null`, 2 at ≤ 10, 1 at ≤ 20, else 0. Button hidden when the list is empty. `disable()` destroys `Devices` then the button and nulls fields.
- [ ] **Step 3:** `stylesheet.css`: `.sb-item { padding-left: 10px; }`, `.sb-label { padding-left: 4px; font-size: 10pt; font-feature-settings: "tnum"; }`, `.sb-t1 { color: #f6d32d; }`, `.sb-t2 { color: #f66151; }`.
- [ ] **Step 4:** `deploy.sh`: same shape as `/home/sid/www/personal/sid-monitor/gnome/deploy.sh`, dest `.local/share/gnome-shell/extensions/sid-battery@sid.local`, copies `metadata.json extension.js devices.js frames.js stylesheet.css`, then prints the logout/login note and `gnome-extensions enable sid-battery@sid.local`.
- [ ] **Step 5:** `cp extension.js /tmp/sb-check.mjs && node --check /tmp/sb-check.mjs` passes; `grep -c "addToStatusArea\|destroy()" extension.js` shows both used.

### Task 5: deploy and verify on sid (coordinator)

- [ ] **Step 1:** Install the AULA rule on sid (user, sudo): `sudo install -m644 /tmp/70-aula-hidraw.rules /etc/udev/rules.d/ && sudo udevadm control --reload && sudo udevadm trigger -s hidraw`; `ls -l /dev/hidraw4` shows the `+` ACL.
- [ ] **Step 2:** Task 1 check, Task 3 probe on sid with the keyboard awake → keyboard entry present.
- [ ] **Step 3:** Run `/home/sid/www/personal/sid-monitor/gnome/deploy.sh` and `./deploy.sh`; user logs out/in; `gnome-extensions enable sid-battery@sid.local`; `journalctl --user -b -g 'sid-battery|JS ERROR' --since -5min` on sid has no errors; the top bar shows the items.

## Waves

- **Wave 1 (parallel):** Task 1 (coordinator), Task 2 (haiku, medium), Task 3 (opus, high), Task 4 (sonnet, medium). Task 3 runs its probe only after `gjs -m check.js` passes.
- **Wave 2:** independent review of Tasks 2–4 (opus, high) in parallel with Task 5.
