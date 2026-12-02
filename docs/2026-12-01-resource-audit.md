# Auditoria de recursos do sid-battery (2026-12-01)

Este documento registra quanto o sid-battery custa ao gnome-shell, como isso foi medido e quais otimizações foram aplicadas ou deixadas de fora.

## Método

Todas as medições rodaram no `sid`, num GNOME Shell 46 headless isolado, montado do mesmo jeito que o `check-reload.sh`. Cada execução usa um `dbus-run-session` próprio, com os diretórios XDG em `~/.cache/sid-battery-headless`, e sobe `gnome-shell --headless --wayland --no-x11 --virtual-monitor 1280x800`. A extensão `unsafe@test` fica ligada para que o `org.gnome.Shell.Eval` funcione. A sessão gráfica real do usuário não foi tocada, e nenhuma configuração do sistema foi alterada.

Os dispositivos eram reais: o receptor Rapoo (hidraw2), o receptor AULA (hidraw5) e o fone EDIFIER W800BT Plus pelo UPower.

Os scripts ficam em `.superpowers/sdd/2026-12-01-sid-battery-ts-popover/`:

- `measure.sh A|B|C` roda no sid-pc. Ele compila o projeto, instala o build no diretório headless do sid e executa o script remoto.
- `measure-sid.sh` roda no sid. Ele espera 30 s de aquecimento e depois lê do processo gnome-shell, a cada 10 s:
  - o RSS (`VmRSS` em `/proc/<pid>/status`);
  - o tempo de CPU (`utime + stime` em `/proc/<pid>/stat`, em ticks de 10 ms);
  - o número de fds (`/proc/<pid>/fd`);
  - as trocas de contexto voluntárias e involuntárias, somadas em todas as threads (`/proc/<pid>/task/*/status`).
- As saídas brutas estão em `run-A.txt`, `run-B.txt` e `run-C.txt`, na mesma pasta.

As execuções foram estas:

- **A**: shell com o sid-battery desligado, 5 min ocioso.
- **B**: shell com o sid-battery ligado, 5 min ocioso. Na mesma sessão, o popover fica aberto por 2 min via Eval (`menu.open()`) e depois é fechado. Em seguida vêm 20 ciclos de disable/enable via Eval, com `imports.system.gc()` chamado antes de cada leitura.
- **C**: igual à parte do popover da execução B, mas com a otimização aplicada.

### Limites do método

- Não foi possível medir wakeups diretamente. O `powertop` não está instalado, `perf_event_paranoid` vale 4 e o `/sys/kernel/tracing` é negado ao usuário. Nada foi rodado com sudo. As trocas de contexto voluntárias servem de aproximação.
- A e B são processos diferentes, cada um medido uma vez. A diferença de RSS entre eles inclui o ruído de inicialização do shell, que não foi quantificado.
- A resolução da CPU é de 10 ms por tick. Diferenças de poucos ticks em 2 a 5 minutos estão dentro do ruído.

## Números

### Ocioso, popover fechado (5 min)

| | A: desligada | B: ligada | Diferença |
|---|---|---|---|
| CPU | 0,39 s em 301 s (0,130 %) | 0,46 s em 300 s (0,153 %) | +0,07 s a cada 5 min, dentro do ruído |
| RSS (estável) | ~278,2 MB | ~283,3 MB | ~+5 MB (processos diferentes, estimativa) |
| fds | 57 | 60 | +3 |
| Trocas voluntárias | 5,99/s | 6,49/s | +0,5/s |
| Trocas involuntárias | 0,20/s | 0,16/s | nenhuma |

Os 3 fds a mais são esperados: os dois nós hidraw abertos (Rapoo e AULA) e, pela contagem, o socket netlink do GUdev. Essa atribuição é uma estimativa: os fds não foram listados um a um. O próprio processo confirma a diferença: dentro da execução B, desligar a extensão leva os fds de 60 para 57, e religar os devolve a 60.

As trocas de contexto a mais batem com o tráfego dos receptores. Lendo o hidraw2 por 30 s fora do shell, o Rapoo mandou 10 frames, cerca de 0,33 por segundo. Somam-se a isso o tick de 30 s do AULA e o retry de 1 s depois de cada pedido.

### Timers e sinais vivos com o popover fechado

Os valores foram lidos via Eval nos objetos da extensão:

- `popover.tickId = 0`: sem timer de 30 s do popover enquanto ele está fechado.
- O AULA tem um timer de 30 s (`tick`) e nenhum `retry` pendente fora da janela de 1 s depois de cada pedido.
- O Rapoo não tem nenhum timer. Ele vive só da leitura assíncrona pendente.
- Os demais itens foram contados pela leitura do código, não pelo GLib, que não expõe essa lista ao JS:
  - duas leituras assíncronas pendentes, uma por receptor;
  - um handler `uevent` do GUdev;
  - duas assinaturas D-Bus (`DeviceAdded` e `DeviceRemoved`);
  - um `g-properties-changed` por dispositivo UPower que entra na lista;
  - um `open-state-changed` no menu.

O resultado bate com o esperado: um tick de 30 s por receptor AULA e nenhum timer do popover.

### Popover aberto (2 min)

| | B: antes | C: depois da otimização |
|---|---|---|
| CPU com o popover aberto | 0,26 s em 121 s (0,215 %) | 0,22 s em 120 s (0,183 %) |
| Trocas voluntárias | 7,6/s | 6,9/s |
| RSS ao abrir pela primeira vez | +6,1 MB (283,3 → 289,4 MB) | n/d (C abre logo depois do aquecimento) |
| Custo de um `render()` sem mudança, média de 200 chamadas | **2028 µs** (reconstrói 47 atores) | **6,9–8,3 µs** (mesmos atores) |
| RSS depois das 200 chamadas de `render()` | +7,8 MB | ~0 |

- Ao fechar, o `tickId` volta a 0, e `GLib.MainContext.default().find_source_by_id()` confirma que a fonte do tick já não existe, nas duas versões.
- A diferença de CPU entre B e C durante os 2 minutos fica dentro do ruído, porque o tick só roda 4 vezes nesse intervalo. O ganho real aparece no benchmark: cada tick de 30 s com o popover aberto deixa de gastar cerca de 2 ms de CPU. Também deixa de destruir e recriar 47 atores St, cerca de 39 KB de heap que só voltam quando o GC passa.
- O salto de RSS ao abrir pela primeira vez vem do St montar o menu: texturas dos ícones, layouts Pango e estilos. Ele não se repete nas aberturas seguintes.

### 20 ciclos de disable/enable

| | Antes dos ciclos | Desligada depois dos ciclos | Religada |
|---|---|---|---|
| fds | 60 | 57 | 60 |
| RSS (depois do GC) | 297,9 MB | 298,3 MB | 298,4 MB |
| Atores no palco (total) | 2563 | 2486 | 2509 |
| Atores com classe `sid-battery` | 47 | **0** | 8 |

- Nenhum fd vaza. Desligada, a extensão não deixa nenhum ator `sid-battery` no palco. O timer do AULA que existia antes dos ciclos já não existe depois do disable.
- Os 15 atores a mais com a extensão ligada são o `PanelMenu.Button` e o menu do shell, que não carregam a classe da extensão. Depois de religar, só existem os 8 atores do esqueleto do popover, porque as linhas só são montadas quando o popover abre.
- O RSS subiu 0,45 MB em 20 ciclos, cerca de 22 KB por ciclo. O RSS também não cai quando a extensão é desligada, porque o malloc e o heap do GJS não devolvem memória ao sistema. Esse número está no nível do ruído e não indica vazamento. Os indicadores que apontariam vazamento (fds e contagem de atores) estão estáveis.

### Outros números

- O loader lista a própria pasta de forma síncrona em 31 a 49 µs, uma vez por enable.

## Otimizações

### Aplicada

**O popover não reconstrói as linhas quando nada mudou** (`src/extension/popover.ts`).

- O `render()` agora serializa as linhas calculadas (`JSON.stringify(rows)`) e compara com as que estão na tela. Se forem iguais, ele retorna sem tocar nos atores.
- Isso não muda nada visível: as linhas carregam todos os campos que o `rowActor` usa (estado, valor, preenchimento, "visto há", nome e conexão), então linhas iguais produzem atores iguais. O "visto há N min" continua atualizando, porque muda o texto da linha e, com isso, a chave.
- Como efeito colateral bom, uma linha com hover ou uma posição de rolagem não é mais reiniciada a cada 30 s.
- Ganho medido: um `render()` sem mudança caiu de 2028 µs para cerca de 7 µs. Também deixa de criar 47 atores (cerca de 39 KB de lixo) a cada tick de 30 s com o popover aberto.
- Verificação:
  - No shell headless, uma mudança real de porcentagem (via `Devices.set`) ainda reconstrói a linha e mostra o valor novo (`reconstruiu=true valor=50%`).
  - `npm test` passa 16 de 16.
  - `npm run check` não reporta nada.

### Não aplicadas

1. **Atualizar as linhas no lugar em vez de reconstruir.** Depois da otimização acima, as linhas só são reconstruídas quando algo visível muda de fato, o que acontece no máximo a cada poucos minutos. Atualizar no lugar exigiria cerca de 50 linhas a mais para guardar referências de cada ator, e economizaria uns 2 ms por mudança. O ganho não paga a complexidade.
2. **Listagem assíncrona da pasta no loader.** São 31 a 49 µs uma vez por enable. Não há o que ganhar.
3. **Alocações por frame no caminho de leitura do Rapoo.** Cada frame aloca um `GLib.Bytes`, um `Uint8Array`, o resultado do parser e um objeto `Device`. O receptor manda cerca de 0,33 frame por segundo, e o `mergeDevice` já evita o `onChange` quando nada visível muda. A estimativa é bem abaixo de 0,01 ms de CPU por segundo, invisível na medição de CPU ociosa.
4. **Trocar o tick de 30 s do AULA com contador de pulos por um timer de 300 s depois de uma resposta.** Isso evitaria 9 wakeups a cada 5 min (0,03/s). Ficou de fora porque mexe na lógica de pedido e retry, que esta tarefa não deve alterar, e o ganho é pequeno demais para medir.
5. **Reaproveitar um único `GLib.Bytes` do `AULA_REQUEST` em vez de criar um a cada pedido.** É uma alocação de 20 bytes a cada 30 s ou 300 s, sem ganho mensurável.
6. **Trabalho com o popover fechado.** Não há o que cortar. Com o popover fechado, o `Popover.setDevices` só guarda a lista, e o `Indicator.setDevices` só roda quando algo visível muda. O `gicon` vem de cache, e o `St.Icon` ignora um `gicon` igual ao atual.

## Conclusão

Com o popover fechado, o sid-battery custa ao gnome-shell:

- 3 fds;
- cerca de 0,5 troca de contexto por segundo;
- uma CPU que não se distingue do shell sem a extensão (+0,02 ponto percentual, dentro do ruído);
- alguns MB de RSS, estimados em até ~5 MB entre processos.

Os ciclos de disable/enable não vazam fds, atores nem timers. A única otimização com ganho claro, que é não reconstruir as linhas sem mudança, foi aplicada.
