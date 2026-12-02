#!/bin/sh
# Roda no sid-pc: copia a extensão para o sid e recarrega sem logout.
# O código vai para uma pasta build-<epoch> nova a cada deploy: o gjs guarda módulos pelo
# caminho, então só um caminho novo faz o disable + enable carregar o código novo.
set -e
cd "$(dirname "$0")"
uuid=sid-battery@sid.local
dest=.local/share/gnome-shell/extensions/$uuid
build=build-$(date +%s)
ssh sid "mkdir -p $dest/$build"
scp -q main.js devices.js frames.js "sid:$dest/$build/"
ssh sid "find $dest -mindepth 1 -maxdepth 1 ! -name $build -exec rm -rf {} +"
scp -q metadata.json extension.js stylesheet.css "sid:$dest/"
# O shell junta mudanças de enabled-extensions num idle: sem a pausa, disable e enable se anulam.
state=$(ssh sid "export LANG=C DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/1000/bus
    gnome-extensions list --enabled 2>/dev/null | grep -qx $uuid || exit 0
    gnome-extensions disable $uuid && sleep 1 && gnome-extensions enable $uuid && sleep 1
    gnome-extensions info $uuid | sed -n 's/^ *State: //p'")
case $state in
ACTIVE) echo "Recarregada." ;;
'') echo "Não recarregou: extensão desativada ou sem sessão gráfica." ;;
*) echo "Extensão em $state: ver 'ssh sid journalctl --user -b | grep -i sid-battery'. Em ERROR o shell ignora novos deploys: corrija e faça logout/login." ;;
esac
echo "Mudança em extension.js ou metadata.json ainda pede logout/login."
