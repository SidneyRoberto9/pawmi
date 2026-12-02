// Roda com: gjs -m check.js
import GLib from 'gi://GLib';
import {rapooFrame, AULA_REQUEST, aulaReply, receiverKind} from './frames.js';

const dir = GLib.path_get_dirname(GLib.filename_from_uri(import.meta.url)[0]);
const hex = s => Uint8Array.from(s.match(/../g), h => parseInt(h, 16));
const toHex = b => Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
const fixture = name => hex(new TextDecoder().decode(GLib.file_get_contents(`${dir}/fixtures/${name}`)[1]).trim());
const withSum = s => {
    const b = hex(s.padEnd(38, '0'));
    return Uint8Array.from([...b, b.reduce((a, x) => a + x, 0) & 0xFF]);
};
const eq = (got, want, what) => {
    if (JSON.stringify(got) !== JSON.stringify(want))
        throw new Error(`${what}: esperado ${JSON.stringify(want)}, veio ${JSON.stringify(got)}`);
};

eq(rapooFrame(hex('bbb00120030120')), {pct: 32, charging: false}, 'rapoo descarregando');
eq(rapooFrame(hex('bbb00120030250')), {pct: 80, charging: true}, 'rapoo carregando');
eq(rapooFrame(hex('bbb0012003027f')), {pct: null, charging: true}, 'rapoo carregando sem %');
eq(rapooFrame(hex('bbb0012003017f')), null, 'rapoo 7F descarregando');
eq(rapooFrame(hex('bbb10120030120')), null, 'rapoo cabeçalho errado');
eq(rapooFrame(hex('bbb001200301')), null, 'rapoo curto');

eq(toHex(AULA_REQUEST), `134a${'00'.repeat(17)}5d`, 'pedido AULA');

eq(aulaReply(hex('134A0100026101000000000000000000000000C2')), {pct: 97, charging: false}, 'AULA 97% (captura)');
eq(aulaReply(hex('134A0100026410000000000000000000000000D4')), {pct: null, charging: true}, 'AULA no cabo (captura)');
eq(aulaReply(withSum('13ca0100026101')), {pct: 97, charging: false}, 'AULA comando com bit alto');
eq(aulaReply(hex('134A0100026101000000000000000000000000C3')), null, 'AULA checksum errado');
eq(aulaReply(withSum('134b0100026101')), null, 'AULA outro comando');
eq(aulaReply(withSum('134a0100020001')), null, 'AULA nível 0');
eq(aulaReply(hex('134A0100026101000000000000000000000000')), null, 'AULA curto');

eq(receiverKind('24ae', fixture('rapoo-24ae-1230-bb.hex')), 'rapoo', 'Rapoo, interface 0xBB');
eq(receiverKind('24ae', fixture('rapoo-24ae-1230-mouse.hex')), null, 'Rapoo, interface do mouse');
eq(receiverKind('3554', fixture('compx-3554-fa09-ff02.hex')), 'aula', 'Compx, coleção FF02');
eq(receiverKind('3554', fixture('compx-3554-fa09-kbd.hex')), null, 'Compx, teclado');
eq(receiverKind('24ae', fixture('compx-3554-fa09-ff02.hex')), null, 'descritor AULA com vendor Rapoo');

print('ok');
