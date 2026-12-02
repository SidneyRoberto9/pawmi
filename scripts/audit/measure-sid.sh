#!/bin/sh
# Roda no sid (enviado por measure.sh): GNOME Shell 46 headless isolado, mede RSS, CPU, fds e trocas de contexto.
# Uso: sh measure-sid.sh A|B|C   (A = sid-battery desligada; B = ligada + popover + ciclos; C = só popover + bench)
H=$HOME/.cache/sid-battery-headless
MODE=${1:-B}
if [ -z "$IN_DBUS" ]; then
    rm -rf "$H/run" "$H/config"; mkdir -p "$H/run" "$H/config" "$H/cache"; chmod 700 "$H/run"
    export XDG_DATA_HOME=$H/data XDG_CONFIG_HOME=$H/config XDG_RUNTIME_DIR=$H/run XDG_CACHE_HOME=$H/cache IN_DBUS=1
    exec dbus-run-session -- sh "$0" "$MODE"
fi
U=sid-battery@sidneyroberto9.github.io
IDLE=${IDLE:-300}
gsettings set org.gnome.shell disable-user-extensions false
if [ "$MODE" = A ]; then
    gsettings set org.gnome.shell enabled-extensions "['unsafe@test']"
else
    gsettings set org.gnome.shell enabled-extensions "['unsafe@test', '$U']"
fi
gnome-shell --headless --wayland --no-x11 --virtual-monitor 1280x800 > "$XDG_RUNTIME_DIR/shell.log" 2>&1 &
pid=$!
start=$(date +%s)
ev() { gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell --method org.gnome.Shell.Eval "$1" | sed -e "s/^(true, '\"\{0,1\}//" -e "s/\"\{0,1\}')\$//" -e 's/\\"/"/g'; }
# Prelúdio comum das expressões Eval: extensão, impl, popover, contagem de atores no palco.
P="const U='$U'; const GLib = imports.gi.GLib; const e = Main.extensionManager.lookup(U); const impl = e?.stateObj?.impl;
const pop = impl?.indicator?.popover;
const walk = (a, f) => { let n = f(a) ? 1 : 0; for (const c of a.get_children()) n += walk(c, f); return n };
const ours = () => walk(global.stage, (a) => String(a.style_class ?? '').includes('sid-battery'));
const all = () => walk(global.stage, () => true);"
sample() {
    rss=$(awk '/^VmRSS/{print $2}' /proc/$pid/status)
    cpu=$(awk '{print $14+$15}' /proc/$pid/stat)
    fd=$(ls /proc/$pid/fd | wc -l)
    csw=$(cat /proc/$pid/task/*/status 2>/dev/null | awk '/^voluntary_ctxt/{v+=$2} /^nonvoluntary_ctxt/{n+=$2} END{print v","n}')
    echo "$MODE,$1,$(( $(date +%s) - start )),$rss,$cpu,$fd,$csw"
}
gc() { ev 'imports.system.gc(); ""' >/dev/null; sleep 2; ev 'imports.system.gc(); ""' >/dev/null; sleep 1; }
sleep 30
echo "# aquecimento 30 s; estado: $(ev "$P \`state=\${e?.state} impl=\${!!impl} err=\${e?.error ?? ''}\`")"
echo "# dispositivos: $(ev "$P JSON.stringify(impl?.devices?.list()?.map((d) => [d.name, d.pct, d.charge]) ?? [])")"
echo "mode,phase,t_s,rss_kb,cpu_ticks,fds,vcsw,nvcsw"
if [ "$MODE" != C ]; then
    i=0
    while [ $i -le $((IDLE / 10)) ]; do sample idle; i=$((i + 1)); [ $i -le $((IDLE / 10)) ] && sleep 10; done
fi
if [ "$MODE" != A ]; then
    echo "# timers com popover fechado: $(ev "$P \`tickId=\${pop.tickId} nodes=\` + JSON.stringify([...impl.devices.nodes.values()].map((n) => [n.kind, n.tick, n.retry]))")"
    ev "Main.panel.statusArea['$U'].menu.open(); ''" >/dev/null
    sleep 1
    echo "# popover aberto: $(ev "$P \`open=\${pop.open} tickId=\${pop.tickId} rows=\${pop.body.get_n_children()} actors=\${ours()} footer=\${pop.footer.text}\`")"
    i=0
    N=${OPEN_SAMPLES:-12}
    while [ $i -le $N ]; do sample open; i=$((i + 1)); [ $i -le $N ] && sleep 10; done
    # Custo de um render (o que o tick de 30 s e cada setDevices fazem com o popover aberto).
    echo "# bench render x200: $(ev "$P const first = pop.body.get_first_child(); const t0 = GLib.get_monotonic_time(); for (let i = 0; i < 200; i++) pop.render(); const us = (GLib.get_monotonic_time() - t0) / 200; \`\${us.toFixed(1)} us/render, mesmo ator=\${first === pop.body.get_first_child()}\`")"
    # Uma mudança visível ainda reconstrói as linhas (o set privado do Devices dispara o onChange real).
    echo "# mudança: $(ev "$P const d = impl.devices.list()[0]; const first = pop.body.get_first_child(); impl.devices.set(d.id, { ...d, pct: d.pct === 50 ? 51 : 50 }); const txt = []; const grab = (a) => { if (String(a.style_class ?? '').includes('row-value-text')) txt.push(a.text); for (const c of a.get_children()) grab(c) }; grab(pop.body.get_first_child()); const changed = first !== pop.body.get_first_child(); impl.devices.set(d.id, { ...d }); \`reconstruiu=\${changed} valor=\${txt[0]}\`")"
    tick=$(ev "$P String(pop.tickId)")
    ev "Main.panel.statusArea['$U'].menu.close(false); ''" >/dev/null
    sleep 1
    echo "# popover fechado: $(ev "$P \`open=\${pop.open} tickId=\${pop.tickId} fonte $tick viva=\${!!GLib.MainContext.default().find_source_by_id($tick)}\`")"
    sample closed
    echo "# loader: $(ev "$P const t0 = GLib.get_monotonic_time(); for (let i = 0; i < 200; i++) { const en = e.dir.enumerate_children('standard::name', 0, null); while (en.next_file(null)); en.close(null) } \`\${((GLib.get_monotonic_time() - t0) / 200).toFixed(1)} us por listagem\`")"
fi
if [ "$MODE" = B ]; then
    gc
    echo "# antes dos ciclos: $(ev "$P \`actors_total=\${all()} sid=\${ours()}\`")"
    sample before_cycles
    ids=$(ev "$P JSON.stringify([...impl.devices.nodes.values()].flatMap((n) => [n.tick, n.retry]).filter(Boolean))")
    c=0
    while [ $c -lt 20 ]; do
        ev "Main.extensionManager.disableExtension('$U'); ''" >/dev/null; sleep 1
        ev "Main.extensionManager.enableExtension('$U'); ''" >/dev/null; sleep 2
        c=$((c + 1))
    done
    ev "Main.extensionManager.disableExtension('$U'); ''" >/dev/null; sleep 2
    gc
    echo "# desligada após 20 ciclos: $(ev "$P \`state=\${e?.state} actors_total=\${all()} sid=\${ours()} fontes AULA $ids vivas=\` + $ids.filter((id) => GLib.MainContext.default().find_source_by_id(id)).length")"
    sample disabled_after
    ev "Main.extensionManager.enableExtension('$U'); ''" >/dev/null; sleep 5
    gc
    echo "# religada: $(ev "$P \`state=\${e?.state} actors_total=\${all()} sid=\${ours()}\`")"
    sample after_cycles
fi
kill $pid; wait $pid 2>/dev/null
echo "# log:"; grep -E "JS ERROR|JS WARNING|sid-battery" "$XDG_RUNTIME_DIR/shell.log" | head -20
