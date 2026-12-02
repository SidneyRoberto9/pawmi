# Security Policy

## Supported versions

Only the latest release of sid-battery receives security fixes. If you are on an older version, update first and check whether the problem is still there.

## Reporting a vulnerability

Please report vulnerabilities privately, not in a public issue.

Use GitHub private vulnerability reporting: open the [Security tab](https://github.com/SidneyRoberto9/sid-battery/security) of the repository and choose "Report a vulnerability", or go straight to [the advisory form](https://github.com/SidneyRoberto9/sid-battery/security/advisories/new).

Please include:

- what the problem is and what an attacker could do with it,
- the steps to reproduce it, with the sid-battery version and GNOME Shell version,
- a proof of concept or logs if you have them (`journalctl --user -b -g 'sid-battery|JS ERROR'`).

You will get a reply on the advisory thread. Once a fix is released, the advisory is published and you are credited, unless you prefer to stay anonymous.

## Scope

sid-battery runs entirely as your own user, inside GNOME Shell. It does not listen on the network, spawns no processes and needs no root access to run. The only root step is the optional installation of two udev rules, which you review and install yourself.

In scope:

- **hidraw access.** The rules in `data/` give the logged-in user access to the hidraw nodes of Rapoo (vendor `24ae`) and Compx/AULA (vendor `3554`) receivers. The AULA rule keeps the boot-keyboard interface root-only, but the vendor interface it opens also declares an NKRO keyboard report, so a process running as your user could read keys sent through that report. This residual risk is documented in the rule file. Reports about a way to widen it are in scope.
- **hidraw writes.** The extension writes one 20-byte battery request to the AULA receiver and nothing else. It never writes to the Rapoo receiver. A way to make it write anything else, or to a different device, is in scope.
- **Parsing.** Frames from the receivers and values from UPower are untrusted input. A crash or a hang of GNOME Shell caused by a malformed frame or device name is in scope.
- **The install scripts.** `install.sh` and `uninstall.sh` run as your user, and use sudo only for the udev rules when you pass `--udev`.
