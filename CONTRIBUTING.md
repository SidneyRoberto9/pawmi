# Contributing to sid-battery

Thanks for helping. Bug reports, feature ideas and pull requests are all welcome. By taking part you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md). Security problems go through [SECURITY.md](SECURITY.md), not public issues.

## How it is built

sid-battery is a single GNOME Shell extension. It has no daemon and no helper process; everything runs inside GNOME Shell, so all I/O has to be asynchronous.

- `src/core/`: pure TypeScript with no `gi://` imports. The Rapoo and AULA frame parsers, the UPower mapping and the view model live here and are unit-tested with `node --test`.
- `src/extension/`: the part that runs in the Shell. `extension.js` is a small fixed loader that imports the newest `build-<epoch>/` folder; `main.ts` enables and disables, `devices.ts` reads the sources (UPower over D-Bus, hidraw over GUdev), `indicator.ts` and `popover.ts` draw the UI.
- `data/`: the udev rules.
- `tests/fixtures/`: real HID report descriptors captured from the receivers.

The target is GNOME Shell 46 and GJS 1.80. [DESIGN.md](DESIGN.md) holds the visual decisions and [docs/2026-11-23-sid-battery-design.md](docs/2026-11-23-sid-battery-design.md) the technical design. Both are in Portuguese; the code, comments and commit messages are in English or Portuguese, but new ones should be in English.

## Development setup

You need Node.js 20 or newer (CI uses 24) and npm. This project uses npm only, so please do not add a `pnpm-lock.yaml`, `yarn.lock` or `bun.lockb`.

```bash
npm ci          # install dependencies
npm run build   # compile TypeScript to dist/
npm test        # build, then run the unit tests in tests/core
npm run check   # Biome lint and format check, must be clean
npm run format  # fix formatting
```

### Testing the extension

GNOME Shell loads extensions from `~/.local/share/gnome-shell/extensions/sid-battery@sidneyroberto9.github.io/`. `./install.sh` puts a build there. On Wayland a real session only loads a new or changed `extension.js` or `metadata.json` after you log out and back in; a change to anything under `build-<epoch>/` loads on a disable and enable of the extension (`gnome-extensions disable` / `enable`, with a pause of one second between them).

To list the devices the extension sees, without the Shell, copy `dist/src/core` and `dist/src/extension` side by side and run `gjs -m extension/probe.js 10`. It ends with `fd before N after N` (the two numbers must match, which means no file descriptor leaks).

To try it without disturbing your session, use a headless Shell with its own D-Bus session and XDG directories. `check-reload.sh` is an example of how to start one: `dbus-run-session`, then `gnome-shell --headless --wayland --no-x11 --virtual-monitor 1280x800`, with a tiny test extension called `unsafe@test` enabled so that `org.gnome.Shell.Eval` works. The script is the author's own and drives a second machine called `sid` over ssh, so adapt it before running it.

### Adding a device

Prefer UPower: if `upower -d` lists the device with a percentage, it already works. A new 2.4 GHz receiver needs a parser in `src/core/frames.ts` with a test built from real captured reports, and a udev rule in `data/` that gives the logged-in user access to the hidraw node and nothing more.

## Code guidelines

- TypeScript with `strict` and `noUncheckedIndexedAccess`. Avoid `any`.
- Never block GNOME Shell. No synchronous D-Bus, no synchronous file reads of devices, no polling that a signal or an event can replace. Cancel and close everything in `disable()`.
- Never build a shell string. Run subprocesses with an argv array.
- hidraw writes stay limited to the AULA battery question. The Rapoo receiver is opened read-only and is never written to. A new write needs a clear reason and a mention in the pull request.
- New decision logic goes in `src/core/` with a test. Keep `gi://` imports out of it.
- Prefer the simplest thing that works. Do not add a dependency for something a few lines can do.
- The interface is in Brazilian Portuguese and follows DESIGN.md.
- The project is licensed GPL-2.0-or-later. By contributing you agree that your work is released under the same license (see [LICENSE](LICENSE)).

## Commits and pull requests

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/): `type(scope): summary`, in the imperative mood, for example:

```
feat(core): parse the AULA F75 battery reply
fix(devices): close the hidraw stream when the receiver is unplugged
docs: explain the headless Shell setup
```

Common types are `feat`, `fix`, `docs`, `refactor`, `test`, `build`, `ci` and `chore`. Common scopes are `core`, `devices`, `popover`, `indicator`, `install` and `ci`.

Before you open a pull request:

1. Open an issue first for anything big, so we can agree on the approach.
2. Keep it focused: one change per pull request.
3. Make sure `npm run check` and `npm test` pass. CI runs both, plus `bash -n` and `shellcheck` on `install.sh` and `uninstall.sh`; changes to those scripts must pass both.
4. Say how you tested it, including your GNOME Shell version and the device and connection involved (Bluetooth, 2.4 GHz receiver, USB), with its USB id for receivers.
5. Add screenshots for any UI change.
6. Do not commit `dist/`, `release/` or `node_modules/`.
