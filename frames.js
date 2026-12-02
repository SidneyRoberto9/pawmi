// Parsers puros dos frames HID, sem gi://, testados por check.js.

// Receptor Rapoo VT legado (24ae:12xx): o mouse empurra sozinho, a cada ~3 s, o report
// BB B0 <modo> <dpi lo> <dpi hi> <estado 1=descarregando 2=carregando> <porcentagem; 7F=desconhecida>.
export const rapooFrame = b => {
    if (b.length < 7 || b[0] !== 0xBB || b[1] !== 0xB0 || (b[5] !== 1 && b[5] !== 2))
        return null;
    if (b[6] > 100 && !(b[5] === 2 && b[6] === 0x7F))
        return null;
    return {pct: b[6] <= 100 ? b[6] : null, charging: b[5] === 2};
};

const sum = b => b.reduce((a, x) => a + x, 0) & 0xFF;

// Receptor Compx dos AULA (3554:*): report 0x13 de 20 bytes, comando 0x4A, último byte = soma dos anteriores.
export const AULA_REQUEST = Uint8Array.from([0x13, 0x4A, ...new Array(17).fill(0), 0x5D]);

// O receptor manda outros frames 0x13, então só vale comando 0x4A (bit alto ignorado) com checksum certo.
// Byte 5 = nível 1–100; byte 6 = 0x01 na bateria, 0x10 no cabo (aí o nível sempre diz 100).
export const aulaReply = b => {
    if (b.length < 20 || b[0] !== 0x13 || (b[1] & 0x7F) !== 0x4A || b[19] !== sum(b.subarray(0, 19)))
        return null;
    if (b[6] === 0x10)
        return {pct: null, charging: true};
    return b[5] >= 1 && b[5] <= 100 ? {pct: b[5], charging: false} : null;
};

const has = (b, seq) => b.some((_, i) => seq.every((x, j) => b[i + j] === x));

export const receiverKind = (vendor, descriptor) => {
    if (vendor === '24ae' && has(descriptor, [0x85, 0xBB]))
        return 'rapoo';
    if (vendor === '3554' && has(descriptor, [0x06, 0x02, 0xFF]) && has(descriptor, [0x85, 0x13]))
        return 'aula';
    return null;
};
