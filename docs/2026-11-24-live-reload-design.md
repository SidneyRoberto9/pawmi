# sid-battery — atualizar sem logout (design curto)

## Intenção

Hoje toda mudança de JS na extensão só aparece depois de sair e entrar de novo na sessão
Wayland do sid. O objetivo é que `./deploy.sh` deixe o código novo rodando no painel de
verdade na hora.

## Por que não funciona hoje

- O GNOME Shell 46 importa o `extension.js` uma vez por sessão ("Extensions can only be
  imported once", em `extensionSystem.js`).
- O gjs 1.80 guarda cada módulo pelo caminho do arquivo até o processo acabar. Testado no
  sid: importar de novo, mesmo com `?v=2` na URL, devolve o módulo antigo.
- O CSS já recarrega: o shell relê o `stylesheet.css` a cada `enable`.

## Abordagens

1. **Casca fixa + pasta nova por deploy (escolhida).** O `extension.js` vira uma casca
   que, a cada `enable`, importa `build-<epoch>/main.js`. Como cada deploy cria uma pasta
   com caminho novo, o gjs carrega o código novo.
2. Shell aninhado (`gnome-shell --nested --wayland`): bom para testar, mas não atualiza o
   painel real.
3. O teste headless (`~/.cache/sid-battery-headless/run.sh`): idem, sem tela.

## Design

- No repositório, o `extension.js` atual vira `main.js`, com a mesma lógica. A diferença é
  que a classe recebe a `Extension` no construtor, em vez de herdar dela, porque usa
  `metadata.name` e `uuid`. `devices.js` e `frames.js` não mudam.
- O novo `extension.js` é a casca: `async enable()` lista as pastas `build-*` em
  `this.dir`, pega a de nome maior, importa o `main.js` dela pelo URI absoluto e chama
  `enable()`. O `disable()` repassa e solta a referência. O shell aguarda o `enable`
  assíncrono (`await extension.stateObj.enable()`), então não precisa de trava contra
  corrida.
- Na pasta instalada no sid ficam `metadata.json`, `extension.js` e `stylesheet.css` na
  raiz. `main.js`, `devices.js` e `frames.js` ficam em `build-<epoch>/`.
- `deploy.sh` copia a raiz e uma `build-<epoch>/` nova e apaga as `build-*` antigas. Se a
  extensão estiver ativa na sessão do sid, faz `gnome-extensions disable` + `enable`
  (com `DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/1000/bus`). Se estiver desativada,
  não liga.

## Limites

- A primeira troca pede um logout, porque a sessão atual guarda o `extension.js` antigo.
- Mudança na casca ou no `metadata.json` continua pedindo logout.
- Cada recarga deixa o módulo antigo na memória do gnome-shell até o logout. São poucos KB
  por deploy.
- Se um build quebrado falha no `enable`, a extensão fica em ERROR, e o shell 46 ignora
  disable/enable até o logout. O `deploy.sh` lê o estado e avisa.

## Verificação

No headless do sid: instalar com `build-1`, subir o shell, conferir os itens no painel.
Depois copiar uma `build-2` com uma mudança de JS visível (o ícone do mouse trocado),
fazer disable/enable via Eval e conferir que o ícone mudou e que não há `JS ERROR` no log.
