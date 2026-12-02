// Fontes de bateria (UPower + hidraw), sem St: roda fora do shell com probe.js.
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import GioUnix from 'gi://GioUnix';
import GUdev from 'gi://GUdev';
import UPowerGlib from 'gi://UPowerGlib';
import {rapooFrame, AULA_REQUEST, aulaReply, receiverKind} from './frames.js';

const ORDER = ['mouse', 'keyboard', 'headphones', 'gaming', 'other'];
const K = UPowerGlib.DeviceKind;
const SKIP = [K.LINE_POWER, K.BATTERY, K.UPS];
const KINDS = {
    [K.MOUSE]: 'mouse',
    [K.KEYBOARD]: 'keyboard',
    [K.HEADSET]: 'headphones',
    [K.HEADPHONES]: 'headphones',
    [K.SPEAKERS]: 'headphones',
    [K.GAMING_INPUT]: 'gaming',
};
const S = UPowerGlib.DeviceState;
const CHARGING = [S.CHARGING, S.FULLY_CHARGED, S.PENDING_CHARGE];
const UP = 'org.freedesktop.UPower';
const UP_PATH = '/org/freedesktop/UPower';
const UP_DEV = 'org.freedesktop.UPower.Device';
const NAMES = {rapoo: 'Rapoo', aula: 'AULA'};
const PRI = GLib.PRIORITY_DEFAULT;
// AULA: pergunta a cada 300 s depois de uma resposta e a cada 30 s enquanto não responde (dormindo,
// desligado ou ainda sem leitura). Teclado dormindo não ouve o pedido, então o modo rápido não o acorda.
// ponytail: desligado por dias = um write de 20 bytes a cada 30 s; gatilho por atividade (Meta.IdleMonitor) se pesar.
const ASK_S = 300;
const FAST_S = 30;
const RETRY_MS = 1000;
const REPORT = 64;

export class Devices {
    constructor(onChange) {
        this._onChange = onChange;
        this._devs = new Map();
        this._nodes = new Map();
        this._ups = new Map();
    }

    start() {
        const cancel = this._cancel = new Gio.Cancellable();
        this._udev = new GUdev.Client({subsystems: ['hidraw']});
        this._udevId = this._udev.connect('uevent', (_c, action, d) => {
            if (action === 'remove')
                this._drop(d.get_sysfs_path());
            else if (action === 'add' || action === 'change')
                this._check(d);
        });
        this._udev.query_by_subsystem('hidraw').forEach(d => this._check(d));
        // D-Bus direto e assíncrono, como o status/power.js do shell: o UpClient faz chamadas síncronas.
        const bus = Gio.DBus.system;
        this._subs = ['DeviceAdded', 'DeviceRemoved'].map(sig => bus.signal_subscribe(UP, UP, sig, UP_PATH, null,
            Gio.DBusSignalFlags.NONE, (_c, _s, _p, _i, name, params) => {
                const [path] = params.deepUnpack();
                if (name === 'DeviceAdded')
                    this._addUp(path);
                else
                    this._dropUp(path);
            }));
        bus.call(UP, UP_PATH, UP, 'EnumerateDevices', null, new GLib.VariantType('(ao)'), Gio.DBusCallFlags.NONE, -1, cancel, (c, res) => {
            let paths;
            try {
                [paths] = c.call_finish(res).deepUnpack();
            } catch {
                return;
            }
            paths.forEach(path => this._addUp(path));
        });
    }

    destroy() {
        this._cancel?.cancel();
        this._cancel = null;
        this._udev?.disconnect(this._udevId);
        this._udev = null;
        this._subs?.forEach(id => Gio.DBus.system.signal_unsubscribe(id));
        this._subs = null;
        for (const up of this._ups.values()) {
            if (up.id)
                up.proxy.disconnect(up.id);
        }
        this._ups.clear();
        // Os streams fecham no callback da leitura cancelada (_close), um ciclo do main loop depois.
        this._nodes.forEach(node => this._stop(node));
        this._nodes.clear();
        this._devs.clear();
    }

    list() {
        return [...this._devs.values()].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    }

    _set(id, dev) {
        const old = this._devs.get(id);
        if (dev) {
            if (old && JSON.stringify(old) === JSON.stringify(dev))
                return;
            this._devs.set(id, dev);
        } else if (!this._devs.delete(id)) {
            return;
        }
        this._onChange();
    }

    _addUp(id) {
        if (this._ups.has(id))
            return;
        // A entrada vale como identidade: se sumir ou o destroy limpar o mapa, o callback não faz nada.
        const up = {};
        this._ups.set(id, up);
        Gio.DBusProxy.new(Gio.DBus.system, Gio.DBusProxyFlags.NONE, null, UP, id, UP_DEV, this._cancel, (_o, res) => {
            let proxy;
            try {
                proxy = Gio.DBusProxy.new_finish(res);
            } catch {
                if (this._ups.get(id) === up)
                    this._ups.delete(id);
                return;
            }
            if (this._ups.get(id) !== up)
                return;
            const prop = n => proxy.get_cached_property(n)?.unpack();
            if (prop('PowerSupply') || SKIP.includes(prop('Type')))
                return;
            const update = () => this._set(id, prop('IsPresent') ? {
                id,
                kind: KINDS[prop('Type')] ?? 'other',
                name: prop('Model'),
                pct: Math.round(prop('Percentage')),
                charging: CHARGING.includes(prop('State')),
            } : null);
            up.proxy = proxy;
            up.id = proxy.connect('g-properties-changed', update);
            update();
        });
    }

    _dropUp(id) {
        const up = this._ups.get(id);
        if (!up)
            return;
        if (up.id)
            up.proxy.disconnect(up.id);
        this._ups.delete(id);
        this._set(id, null);
    }

    // add e change: (re)tenta o nó; um change chega depois do udevadm trigger que aplica a ACL.
    _check(d) {
        const path = d.get_sysfs_path();
        const vendor = d.get_parent_with_subsystem('usb', 'usb_device')?.get_sysfs_attr('idVendor');
        if (!vendor || this._nodes.has(path))
            return;
        const node = {path, file: d.get_device_file(), cancel: new Gio.Cancellable(), retry: 0, tick: 0, skip: 0};
        this._nodes.set(path, node);
        Gio.File.new_for_path(`${path}/device/report_descriptor`).load_contents_async(node.cancel, (f, res) => {
            try {
                node.kind = receiverKind(vendor, f.load_contents_finish(res)[1]);
            } catch {}
            if (!node.kind)
                return this._forget(node);
            const dev = Gio.File.new_for_path(node.file);
            // Rapoo só leitura: nunca se escreve no receptor dele.
            if (node.kind === 'rapoo')
                dev.read_async(PRI, node.cancel, (_f, r) => this._opened(node, () => dev.read_finish(r)));
            else
                dev.open_readwrite_async(PRI, node.cancel, (_f, r) => this._opened(node, () => dev.open_readwrite_finish(r)));
        });
    }

    _forget(node) {
        if (this._nodes.get(node.path) === node)
            this._nodes.delete(node.path);
    }

    _opened(node, finish) {
        try {
            node.base = finish();
        } catch {
            // EACCES antes da regra udev, ou cancelado: some calado.
            return this._forget(node);
        }
        if (node.cancel.is_cancelled())
            return this._close(node);
        // O stream do Gio é dono do fd e o fecha; o GioUnix só empresta o fd para ler pelo main loop
        // (pollable, sem thread parada em read()).
        node.output = node.kind === 'aula' ? node.base.get_output_stream() : null;
        node.input = new GioUnix.InputStream({fd: (node.output ?? node.base).get_fd(), close_fd: false});
        this._read(node);
        if (node.output) {
            this._ask(node);
            node.tick = GLib.timeout_add_seconds(PRI, FAST_S, () => {
                if (node.skip > 0)
                    node.skip--;
                else
                    this._ask(node);
                return GLib.SOURCE_CONTINUE;
            });
        }
    }

    _read(node) {
        node.input.read_bytes_async(REPORT, PRI, node.cancel, (s, res) => {
            let b = null;
            try {
                b = s.read_bytes_finish(res).toArray();
            } catch {}
            // Erro (receptor desplugado, cancelado) ou EOF: fecha e some.
            if (!b?.length)
                return this._close(node);
            const r = node.kind === 'rapoo' ? rapooFrame(b) : aulaReply(b);
            if (r) {
                node.got = true;
                node.skip = ASK_S / FAST_S - 1;
                this._set(node.path, {id: node.path, kind: node.kind === 'rapoo' ? 'mouse' : 'keyboard', name: NAMES[node.kind], ...r});
            }
            this._read(node);
        });
    }

    _ask(node) {
        node.got = false;
        this._write(node);
        if (node.retry)
            GLib.source_remove(node.retry);
        node.retry = GLib.timeout_add(PRI, RETRY_MS, () => {
            node.retry = 0;
            if (!node.got)
                this._write(node);
            return GLib.SOURCE_REMOVE;
        });
    }

    // Escrita pelo stream do Gio (thread do GIO): um write no hidraw espera a transferência USB.
    _write(node) {
        if (node.output.has_pending())
            return;
        node.output.write_bytes_async(new GLib.Bytes(AULA_REQUEST), PRI, node.cancel, (s, res) => {
            try {
                s.write_bytes_finish(res);
            } catch {}
            if (node.closing)
                this._close(node);
        });
    }

    _stop(node) {
        node.cancel.cancel();
        if (node.retry)
            GLib.source_remove(node.retry);
        if (node.tick)
            GLib.source_remove(node.tick);
        node.retry = node.tick = 0;
    }

    _drop(path) {
        const node = this._nodes.get(path);
        if (!node)
            return;
        this._stop(node);
        this._forget(node);
        this._set(path, null);
    }

    _close(node) {
        this._stop(node);
        if (this._nodes.get(node.path) === node) {
            this._nodes.delete(node.path);
            this._set(node.path, null);
        }
        node.closing = true;
        // Com escrita em andamento o close falharia; o callback dela chama _close de novo.
        if (node.output?.has_pending() || node.closed)
            return;
        node.closed = true;
        node.base.close_async(PRI, null, null);
    }
}
