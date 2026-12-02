#!/bin/sh
# Roda no sid-pc: copia a extensão para o sid e recarrega sem logout.
# O código vai para uma pasta build-<epoch> nova a cada deploy: o gjs guarda módulos pelo
# caminho, então só um caminho novo faz o disable + enable carregar o código novo.
# build-<epoch>/ espelha dist/src (extension/ e core/ lado a lado), então os imports ../core/*.js resolvem.
set -e
cd "$(dirname "$0")"
# tsc -b deixa no dist a saída de fontes apagadas, e o glob abaixo as mandaria junto.
rm -rf dist
npm run build >/dev/null
uuid=sid-battery@sid.local
dest=.local/share/gnome-shell/extensions/$uuid
build=build-$(date +%s)
out=dist/src/extension
code=$(cd dist/src && ls core/*.js extension/*.js | grep -v -e '^extension/extension.js$' -e '^extension/probe.js$')
tar -C dist/src -cf - $code | ssh sid "mkdir -p $dest/$build && tar -C $dest/$build -xf -"
ssh sid "find $dest -mindepth 1 -maxdepth 1 ! -name $build -exec rm -rf {} +"
scp -q $out/metadata.json $out/extension.js $out/stylesheet.css "sid:$dest/"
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
