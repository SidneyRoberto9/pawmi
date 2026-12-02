#!/usr/bin/env bash
# Removes everything install.sh installed in your home. The udev rules in /etc/udev/rules.d are not touched:
# removing them needs root, so the command is printed at the end.
set -euo pipefail

UUID="pawmi@sidneyroberto9.github.io"
OLD_UUIDS=(sid-battery@sid.local sid-battery@sidneyroberto9.github.io)
RULES=(70-rapoo-hidraw.rules 70-aula-hidraw.rules)

DATA_HOME="${XDG_DATA_HOME:-$HOME/.local/share}"
EXT_BASE="$DATA_HOME/gnome-shell/extensions"

say() { printf '==> %s\n' "$*"; }
warn() { printf 'warning: %s\n' "$*" >&2; }

say "Disabling the GNOME Shell extension"
for uuid in "$UUID" "${OLD_UUIDS[@]}"; do
  if [[ -d $EXT_BASE/$uuid ]] && ! gnome-extensions disable "$uuid" 2>/dev/null; then
    warn "Could not disable $uuid (GNOME Shell may not know it). Continuing."
  fi
done

say "Removing installed files"
rm -rf "${EXT_BASE:?}/$UUID"
for old in "${OLD_UUIDS[@]}"; do rm -rf "${EXT_BASE:?}/$old"; done

installed=()
for r in "${RULES[@]}"; do
  if [[ -e /etc/udev/rules.d/$r ]]; then
    installed+=("/etc/udev/rules.d/$r")
  fi
done
if ((${#installed[@]} > 0)); then
  say "The udev rules are still installed. To remove them, run:"
  printf '    sudo rm %s && sudo udevadm control --reload && sudo udevadm trigger --subsystem-match=hidraw\n' "${installed[*]}"
fi

say "Done. If the icon is still in the top bar, log out and back in once."
