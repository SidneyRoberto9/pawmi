# DESIGN.md · pawmi

> Se este arquivo e o código discordarem, o código vale até a pessoa decidir. Anote o conflito em Perguntas abertas.

## Produto
Extensão do GNOME Shell (46, Wayland), só no sid, que mostra a bateria dos periféricos sem fio:
mouse Rapoo e teclados AULA pelo receptor 2.4 GHz (hidraw), e tudo que o UPower conhece
(fones, caixinhas de som, controles, mouses Bluetooth).
Hoje são vários itens soltos na barra (ícone + %). Novo desenho: **um único ícone na barra**; ao
clicar abre um popover com uma linha por periférico: ícone do tipo exato do periférico, nome,
tipo de conexão e porcentagem.
Trabalho principal: saber num relance quem está acabando e quem está carregando.

## Público e voz
Um usuário técnico (o dono), no próprio desktop. Rótulos em pt-BR, curtos e diretos, como no
sid-mixer. Termos técnicos mantidos (Bluetooth, 2.4 GHz, USB).

## Clima
Palavras: escuro, preciso, de terminal — o mesmo do sid-mixer; os dois popovers devem parecer
da mesma família.
Nunca como: cor por seção, ícones genéricos (fone para caixinha de som, bateria para tudo),
skeuomorfismo de bateria (pilha 3D, brilho), texto pequeno, sair da paleta do sid-mixer.

## Marca
Fonte do design system: tokens do sid-mixer (`../sid-mixer/src/tokens.json`, espelhados no canvas
Doop `VMfOKaN7Bp`). Nenhuma cor nova fora dessa lista. Regra 60-30-10:
- 60% fundo: `#0F1011` (ground), `#16171A` (surface).
- 30% estrutura: `#1F2125` (surface-2), `#2B2E33` (linhas), `#A2A6AD` (texto secundário), `#6C7179` (texto apagado), `#E8E9EB` (tinta).
- 10% acento: `#A970FF` só em estado ativo (carregando, foco, ação primária); `#2A2142` como fundo suave.
- Nível da bateria usa as cores do medidor do mixer, com o mesmo significado: `#5FC98A` ok,
  `#E6D05C` aviso (≤ 20%), `#EE6A5F` perigo (≤ 10%). Substitui o amarelo/vermelho do GNOME
  (`#f6d32d`, `#f66151`) usados hoje.
- JetBrains Mono em tudo, pesos 400 e 600. Raios 6px controles, 12px popover/cartões, 3px barras.
  Espaçamento 4/8/12/16/24/32.

## Referências
- Popover do sid-mixer (print do usuário, 2026-12-01) — pegar: cabeçalho com título mono, seções
  com rótulo minúsculo ("barramentos"), linha = ícone à esquerda + nome + detalhe em cinza, valor à
  direita, barra fina embaixo, rodapé com resumo ("4 fontes · 1 tocando"); evitar: nada a mudar
  na linguagem, só no conteúdo.

## Restrições
- Superfície: popover da barra do GNOME (~400px de largura, como o do sid-mixer). Sem janela.
- Ícone do periférico tem que bater com o tipo real. Tipos do UPower a cobrir: mouse, teclado,
  headset (fone com microfone), fone de ouvido, caixinha de som, controle de jogo, celular,
  tablet, caneta, touchpad, outro (`src/core/upower.ts`, a partir de `kind_to_string` do UPower).
- Conexão: receptor 2.4 GHz (hidraw Rapoo/AULA e `hidpp_battery` da Logitech), Bluetooth (UPower, caminho bluez ou MAC no NativePath), USB/cabo.
- Conteúdo dinâmico: 0, 1 e ~8 dispositivos; nomes longos (ex.: "Soundcore Life Q45 Wireless").
- Estados por linha: normal, baixo (≤ 20%), crítico (≤ 10%), carregando, carga completa, no cabo
  sem % (AULA no cabo), porcentagem desconhecida (Rapoo `7F` carregando), último valor conhecido
  de um teclado dormindo.
- Tema escuro só. Contraste WCAG AA na tinta e no texto secundário. Controles alcançáveis pelo teclado.
- Movimento só em mudança de estado.

## Registro de decisões
- 2026-12-01 — Um ícone só na barra + popover por clique — pedido do usuário; substitui os vários itens soltos.
- 2026-12-01 — Paleta, fonte e raios iguais aos do sid-mixer, sem cor nova — pedido do usuário.
- 2026-12-01 — Ícone da barra muda de cor pelo pior dispositivo: tinta normal, `#E6D05C` se algum ≤ 20%, `#EE6A5F` se algum ≤ 10%, acento se o único destaque é carregar. Sem % ao lado.
- 2026-12-01 — Sem nenhum dispositivo o ícone some da barra (como hoje); não há estado vazio no popover.
- 2026-12-01 — Design no Doop em canvas próprio do sid-battery, com os tokens copiados do sid-mixer.
- 2026-12-01 — Canvas Doop `Mj1Tmb-fT6` (sid-battery · Bateria dos periféricos): tokens copiados do sid-mixer; componentes DeviceIcon, Connection, BatteryRow, BatteryPanelIcon, TopBar, Popover. Telas 1.1 padrão, 1.2 um periférico, 1.3 muitos e nomes longos, 1.4 folha de estados da linha (+ tipos e conexões), 1.5 folha do ícone do painel.
- 2026-12-01 — Linha do popover: ícone do tipo em quadrado 36px surface-2, nome (corta com …), conexão com ícone (nunca corta), valor à direita, barra de 4px embaixo. O trilho fica sempre, para a altura da linha não mudar entre estados.
- 2026-12-01 — Estados da linha: normal verde, baixo amarelo (≤ 20%), crítico vermelho (≤ 10%), carregando roxo com raio, 100% no carregador verde com tomada, no cabo cinza com tomada e sem preenchimento, carregando sem % roxo com raio, valor antigo em ink-dim com "· visto há X" (não ink-faint, que não passa AA).
- 2026-12-01 — Ícone do painel: bateria Lucide; crítico usa battery-warning, baixo battery-low, carregando battery-charging, normal battery-medium. Prioridade crítico › baixo › carregando › normal.
- 2026-12-01 — Popover rola acima de 7 linhas e corta a 8ª pela metade como pista; título e rodapé fixos. Rodapé só com resumo ("5 periféricos · 1 carregando · 2 baixos"), sem ação.
- 2026-12-01 — Ordem: mouse, teclado, headset, fone, caixinha, controle, celular, tablet, caneta, touchpad, outro.
- 2026-12-01 — Código reorganizado como o sid-mixer: TypeScript, Biome, `src/core` puro testado no node e `src/extension` em GJS; o deploy manda `build-<epoch>/extension` e `build-<epoch>/core` lado a lado.
- 2026-12-01 — Leitura repetida do Rapoo/AULA só atualiza o horário (`seenAt`) sem redesenhar; o popover pula a reconstrução quando as linhas não mudaram (auditoria em `docs/2026-12-01-resource-audit.md`).
- 2026-12-02 — Nome do app: Pawmi (antes sid-battery), seguindo a linha de nomes de Pokémon do autor; UUID pawmi@sidneyroberto9.github.io.

## Perguntas abertas
- Rodapé do popover: só resumo (suposto). Uma ação como "Configurações Bluetooth" entra se for pedida.
- Dois teclados AULA em receptores diferentes aparecem iguais ("AULA"); o receptor não diz o modelo. Nome por receptor configurável, ou sufixo?
- Um periférico do UPower com 0% e estado desconhecido deixa o ícone do painel vermelho (mesmo mapeamento do código antigo). Ignorar 0% com estado desconhecido?
