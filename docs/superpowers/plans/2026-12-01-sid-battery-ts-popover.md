# sid-battery: TypeScript + popover Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reorganise sid-battery like sid-mixer (TypeScript, Biome, `src/core` pure + `src/extension` GJS, node tests) and replace the row of panel items with one panel icon and the popover drawn in Doop.

**Architecture:** Pure logic (HID frame parsers, UPower mapping, row/panel view model) lives in `src/core` and is tested with `node --test`. GJS code (device sources, panel button, popover) lives in `src/extension` and uses only `src/core` for decisions. `tsc -b` compiles both to `dist/`; scripts copy `metadata.json`, the compiled core files the extension imports, and the stylesheet generated from `src/tokens.json` into `dist/src/extension`, which `deploy.sh` ships to the `sid` machine.

**Tech Stack:** TypeScript 5.9.3, Biome 2.4.15, `@girs/*` types for GNOME Shell 46 (same pins as `../sid-mixer/package.json`), node ≥ 20 `node:test`, npm only.

**Spec:** `DESIGN.md` (decisions log) and Doop canvas `Mj1Tmb-fT6` (frames 1.1–1.5, components BatteryRow, BatteryPanelIcon, DeviceIcon, Connection, Popover). The old design `docs/2026-11-23-sid-battery-design.md` still holds for the data sources (Rapoo, AULA, UPower, async I/O).

## Global Constraints

- npm only. No pnpm, yarn or bun. Pin the same versions as `../sid-mixer/package.json` for `typescript`, `@biomejs/biome`, `@types/node`, `@girs/gjs`, `@girs/gio-2.0`, `@girs/glib-2.0`, `@girs/gnome-shell` and its `overrides` block (add `@girs/upowerglib-1.0`, `@girs/gudev-1.0` if needed, same beta line).
- `biome.json` copied from sid-mixer (2 spaces, double quotes, no semicolons, line width 120). `npm run check` must pass with zero errors.
- UUID stays `sid-battery@sid.local`, GNOME Shell 46, deploy only to the `sid` machine. Never run the extension on sid-pc.
- Keep the `build-<epoch>` loader (`extension.ts` imports the newest `build-*/main.js`) so `deploy.sh` reloads without logout.
- All I/O stays async, nothing blocks gnome-shell. No new polling. Rapoo is read-only: never write to its receiver.
- Colours only from `src/tokens.json` (copy of sid-mixer's). Font JetBrains Mono. pt-BR copy exactly as written below.
- No git commits by subagents (the folder is not a git repo yet; see Task 0).

## Review Focus

1. A Rapoo frame every ~3 s must not re-render the popover or panel: `seenAt` changes are not a device change. Test in Task 3 (`devicesEqual` ignores `seenAt`).
2. A sleeping AULA at 8% still turns the panel icon red: panel state counts stale devices by their last %. Test in Task 3.
3. A UPower device with an empty `Model` shows the kind label ("Caixinha de som"), never an empty name. Test in Task 3.
4. DualSense on Bluetooth (`ps-controller-battery-<mac>`) is Bluetooth; Logitech `hidpp_battery_N` is 2.4 GHz. Test in Task 3.
5. Closing the popover stops the 30 s "visto há" timer; disable() leaves no source and no fd (probe). Checked in Task 5.

---

### Task 0: git baseline (orchestrator, before dispatch)

- [ ] Ask the user to approve `git init` + one baseline commit of the current files through the `auto-commit` skill, so every subagent diff can be reviewed. Without it, reviewers compare against a copy in the scratchpad.

### Task 1: Scaffold like sid-mixer

**Files:**
- Create: `package.json`, `biome.json`, `tsconfig.json`, `tsconfig.core.json`, `tsconfig.gjs.json`, `.gitignore` (`node_modules`, `dist`), `src/tokens.json`, `scripts/gen-css.ts`, `scripts/copy-static.ts`, `src/extension/metadata.json`
- Move: `fixtures/*.hex` → `tests/fixtures/`, `70-*.rules` → `data/`
- Delete at the end of Task 5: `check.js`, `frames.js`, `devices.js`, `main.js`, `extension.js`, `probe.js`, `stylesheet.css` (root)

**Interfaces:**
- Produces: `npm run build` = `tsc -b && node dist/scripts/gen-css.js && node dist/scripts/copy-static.js`; `npm test` = `npm run build && node --test dist/tests/core/*.test.js`; `npm run check` = `biome check .`.
- `tsconfig.core.json` includes `src/core`, `tests/core`, `scripts`, types `node`. `tsconfig.gjs.json` includes `src/extension`, types `@girs/gjs`, `@girs/gjs/dom`, `@girs/gjs/ambient`, `@girs/glib-2.0/ambient`, `@girs/gobject-2.0/ambient`, `@girs/gio-2.0/ambient`, `@girs/gnome-shell/ambient`, `@girs/gnome-shell/extensions/global`, plus the UPowerGlib and GUdev ambients, references core.
- `gen-css.ts`: copy of sid-mixer's `fillPlaceholders` only (no GTK defines): `src/extension/stylesheet.base.css` → `dist/src/extension/stylesheet.css`.
- `copy-static.ts`: copies `metadata.json` and every `dist/src/core/*.js` into `dist/src/extension/core/` (the extension dir is isolated); extension code imports `./core/<name>.js`. ponytail: whole core copied, it is three small files.
- `src/tokens.json`: copy of `../sid-mixer/src/tokens.json`.

- [ ] Step 1: Write the files above; `npm install`.
- [ ] Step 2: Run `npm run build && npm run check` with an empty `src/core/index.ts` placeholder removed once Task 2 lands. Expected: exit 0.

### Task 2: Frame parsers in core (parallel with 3 and 4)

**Files:**
- Create: `src/core/frames.ts`, `tests/core/frames.test.ts`

**Interfaces:**
- Produces (`src/core/frames.ts`):
  - `type Reading = { pct: number | null; charge: Charge }` (`Charge` from `src/core/types.ts`, Task 3)
  - `rapooFrame(b: Uint8Array): Reading | null`
  - `AULA_REQUEST: Uint8Array`
  - `aulaReply(b: Uint8Array): Reading | null`
  - `receiverKind(vendor: string, descriptor: Uint8Array): "rapoo" | "aula" | null`
- Behaviour change vs `frames.js`: AULA on cable returns `{ pct: null, charge: "cable" }`; Rapoo `7F` while charging returns `{ pct: null, charge: "charging" }`; otherwise `charge` is `"charging"` or `"discharging"`.

- [ ] Step 1: Port every assertion of `check.js` to `tests/core/frames.test.ts` (fixtures read from `tests/fixtures/` relative to the compiled test with `fileURLToPath(new URL("../../../tests/fixtures/", import.meta.url))`), updating the two expectations above.
- [ ] Step 2: `npm test` → FAIL (module missing).
- [ ] Step 3: Port `frames.js` to `src/core/frames.ts`, keeping its comments in pt-BR.
- [ ] Step 4: `npm test` → PASS.

### Task 3: Types, UPower mapping and view model in core (parallel with 2 and 4)

**Files:**
- Create: `src/core/types.ts`, `src/core/upower.ts`, `src/core/view.ts`, `tests/core/upower.test.ts`, `tests/core/view.test.ts`

**Interfaces:**
- Produces (`src/core/types.ts`):
  - `type Kind = "mouse" | "keyboard" | "headset" | "headphones" | "speaker" | "gamepad" | "phone" | "tablet" | "pen" | "touchpad" | "other"`
  - `type Conn = "rf" | "bluetooth" | "usb"`
  - `type Charge = "discharging" | "charging" | "full" | "cable"`
  - `type Device = { id: string; kind: Kind; name: string; pct: number | null; charge: Charge; conn: Conn; seenAt: number | null }` (`seenAt` = monotonic ms of the last good hidraw reading; `null` for UPower devices)
  - `type RowState = "normal" | "low" | "critical" | "charging" | "full" | "cable" | "unknown" | "stale"`
  - `type PanelState = "normal" | "low" | "critical" | "charging"`
  - `type Row = { id: string; kind: Kind; name: string; conn: Conn; connLabel: string; state: RowState; value: string; fill: number; seen: string }`
- Produces (`src/core/upower.ts`):
  - `kindOf(upowerKind: string): Kind` — input is `UPowerGlib.Device.kind_to_string(type)`: `mouse`, `keyboard`, `headset`, `headphones`, `speakers`→`speaker`, `gaming-input`→`gamepad`, `phone`, `tablet`, `pen`, `touchpad`, anything else → `other`.
  - `connOf(nativePath: string): Conn` — contains `bluez` or a MAC (`/([0-9a-f]{2}[:_]){5}[0-9a-f]{2}/i`) → `bluetooth`; starts with `hidpp_battery` → `rf`; else `usb`. ponytail: a DualSense on the USB cable still reports its MAC and shows Bluetooth.
  - `chargeOf(state: "charging" | "pending-charge" | "fully-charged" | string): Charge` — input is `UPowerGlib.Device.state_to_string(state)`.
- Produces (`src/core/view.ts`):
  - `STALE_MS = 330_000` (AULA asks every 300 s + 30 s retry)
  - `KIND_ORDER: Kind[]` = mouse, keyboard, headset, headphones, speaker, gamepad, phone, tablet, pen, touchpad, other
  - `KIND_LABEL: Record<Kind, string>` = Mouse, Teclado, Headset, Fone, Caixinha de som, Controle, Celular, Tablet, Caneta, Touchpad, Periférico
  - `CONN_LABEL: Record<Conn, string>` = `Receptor 2.4 GHz`, `Bluetooth`, `USB`
  - `devicesEqual(a: Device, b: Device): boolean` — every field but `seenAt`
  - `sortDevices(list: Device[]): Device[]` — by `KIND_ORDER`, then name, then id
  - `rowOf(d: Device, nowMs: number): Row` — precedence: stale (`seenAt !== null && now - seenAt > STALE_MS`) › cable › unknown (`pct === null`) › full (`charge === "full"` or charging at 100) › charging › critical (`pct <= 10`) › low (`pct <= 20`) › normal. `value`: `"62%"`, `"no cabo"`, `"carregando"`. `fill`: `Math.round(pct / 10) * 10`, 0 when null. `seen`: `""` unless stale. `name`: `d.name.trim() || KIND_LABEL[d.kind]`.
  - `seenText(ms: number): string` — `visto há N min` (< 60 min, at least 1), `visto há N h` (< 24 h), `visto há N d`.
  - `panelState(list: Device[]): PanelState` — ignores staleness: any non-charging `pct <= 10` → critical; else any `<= 20` → low; else any charging/unknown → charging; else normal.
  - `summary(rows: Row[]): string` — `"5 periféricos · 1 carregando · 2 baixos"`; singular `1 periférico`, `1 baixo`; carregando = charging + unknown; baixos = low + critical; zero parts omitted.

- [ ] Step 1: Write the tests: one `test()` per function. Must include: `kindOf("speakers") === "speaker"`, `kindOf("headset") === "headset"`, `kindOf("gaming-input") === "gamepad"`, `kindOf("monitor") === "other"`; `connOf("/org/bluez/hci0/dev_AA_BB_CC_DD_EE_FF") === "bluetooth"`, `connOf("ps-controller-battery-a0:5a:5d:11:22:33") === "bluetooth"`, `connOf("hidpp_battery_0") === "rf"`, `connOf("usb-0000:00:14.0-3") === "usb"`; row states for each of the 8 states with the values of Doop frame 1.4; staleness boundary at `STALE_MS` and `STALE_MS + 1`; empty name → `"Caixinha de som"`; `devicesEqual` true when only `seenAt` differs; `panelState` critical for a stale AULA at 8%; `summary` for frame 1.1 (`5 periféricos · 1 carregando · 2 baixos`) and for one device (`1 periférico`).
- [ ] Step 2: `npm test` → FAIL.
- [ ] Step 3: Implement the three files.
- [ ] Step 4: `npm test` → PASS.

### Task 4: Panel icon, popover and stylesheet (parallel with 2 and 3; codes against Task 3's interfaces)

**Files:**
- Create: `src/extension/icons.ts`, `src/extension/popover.ts`, `src/extension/indicator.ts`, `src/extension/stylesheet.base.css`, `tests/core/icons.test.ts`

**Interfaces:**
- Consumes: `Device`, `Row`, `PanelState`, `rowOf`, `panelState`, `sortDevices`, `summary` (Task 3).
- Produces:
  - `icons.ts`: same approach as `../sid-mixer/src/extension/icons.ts` (Lucide shapes as `Gio.BytesIcon` with the stroke colour baked in, cached). Shapes: the 11 kinds, `bluetooth`, `rf` (radio-receiver), `usb`, `zap`, `plug`, and panel glyphs `battery-medium`, `battery-low`, `battery-warning`, `battery-charging` — paths exactly as in the Doop components DeviceIcon, Connection, BatteryRow, BatteryPanelIcon. `TONES`: ink, dim, faint, ok, warn, danger, accent. Exports `gicon(name, tone)`, `makeIcon(name, tone, size = 16)`, `clearIconCache()`.
  - `tests/core/icons.test.ts`: reads `src/extension/icons.ts` as text and checks every `TONES` hex equals `src/tokens.json` (as sid-mixer's extension test does).
  - `popover.ts`: `class Popover { readonly actor: St.BoxLayout; setDevices(list: Device[]): void; setOpen(open: boolean): void; destroy(): void }`. Layout = Doop frame 1.1: header `sid-battery`, divider, section label `periféricos`, `St.ScrollView` (vertical AUTOMATIC, overlay scrollbars, max height 516 px), one row per device (icon tile 36 px `surface-2` with 20 px icon; name ellipsized; connection icon 12 px + label in `ink-dim`; `· visto há N h` when stale; value right in the state colour, weight 600, zap/plug glyph per state; 4 px track `surface-2` with fill width `fill% × track width`), footer with `summary()`. Rebuild rows only while open or on open; while open, a 30 s `GLib.timeout_add_seconds` refreshes rows (for `visto há`), removed on close and in `destroy()`.
  - `indicator.ts`: `class Indicator { readonly button: PanelMenu.Button; setDevices(list: Device[]): void; destroy(): void }`. One `St.Icon` whose glyph and tone follow `panelState` (normal battery-medium ink, low battery-low warn, critical battery-warning danger, charging battery-charging accent). `button.visible = list.length > 0`. Accessible name `Bateria dos periféricos`, plus the worst device (`DualSense Wireless Controller 8%`) when not normal. Popover open state from `open-state-changed`, as in sid-mixer's `indicator.ts`.
  - `stylesheet.base.css`: `{{token}}` placeholders only, classes prefixed `sid-battery-`; panel button and menu box styled like `../sid-mixer/src/extension/stylesheet.base.css` (same states, radius, shadow, width 398 px).

- [ ] Step 1: Write `tests/core/icons.test.ts`; `npm test` → FAIL.
- [ ] Step 2: Implement the four files.
- [ ] Step 3: `npm test` → PASS; `npx tsc -b` → exit 0; `npm run check` → no errors.

### Task 5: Device sources, entry points, deploy and probe (after 2 and 3)

**Files:**
- Create: `src/extension/devices.ts` (port of `devices.js`), `src/extension/main.ts` (port of `main.js`), `src/extension/extension.ts` (port of the loader `extension.js`), `src/extension/probe.ts` (port of `probe.js`)
- Modify: `deploy.sh`, `check-reload.sh` (run `npm run build`, copy from `dist/src/extension/`: loader + `metadata.json` + `stylesheet.css` to the extension root; `main.js devices.js popover.js indicator.js icons.js core/` to `build-<epoch>/`), `README`-less: update `docs/2026-11-23-sid-battery-design.md` "Arquivos" and "Verificação" sections only.

**Interfaces:**
- Consumes: `rapooFrame`, `aulaReply`, `AULA_REQUEST`, `receiverKind` (Task 2); `kindOf`, `connOf`, `chargeOf`, `devicesEqual`, `Device` (Task 3); `Indicator` (Task 4).
- Produces: `class Devices { constructor(onChange: () => void); start(): void; destroy(): void; list(): Device[] }` with `list()` already sorted by `sortDevices`.
- Behaviour changes vs `devices.js`: UPower kind via `UPowerGlib.Device.kind_to_string(prop("Type"))` → `kindOf`; `conn` from `connOf(prop("NativePath"))`; `charge` from `chargeOf(UPowerGlib.Device.state_to_string(prop("State")))`; hidraw devices `conn: "rf"`, `seenAt: GLib.get_monotonic_time() / 1000` on each good reading; `_set` fires `onChange` only when `!devicesEqual(old, dev)` but always stores the new `seenAt`. Keep the GUdev events, async D-Bus, pollable streams, retry/ask timings and every pt-BR comment of `devices.js`.
- `main.ts`: `Devices` → `indicator.setDevices(devices.list())` on change; `enable()` adds the button with `Main.panel.addToStatusArea(uuid, button)`; `disable()` destroys devices, indicator, clears the icon cache.

- [ ] Step 1: Port the four files; delete the root `.js` files and `stylesheet.css` listed in Task 1.
- [ ] Step 2: `npm test && npm run check` → pass.
- [ ] Step 3: On `sid` (never sid-pc): copy `dist/src/extension/` there and run `gjs -m probe.js 10` from the copied build dir. Expected: JSON lines with real devices, kinds and conns correct, last line `fd before N after N`, exit 0.
- [ ] Step 4: `./check-reload.sh` → `OK`.
- [ ] Step 5: `./deploy.sh` → `Recarregada.`; screenshot the open popover on `sid` (Wayland env from the global CLAUDE.md) and compare with Doop frame 1.1.

### Task 6: Resource audit and optimisation report (after 5)

- [ ] Step 1: On `sid`, measure gnome-shell with the extension enabled vs disabled, 5 min each, popover closed, then 2 min open: RSS (`/proc/<pid>/status`), CPU (`pidstat -p <pid> 10`), wakeups (`sudo powertop --time=60 --csv` if available, else `perf stat -e sched:sched_wakeup` skipped), open fds of gnome-shell before/after 10 disable/enable cycles.
- [ ] Step 2: Count timers and signal handlers alive with the popover closed (expected: AULA 30 s tick per AULA receiver, no 30 s popover timer).
- [ ] Step 3: Read `src/` for wasted work (re-renders, icon re-creation, JSON compares, allocations per Rapoo frame) and list optimisations with measured or estimated gain; apply only the ones that are clear wins and re-measure.
- [ ] Step 4: Write the numbers and findings to `docs/2026-12-01-resource-audit.md`.
