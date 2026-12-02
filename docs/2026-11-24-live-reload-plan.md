# sid-battery live reload Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `./deploy.sh` puts new JS live in the sid's GNOME panel without a logout.

**Architecture:** `extension.js` becomes a fixed shell that, on every `enable`, imports `build-<n>/main.js` from the newest `build-*` folder. Each deploy writes a folder with a new path, so gjs (which caches modules by path) loads fresh code; `deploy.sh` then runs `gnome-extensions disable` + `enable`.

**Tech Stack:** GJS 1.80 ES modules, GNOME Shell 46, POSIX sh + ssh/scp.

**Spec:** `docs/2026-11-24-live-reload-design.md`

## Global Constraints

- GNOME Shell 46 only (`metadata.json` stays `"shell-version": ["46"]`); `metadata.json` does not change.
- `devices.js` and `frames.js` do not change; `check.js` keeps importing `./frames.js`.
- `stylesheet.css` stays at the extension root (the shell only loads it from there).
- Installed layout: root = `metadata.json`, `extension.js`, `stylesheet.css`; `build-<epoch>/` = `main.js`, `devices.js`, `frames.js`.
- Not a git repo: no commit steps.
- Session bus on the sid for ssh commands: `DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/1000/bus`.
- Anything needing a screen or a shell runs on the sid via ssh, never on sid-pc.

## Review Focus

1. Extension disabled by the user → `deploy.sh` copies files and leaves it disabled (Task 2, Step 3).
2. No graphical session (logged out / login screen) → `deploy.sh` still copies and exits 0 with the "não recarregou" line (Task 2, Step 3).
3. Stale files from the old flat layout (`devices.js`, `frames.js` at the root) → removed by the first deploy (Task 2, Step 2).
4. No `build-*` folder installed → `enable()` throws `sid-battery: nenhuma pasta build-* instalada`, which the shell logs as the extension's error instead of failing silently (Task 1, Step 3).
5. Old `build-*` folders deleted while their module is loaded → harmless, the module is already in memory (covered by Task 1's check, which reloads after build-1 is gone).

---

### Task 1: Loader shell + `main.js`

**Files:**
- Create: `main.js` (today's `extension.js` body)
- Modify: `extension.js` (whole file becomes the loader)
- Create: `check-reload.sh` (runs on sid-pc, drives the headless shell on the sid)

**Interfaces:**
- Produces: `main.js` → `export default class SidBattery { constructor(ext: Extension); enable(): void; disable(): void }`, using `ext.metadata.name` and `ext.uuid` where the old code used `this.metadata.name` / `this.uuid`.
- Produces: `extension.js` → `export default class Loader extends Extension { async enable(); disable() }`; keeps the live instance in `this._impl`.

- [ ] **Step 1: Write `check-reload.sh`**

Runs from sid-pc. Copies into the headless data dir (`~/.cache/sid-battery-headless/data/gnome-shell/extensions/sid-battery@sid.local`, wiped first) the root files and `build-1/`; stages an identical `build-2/` outside the extension dir. Starts the headless shell like `~/.cache/sid-battery-headless/run.sh` does (same env, `unsafe@test` enabled, `WAIT` 15 s), then via `org.gnome.Shell.Eval`:
1. stores `Main.extensionManager.lookup(uuid).stateObj._impl.constructor` in `globalThis.__c`; asserts the extension state is `1` (ACTIVE);
2. moves `build-2/` into the extension dir, deletes `build-1/`, runs `disableExtension` + `enableExtension`, waits 4 s;
3. asserts state is `1`, `stateObj._impl.constructor !== globalThis.__c`, and `Main.panel.statusArea[uuid]` exists.

Prints `OK` or the failing assertion. Exits non-zero on failure or if the log has `JS ERROR`.

- [ ] **Step 2: Run it against today's code to see it fail**

Run: `./check-reload.sh`
Expected: FAIL. The flat layout has no `main.js`, so either the copy fails or `stateObj._impl` is undefined.

- [ ] **Step 3: Implement `main.js` and the loader `extension.js`**

`main.js`: move the class out of `extension.js` unchanged, except it no longer extends `Extension`, and it takes and stores `ext`. Loader `enable()`: enumerate `this.dir` children, keep names starting with `build-`, sort, take the last. If there is none, throw `new Error('sid-battery: nenhuma pasta build-* instalada')`. Then `await import(this.dir.get_child(name).get_child('main.js').get_uri())`, construct with `this`, call `enable()`. `disable()`: `this._impl?.disable(); this._impl = null`. No race guard: the shell awaits `enable()`.

- [ ] **Step 4: Run the check**

Run: `./check-reload.sh && gjs -m check.js`
Expected: `OK` from the reload check, and `check.js` passes unchanged.

### Task 2: `deploy.sh` new layout + live reload

**Files:**
- Modify: `deploy.sh`

**Interfaces:**
- Consumes: the installed layout from Global Constraints; the loader picks the lexicographically last `build-*`, so build names are `build-$(date +%s)`.

- [ ] **Step 1: Rewrite `deploy.sh`**

Order: `scp` `main.js devices.js frames.js` into the new `$dest/build-<epoch>/` → on the sid, delete every entry of `$dest` except that build (`find -mindepth 1 -maxdepth 1 ! -name <build> -exec rm -rf {} +`) → `scp` `metadata.json extension.js stylesheet.css` to `$dest/`. Then, with the session bus env, `gnome-extensions list --enabled | grep -qx sid-battery@sid.local` → `disable` + `enable` and print `Recarregada.`. Otherwise print `Não recarregou: extensão desativada ou sem sessão gráfica.` and still exit 0. Final note: the first switch to the loader, and any change to `extension.js` or `metadata.json`, still needs a logout.

- [ ] **Step 2: Deploy to the real sid and check the layout**

Run: `./deploy.sh && ./deploy.sh && ssh sid 'ls -A ~/.local/share/gnome-shell/extensions/sid-battery@sid.local'`
Expected: `Recarregada.` both times; the listing shows exactly `build-<epoch>`, `extension.js`, `metadata.json`, `stylesheet.css`, so the root `devices.js`/`frames.js` are gone and only one build is left.

- [ ] **Step 3: Disabled and no-session paths**

Run: `ssh sid 'DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/1000/bus gnome-extensions disable sid-battery@sid.local' && ./deploy.sh; echo exit=$?; ssh sid 'DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/1000/bus gnome-extensions list --enabled | grep -c sid-battery; DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/1000/bus gnome-extensions enable sid-battery@sid.local'`
Expected: `Não recarregou…`, `exit=0`, count `0` (deploy did not turn it on); the last command turns it back on.
The no-session path goes through the same `||` branch (the `list` fails), so it is covered by the same line and not run separately.
