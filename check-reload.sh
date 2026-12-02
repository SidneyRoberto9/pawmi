#!/bin/sh
# Roda no sid-pc: no GNOME headless do sid, confere que um build-* novo entra sem logout.
set -e
cd "$(dirname "$0")"
npm run build >/dev/null
H=.cache/sid-battery-headless
ext=$H/data/gnome-shell/extensions/sid-battery@sidneyroberto9.github.io
out=dist/src/extension
code=$(cd dist/src && ls core/*.js extension/*.js | grep -v -e '^extension/extension.js$' -e '^extension/probe.js$')
ssh sid "rm -rf $ext $H/build-2 && mkdir -p $ext/build-1 $H/build-2"
scp -q $out/metadata.json $out/extension.js $out/stylesheet.css "sid:$ext/"
tar -C dist/src -cf - $code | ssh sid "tar -C $ext/build-1 -xf - && cp -r $ext/build-1/. $H/build-2/"
ssh sid "cat > $H/check-reload-sid.sh && sh $H/check-reload-sid.sh 2>/dev/null" <<'EOF'
H=$HOME/.cache/sid-battery-headless
if [ -z "$IN_DBUS" ]; then
    rm -rf "$H/run" "$H/config"; mkdir -p "$H/run" "$H/config" "$H/cache"; chmod 700 "$H/run"
    export XDG_DATA_HOME=$H/data XDG_CONFIG_HOME=$H/config XDG_RUNTIME_DIR=$H/run XDG_CACHE_HOME=$H/cache IN_DBUS=1
    exec dbus-run-session -- sh "$0"
fi
ext=$XDG_DATA_HOME/gnome-shell/extensions/sid-battery@sidneyroberto9.github.io
gsettings set org.gnome.shell disable-user-extensions false
gsettings set org.gnome.shell enabled-extensions "['unsafe@test', 'sid-battery@sidneyroberto9.github.io']"
gnome-shell --headless --wayland --no-x11 --virtual-monitor 1280x800 > "$XDG_RUNTIME_DIR/shell.log" 2>&1 &
pid=$!
sleep 15
ev() { gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell --method org.gnome.Shell.Eval "$1"; }
fail=0
before=$(ev 'const e = Main.extensionManager.lookup("sid-battery@sidneyroberto9.github.io"); globalThis.__c = e?.stateObj?.impl?.constructor; `state=${e?.state} impl=${!!globalThis.__c} err=${e?.error ?? ""}`')
case "$before" in *"state=1 impl=true"*) ;; *) echo "FALHOU antes do reload: $before"; fail=1 ;; esac
mv "$H/build-2" "$ext/build-2" && rm -rf "$ext/build-1"
# O shell junta mudanças de enabled-extensions num idle: disable e enable no mesmo tick se anulam.
ev 'Main.extensionManager.disableExtension("sid-battery@sidneyroberto9.github.io"); ""' >/dev/null
sleep 1
ev 'Main.extensionManager.enableExtension("sid-battery@sidneyroberto9.github.io"); ""' >/dev/null
sleep 4
after=$(ev 'const u = "sid-battery@sidneyroberto9.github.io"; const e = Main.extensionManager.lookup(u); const c = e?.stateObj?.impl?.constructor; `state=${e?.state} fresh=${!!c && c !== globalThis.__c} panel=${!!Main.panel.statusArea[u]} err=${e?.error ?? ""}`')
case "$after" in *"state=1 fresh=true panel=true"*) ;; *) echo "FALHOU depois do reload: $after"; fail=1 ;; esac
kill $pid; wait $pid 2>/dev/null
if grep -E "JS ERROR|sid-battery" "$XDG_RUNTIME_DIR/shell.log"; then fail=1; fi
[ $fail = 0 ] && echo OK
exit $fail
EOF
