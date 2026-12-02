# sid-battery — design

## Intenção

Mostrar na barra do topo do GNOME, só no sid, a bateria de cada dispositivo sem fio
(receptor USB 2.4 GHz e bluetooth), com um ícone do tipo do dispositivo, gastando o
mínimo possível. Hoje só a bateria do mouse aparece, e dentro do sid-monitor; a ideia é
ter uma app própria que cresça para teclado, fone e o que mais for conectado.

## Objetivos

- Extensão GNOME independente `sid-battery@sidneyroberto9.github.io` (GNOME 46, Wayland), só no sid.
- Um item por dispositivo: ícone do tipo + porcentagem. Dispositivo ausente não aparece.
- Fontes:
  - **Bluetooth e qualquer coisa que o UPower já conhece** (fone Soundcore Q45, LOGI M240,
    AirPods, QCY, Edifier, DualSense): D-Bus assíncrono do UPower (`EnumerateDevices`,
    `DeviceAdded`/`DeviceRemoved`, um proxy por dispositivo), por eventos, sem polling.
    `UPowerGlib` só para os enums: o `UpClient` faz D-Bus síncrono e travaria o shell.
    Ignora as baterias do próprio notebook (`power-supply = true`) e o DisplayDevice.
  - **Mouse Rapoo `24ae:12xx`**: escuta passiva do hidraw, porte de `rapoo_frame()` do
    `stats.py`. Nunca escreve no receptor.
  - **Teclados AULA no receptor Compx `3554:*`** (F87 Pro agora, F75 WIND depois): o
    hidraw cujo descritor declara o report `0x13` (`85 13`, página `0xFF02`). Escreve
    `13 4A` + 17 zeros + checksum `5D` (20 bytes). A resposta válida é o report `0x13` com
    `byte1 & 0x7F == 0x4A` e checksum (soma dos bytes anteriores, com o ID, & 0xFF) batendo.
    Byte 5 = nível 1–100. Byte 6: `0x01` na bateria, `0x10` no cabo (nível não confiável).
    Pergunta ao achar o receptor e depois a cada 5 min; se não vier resposta em 1 s,
    tenta mais uma vez. Sem resposta, mantém o último valor (teclado dormindo); se nunca
    respondeu, não aparece.
- Plugar e desplugar receptores: eventos `hidraw` do `GUdev`, sem varrer `/dev`.
- Todo I/O é assíncrono e não bloqueia o gnome-shell: o hidraw é aberto como stream
  *pollable* (lido pelo main loop, sem thread), e tudo é cancelado e fechado no `disable()`.

## Aparência

```
🖱 32%   ⌨ 80%   🎧 60%
```

- Ícones simbólicos do tema: `input-mouse-symbolic`, `input-keyboard-symbolic`,
  `audio-headphones-symbolic` (fone/headset), `input-gaming-symbolic` (controle),
  `battery-symbolic` (outros).
- Ordem: mouse, teclado, fone, controle, outros.
- Cores iguais às do sid-monitor: amarelo `#f6d32d` em ≤ 20%, vermelho `#f66151` em ≤ 10%.
- No cabo ou carregando: `⚡` (o AULA no cabo mostra só `⚡`, sem %).
- Fica na área de status da direita, onde o mouse aparece hoje. Sem menu ao clicar.
- Dois teclados AULA em receptores diferentes aparecem como dois `⌨`; o receptor não
  diz qual é qual.

## Não objetivos

- Nada no sid-pc. Nada de menu, notificação de bateria baixa, histórico ou configuração.
- Não lê o AULA pelo cabo nem pelo bluetooth do teclado (o protocolo só vale no 2.4 GHz).

## Restrições

- Sem processo extra e sem polling, exceto a pergunta ao AULA a cada 5 min.
- Acesso ao hidraw por regra udev `uaccess`, que precisa ordenar antes de
  `73-seat-late.rules`. A regra do Rapoo já existe; entra uma nova para `3554`, instalada
  uma vez pelo usuário com sudo.
- No Wayland, o código novo da extensão só carrega depois de logout/login.

## Abordagens consideradas

- **A. Extensão em GJS puro, sem processo ajudante (escolhida).** Custo quase zero.
  Risco: roda dentro do gnome-shell, por isso todo o I/O é assíncrono.
- **B. Extensão + script Python ajudante (como o `stats.py`).** Mais simples e isolada do
  shell, mas mantém um processo Python aberto (~10–15 MB).
- **C. Daemon systemd + ícone AppIndicator.** Descartada: mais pesada e sem ganho.

## Mudanças no sid-monitor

- Sai o mouse: `mouse_loop`, `rapoo_*` e a chave `mouse` do `stats.py`; o bloco `_mouse`
  do `extension.js`; `.sm-mouse` do CSS.
- `70-rapoo-hidraw.rules` vai para o sid-battery (a regra instalada no sid continua igual).

## Arquivos

`~/www/linux/sid-battery/`, em TypeScript (npm, Biome):

- `src/core/` (puro, sem `gi://`, testado no Node): `types.ts`, `frames.ts` (parsers do
  Rapoo e do AULA), `upower.ts` (tipo, conexão e carga vindos do UPower), `view.ts`
  (ordem, linhas e estado do painel).
- `src/extension/`: `extension.ts` (casca fixa que carrega o build mais novo), `main.ts`
  (enable/disable), `devices.ts` (fontes, sem St, roda fora do shell), `indicator.ts`,
  `popover.ts`, `icons.ts`, `stylesheet.base.css`, `metadata.json`, `probe.ts`.
- `data/70-rapoo-hidraw.rules`, `data/70-aula-hidraw.rules`; `tests/core/*.test.ts` e
  `tests/fixtures/` (descritores HID reais).
- `npm run build` gera `dist/src/`. `deploy.sh` instala no sid: `extension.js`,
  `metadata.json` e `stylesheet.css` na raiz da extensão, e o resto do código em
  `build-<epoch>/extension/` e `build-<epoch>/core/`, espelhando `dist/src`.

## Verificação

- `npm test`: parsers do Rapoo e do AULA com os frames reais capturados, mapeamento do
  UPower e modelo da view. `npm run check`: Biome.
- `probe.js` no sid: copiar `dist/src/core` e `dist/src/extension` lado a lado e rodar
  `gjs -m extension/probe.js 10`; lista os dispositivos reais e termina com
  `fd before N after N` (N igual, sem vazar fd).
- `./check-reload.sh`: num GNOME headless no sid, um build novo entra sem logout (`OK`).
- `./deploy.sh`: instala e recarrega (`Recarregada.`). Mudança em `extension.js` ou
  `metadata.json` ainda pede logout/login.

## Fica para quem constrói

Nomes internos, a ordem dos itens dentro de um mesmo tipo e o texto acessível de cada item.

Fontes do protocolo AULA: ushineko/sanshoku#36, RadianceADM/aula-f87-control
`docs/PROTOCOL.md`, PyFlat/Device-Battery-Info#6.
