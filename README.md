# Pawmi

Named after Pawmi, the electric-mouse Pokémon.

The battery of your wireless mouse, keyboards, headsets and speakers in one GNOME top-bar icon.

[![CI](https://github.com/SidneyRoberto9/pawmi/actions/workflows/ci.yml/badge.svg)](https://github.com/SidneyRoberto9/pawmi/actions/workflows/ci.yml)
[![License: GPL-2.0-or-later](https://img.shields.io/badge/license-GPL--2.0--or--later-blue.svg)](LICENSE)

![The pawmi popover open under the GNOME top bar, listing a Rapoo mouse at 15% and a Bluetooth headset at 41%](docs/screenshots/popover.png)

- **One icon in the top bar,** coloured by the lowest battery: normal, low (20% or less), critical (10% or less), or charging. It hides itself when no wireless device is connected.
- **A popover with one row per device.** Each row has the real device type icon (mouse, keyboard, headset, headphones, speaker, game controller, phone and more), the connection (Bluetooth, 2.4 GHz receiver or USB), the percentage, whether it is charging or on the cable, and "last seen" for keyboards that went to sleep.
- **Rapoo and AULA 2.4 GHz receivers are read directly over hidraw.** The Rapoo mouse is only listened to. The AULA keyboard battery is asked for with one 20-byte report.
- **Everything else comes from UPower:** Bluetooth headsets, speakers, mice and game controllers, and Logitech receivers.
- **Light on the Shell.** All I/O is asynchronous and there is no polling, except the AULA question (every 5 minutes, every 30 seconds while the keyboard does not answer). The measured cost is in [docs/2026-12-01-resource-audit.md](docs/2026-12-01-resource-audit.md) (in Portuguese).

The interface is in Brazilian Portuguese.

## Requirements

- GNOME Shell 46
- GJS and the GUdev and UPowerGlib typelibs (`gir1.2-gudev-1.0` and `gir1.2-upowerglib-1.0` on Debian and Ubuntu)
- Node.js 20 or newer and npm, only to build
- For the Rapoo and AULA 2.4 GHz receivers: the udev rules in `data/`, installed once with sudo (see below)

## Install

```bash
git clone https://github.com/SidneyRoberto9/pawmi
cd pawmi
./install.sh
```

The script installs for your user (no root), builds the project and enables the extension. On Wayland, log out and back in once so GNOME Shell loads it for the first time. If you already had the older `pawmi@sid.local` build, the script removes it.

### udev rules for the Rapoo and AULA receivers

The 2.4 GHz receivers show up as hidraw devices that normal users cannot read. Two udev rules give your logged-in session access to them. Without them, the Rapoo and AULA readings do not appear; devices that UPower knows work without. `install.sh` prints the command, and `./install.sh --udev` runs it for you through sudo:

```bash
sudo install -m644 data/70-rapoo-hidraw.rules data/70-aula-hidraw.rules /etc/udev/rules.d/ \
  && sudo udevadm control --reload \
  && sudo udevadm trigger --subsystem-match=hidraw
```

Read the comments in the rule files first: the AULA rule leaves the boot-keyboard interface root-only, and notes the one risk that remains.

## Uninstall

```bash
./uninstall.sh
```

It disables and removes the extension. The udev rules live in `/etc/udev/rules.d`, so the script only prints the `sudo rm` command for them.

## Development

```bash
npm ci          # install dependencies
npm test        # build, then run the unit tests
npm run check   # Biome lint and format check
```

`deploy.sh` and `check-reload.sh` are the author's own scripts: they copy the build to a second machine called `sid` over ssh and reload the extension there. They will not work on your setup. See [CONTRIBUTING.md](CONTRIBUTING.md) for how to test the extension on your own machine.

## Design

[DESIGN.md](DESIGN.md) holds the product and visual decisions (in Portuguese). The original technical design is in [docs/2026-11-23-sid-battery-design.md](docs/2026-11-23-sid-battery-design.md).

## Contributing

Bug reports and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[GPL-2.0-or-later](LICENSE)
