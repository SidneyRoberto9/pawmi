#!/usr/bin/env bash
# Installs pawmi for the current user. No root needed, except for the optional udev rules
# (see --udev). Safe to run again: it replaces what an earlier run installed. Undo with ./uninstall.sh.
#
#   ./install.sh          build and install the extension, print the udev commands
#   ./install.sh --udev   also install the udev rules into /etc/udev/rules.d (asks sudo for the password)
set -euo pipefail

UUID="pawmi@sidneyroberto9.github.io"
OLD_UUIDS=(sid-battery@sid.local sid-battery@sidneyroberto9.github.io)
RULES=(70-rapoo-hidraw.rules 70-aula-hidraw.rules)
RULES_DIR="/etc/udev/rules.d"

DATA_HOME="${XDG_DATA_HOME:-$HOME/.local/share}"
EXT_BASE="$DATA_HOME/gnome-shell/extensions"
EXT_DIR="$EXT_BASE/$UUID"

cd "$(dirname "${BASH_SOURCE[0]}")"

say() { printf '==> %s\n' "$*"; }
warn() { printf 'warning: %s\n' "$*" >&2; }
die() {
  printf 'error: %s\n' "$*" >&2
  exit 1
}

with_udev=0
for arg in "$@"; do
  case "$arg" in
    --udev) with_udev=1 ;;
    -h | --help)
      printf 'Usage: ./install.sh [--udev]\n  --udev  also install the udev rules for the Rapoo and AULA receivers (uses sudo)\n'
      exit 0
      ;;
    *)
      printf 'error: unknown option: %s\n' "$arg" >&2
      exit 2
      ;;
  esac
done

if ((EUID == 0)); then
  die "Run this script as your normal user, not as root: the extension is installed in your home. Use --udev to install the udev rules with sudo."
fi

# ---- dependencies -----------------------------------------------------------------------------

problems=()
problem() { problems+=("$1"); }

shell_major=""
if command -v gnome-shell >/dev/null 2>&1; then
  shell_major=$(gnome-shell --version 2>/dev/null | sed -n 's/^GNOME Shell \([0-9][0-9]*\).*/\1/p' || true)
  if [[ -z $shell_major ]]; then
    problem "Could not read the GNOME Shell version from 'gnome-shell --version'."
  elif ((shell_major < 46)); then
    problem "GNOME Shell $shell_major found, but 46 or newer is required."
  fi
else
  problem "'gnome-shell' not found. Install GNOME Shell 46 or newer."
fi

if command -v gjs >/dev/null 2>&1; then
  # The extension imports these at run time inside GNOME Shell; a missing typelib only shows up as a Shell error.
  if ! gjs -c "imports.gi.versions.GUdev = '1.0'; imports.gi.versions.UPowerGlib = '1.0'; imports.gi.GUdev; imports.gi.UPowerGlib" >/dev/null 2>&1; then
    problem "The GUdev and UPowerGlib typelibs are missing. Install gir1.2-gudev-1.0 and gir1.2-upowerglib-1.0 (Debian/Ubuntu/Zorin), or libgudev and upower-devel (Fedora)."
  fi
else
  problem "'gjs' not found. Install GJS (package gjs)."
fi

if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  problem "'node' and 'npm' not found. Install Node.js 20 or newer (https://nodejs.org); they are only used to build."
else
  node_major=$(node -p 'process.versions.node.split(".")[0]')
  if ((node_major < 20)); then
    problem "Node.js $node_major found, but 20 or newer is required to build."
  fi
fi

if ((${#problems[@]} > 0)); then
  printf 'error: pawmi cannot be installed yet:\n' >&2
  printf '  - %s\n' "${problems[@]}" >&2
  exit 1
fi

if ! command -v gnome-extensions >/dev/null 2>&1; then
  warn "'gnome-extensions' not found (package gnome-shell-extension-prefs on Debian/Ubuntu/Zorin). The extension is installed, but you have to enable it by hand."
fi

# ---- build ------------------------------------------------------------------------------------

[[ -d src ]] || die "src/ not found. Run this script from a checkout of pawmi."

if [[ ! -d node_modules ]]; then
  say "Installing the build dependencies (npm ci)"
  npm ci
fi
say "Building (npm run build)"
npm run build

for f in extension.js metadata.json stylesheet.css main.js; do
  [[ -e dist/src/extension/$f ]] || die "dist/src/extension/$f is missing, so the build is incomplete."
done

if ! grep -q "\"$shell_major\"" dist/src/extension/metadata.json; then
  warn "The extension does not list GNOME Shell $shell_major in its metadata.json, so GNOME Shell may refuse to load it."
fi

# ---- install ----------------------------------------------------------------------------------

has_ext_cmd=0
if command -v gnome-extensions >/dev/null 2>&1; then
  has_ext_cmd=1
fi

for old in "${OLD_UUIDS[@]}"; do
  if [[ -d $EXT_BASE/$old ]]; then
    say "Removing the old $old extension"
    if ((has_ext_cmd)) && ! gnome-extensions disable "$old" 2>/dev/null; then
      warn "Could not disable $old (GNOME Shell may not have loaded it). Continuing."
    fi
    rm -rf "${EXT_BASE:?}/$old"
  fi
done

say "Installing the GNOME Shell extension to $EXT_DIR"
extension_was_installed=0
if [[ -d $EXT_DIR ]]; then
  extension_was_installed=1
fi
rm -rf "$EXT_DIR"
# Same layout as deploy.sh. extension.js is a fixed loader that imports the newest build-<epoch>/ folder;
# GJS caches modules by path, so a new folder per install is what makes a disable + enable run the new code.
build="build-$(date +%s)"
mkdir -p "$EXT_DIR/$build/extension" "$EXT_DIR/$build/core"
(
  cd dist/src
  cp -- extension/extension.js extension/metadata.json extension/stylesheet.css "$EXT_DIR/"
  for f in extension/*.js; do
    case "$f" in
      extension/extension.js | extension/probe.js) ;;
      *) cp -- "$f" "$EXT_DIR/$build/extension/" ;;
    esac
  done
  cp -- core/*.js "$EXT_DIR/$build/core/"
)

# ---- udev rules -------------------------------------------------------------------------------

# Without these rules the Rapoo mouse and AULA keyboard readings stay unavailable: only the logged-in user's
# access to the receivers' hidraw nodes comes from them. UPower devices (Bluetooth, Logitech) do not need them.
rules_missing=()
for r in "${RULES[@]}"; do
  if ! cmp -s "data/$r" "$RULES_DIR/$r"; then
    rules_missing+=("$r")
  fi
done

if ((${#rules_missing[@]} == 0)); then
  say "udev rules already installed"
else
  files=()
  for r in "${rules_missing[@]}"; do
    files+=("$PWD/data/$r")
  done
  if ((with_udev)); then
    say "Installing the udev rules into $RULES_DIR (sudo)"
    sudo install -m644 "${files[@]}" "$RULES_DIR/"
    sudo udevadm control --reload
    sudo udevadm trigger --subsystem-match=hidraw
  else
    say "udev rules not installed"
    printf '    The Rapoo mouse and AULA keyboard readings (2.4 GHz receivers) need them.\n'
    printf '    Devices UPower knows (most Bluetooth devices) work without. To install them, run:\n\n'
    printf '    sudo install -m644 %s %s/ && sudo udevadm control --reload && sudo udevadm trigger --subsystem-match=hidraw\n\n' \
      "${files[*]}" "$RULES_DIR"
    printf '    or run ./install.sh --udev.\n'
  fi
fi

# ---- enable -----------------------------------------------------------------------------------

say "Enabling the GNOME Shell extension"
state=""
if ((has_ext_cmd)); then
  if ((extension_was_installed)); then
    # GNOME Shell merges enabled-extensions changes made in the same idle: without the pause, disable and enable cancel out.
    gnome-extensions disable "$UUID" 2>/dev/null || true
    sleep 1
  fi
  gnome-extensions enable "$UUID" 2>/dev/null || true
  sleep 1
  state=$(LC_ALL=C gnome-extensions info "$UUID" 2>/dev/null | sed -n 's/^ *State: *//p' || true)
fi

if [[ $state == ACTIVE || $state == ENABLED ]]; then
  say "Extension is active"
  if ((extension_was_installed)); then
    warn "The new build is loaded. If this update changed extension.js or metadata.json, log out and back in (Wayland) to load those."
  fi
else
  warn "GNOME Shell has not loaded the extension yet. On Wayland the first install needs a logout and login. Then run: gnome-extensions enable $UUID"
fi

say "Done. The icon shows in the top bar once a wireless device is connected."
