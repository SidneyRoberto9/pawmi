// gjs -m probe.js [segundos=10]: lista os dispositivos reais e confere que start/destroy não vaza fd.
import GLib from 'gi://GLib';
import System from 'system';
import {Devices} from './devices.js';

const secs = Number(System.programArgs[0] ?? 10);
const loop = new GLib.MainLoop(null, false);

const wait = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
    resolve();
    return GLib.SOURCE_REMOVE;
}));

// GObjects soltos só fecham seus fds quando o GC passa, então força antes de contar.
const fds = () => {
    System.gc();
    const dir = GLib.Dir.open('/proc/self/fd', 0);
    let n = 0;
    while (dir.read_name())
        n++;
    dir.close();
    return n;
};

const devices = new Devices(() => print(JSON.stringify(devices.list())));

const main = async () => {
    devices.start();
    await wait(secs * 1000);
    for (const node of devices._nodes.values())
        print(`poll ${node.file} ${node.kind} ${node.input?.can_poll()}`);
    devices.destroy();
    await wait(1000);
    const before = fds();
    devices.start();
    await wait(3000);
    devices.destroy();
    await wait(1000);
    const after = fds();
    print(`fd before ${before} after ${after}`);
    loop.quit();
    System.exit(before === after ? 0 : 1);
};

main().catch(e => {
    logError(e);
    System.exit(1);
});
loop.run();
