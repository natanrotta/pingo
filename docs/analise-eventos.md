# Eventos do Pingo · diagnóstico e proposta de arquitetura

Base de referência em `develop`, commit `fa06a4ed7aacc75cd5cd72216747a0ef90b965c0`. A revisão começou em `d250f26b`. O avanço alterou apenas a web, reavaliada na versão nova. Esta é uma análise de código e de ensaios locais. Nenhuma alteração de execução, migração ou configuração foi aplicada ao produto. Não foram consultados dados de produção.

**Recomendação.** Manter PostgreSQL e pg-boss. Primeiro, garantir que cada entrega saia da fila ativa com um resultado explícito, inclusive diante de queda, expiração e reenvio. Depois, expor o mesmo histórico operacional para conta, dispositivo e agente. Medir a capacidade com tráfego representativo antes de aumentar a concorrência ou separar processos.

**Achado principal.** Mesmo configurando três tentativas, consegui simular quatro envios do mesmo evento. A reserva incrementa o contador antes do POST e o limite só é testado quando uma falha HTTP retorna. Perder o resultado permite reservar de novo. Mudar apenas a variável de ambiente deixa essa janela aberta.

**Para investigar agora**, usar a [consulta de fila por conta](fila-eventos-conta.sql). Os [nove ensaios reproduzíveis](ensaios-eventos.md) documentam os comportamentos observados. A [análise anterior de agentes](eventos-e-execucoes-de-agentes.md) detalha o catálogo e os contratos desse consumidor.

## 1. Por que hoje é difícil responder “foi processado?”

| Pergunta | Evidência disponível | Limite da conclusão |
|---|---|---|
| O fato foi gravado? | `account_event` ou `device_event` | Um mesmo acontecimento pode alimentar os dois fluxos. A entrada pode falhar antes desse ponto. |
| Foi distribuído? | Conta com `seq` atribuída ou dispositivo com `relayed_seq >= seq` | O cursor também avança sem destinatário. Filtros, duplicatas lógicas, tipos desconhecidos e agrupamentos por lote têm efeitos diferentes. |
| Ainda deve algo a alguém? | `webhook_delivery` por destino e `agent_work` por agente e assunto | `PENDING` pode significar pronta, atrás de outra, pausada, em envio ou esperando retry. |
| O receptor aceitou? | `DELIVERED` e tentativa `accepted` com 2xx | Não há prova de processamento de negócio no receptor. Uma interrupção pode deixar o resultado desconhecido. |
| O agente terminou? | `confirmed_at` por `work_done`, ações por `work_id` quando informado | `done` pode ser só aceite HTTP. A confirmação é declarada pelo consumidor. Uma ação pode falhar mesmo se o agente confirmou o trabalho. |
| A infraestrutura está saudável? | `pgboss.queue_stats`, logs de jobs, idade das pendências | Um job concluído pode ter apenas reagendado o trabalho ou encerrado várias entregas com falha. |

Exemplo possível para um único fato. O webhook A aceitou, B está na tentativa 2 de 3 e o agente C recebeu sem confirmar. Mostrar **1 de 2 webhooks aceitou · 1 retry · 1 agente aguardando confirmação** preserva a informação de cada destino. Um contador global de “processados” esconderia a pendência.

## 2. Fluxos confirmados na base

```mermaid
flowchart TD
  P["Dashboard, API, MCP, canais e jobs"] --> T["Transação de negócio"]
  T --> A[("account_event")]
  T --> D[("device_event + stream")]
  D -->|trigger de mensagens elegíveis| A
  A -->|NOTIFY ou varredura| R["event-relay por conta"]
  R -->|numera| F["events_list"]
  R -->|individual ou lote| H[("webhook_delivery")]
  R --> W[("agent_work + vínculos")]
  K["Decisão de aprovação elegível"] -->|trigger transacional| W
  D --> G["get_updates"]
  D -->|NOTIFY ou retomada| V["webhook-relay por dispositivo"]
  V --> H
  W -->|agent-dispatch| H
  H --> E["event-deliver ou webhook-deliver"]
  E -->|POST assinado| X["Receptor"]
  W -->|work_next| X
  X -->|work_done do agente| W
  H --> J[("delivery_attempt")]
  W -->|pull| J
  T -.-> L["live_events e SSE do painel"]
```

- **Conta.** [Escrita transacional](../apps/api/src/core/database/append-account-event.ts#L18) em blocos de até mil, além de SQL e triggers. `ordinal` ordena os registros visíveis. Após o commit o [relay](../apps/api/src/modules/webhooks/application/use-case/account-webhooks/relay-account-events.use-case.ts#L57) atribui `seq` por conta. A atualização condicional de `last_seq`, as entregas, os trabalhos e os lotes ficam na [mesma transação](../apps/api/src/modules/webhooks/infrastructure/repository/prisma-account-event-relay.repository.ts#L151). Os jobs seguintes são solicitados depois. O histórico comercial pode aparecer antes da publicação pelo cursor.
- **Dispositivo.** [API](../apps/api/src/core/database/append-device-event.ts#L14) e [conector Go](../apps/connector/internal/db/events.go#L22) incrementam o stream sob lock na transação. O [relay](../apps/api/src/modules/webhooks/application/use-case/webhooks/relay-events.use-case.ts#L90) monta o corpo conforme o hook, consulta contexto atual e grava entregas junto ao avanço do cursor. Nem todo evento vira webhook. Mensagens também geram fatos de conta por [trigger](../apps/api/prisma/migrations/20270205000000_chat_events/migration.sql).
- **Agentes.** O [agrupador](../apps/api/src/modules/webhooks/application/service/agent-gatherer.ts) combina módulos, escuta, atribuição e assunto. A audiência pode mudar entre o fato e o relay. Há espera padrão de 15 s e teto de 60 s para o agrupamento comum, casos rápidos de 2 s e lote com regra própria. Por padrão são cinco assuntos comuns em paralelo por agente, com freio de dez por assunto/hora e faixa ampliada para conversas. Decisões têm exceções e [criação transacional própria](../apps/api/prisma/migrations/20270213000000_agent_decision_outbox/migration.sql). O [envio](../apps/api/src/modules/ai-actions/infrastructure/repository/prisma-agent-works.repository.ts#L619) confere a versão por contagem de eventos. Há reconciliação de `sending` após 60 s, até mil casos por varredura.
- **Tempo real.** [SSE](../apps/api/src/modules/events/infrastructure/controller/live-events.controller.ts#L26) sinaliza mudanças ao painel, com reconexão e ressincronização. A consulta persistida deve reconstruir a tela após desconexão. A API inicia os [workers no processo HTTP](../apps/api/src/core/service/background/background-jobs.ts#L38). Redis não participa da persistência dessas filas.

### Filas e limites por processo

| Fila | Unidade de trabalho | Concorrência e recuperação |
|---|---|---|
| `event-relay` | Conta | 4 workers, até 10 × 200 fatos por rodada |
| `event-deliver` | Webhook de conta ou agente + assunto | 32 workers compartilhados, até 10 s por rodada, limite conferido entre envios |
| `event-sweep` | Contas e filas de entrega | A cada minuto, até 10 mil por categoria |
| `webhook-relay` | Dispositivo | 4 workers, até 10 × 100 eventos |
| `webhook-deliver` | Dispositivo + hook | 32 workers. Retomada dos dois fluxos de dispositivo ao iniciar ou reconectar, até 10 mil por categoria |
| `agent-dispatch`, `agent-work-sweep` | Agente e trabalhos | 8 despachantes, até 100 candidatos por leitura. Varredura por minuto |
| `ai-action-webhook` | Resposta de decisão | 4 workers para solicitar o enfileiramento. POST usa a fila de entregas |

Fontes dos limites em [conta](../apps/api/src/modules/webhooks/infrastructure/job/account-events.job.ts#L21), [dispositivo](../apps/api/src/modules/webhooks/infrastructure/job/webhook.job.ts#L22), [agentes](../apps/api/src/modules/ai-actions/infrastructure/job/agent-works.job.ts#L14), [decisões](../apps/api/src/modules/ai-actions/infrastructure/job/action-webhook.job.ts#L12) e [pg-boss](../apps/api/src/core/provider/queue/pg-boss-job-queue.ts#L12). A política `stately` limita jobs concorrentes por chave. O agrupamento por conta depende de `accountId` no job. [Jobs de dispositivo](../apps/api/src/modules/webhooks/infrastructure/provider/job-webhook-queue.provider.ts#L22) não o carregam. Uma conta com muitos dispositivos pode ocupar capacidade sem esse limite.

A ordem vale dentro da fila lógica entre pendências existentes. Uma primeira entrega com retry futuro segura as seguintes. Reenvios manuais e resumos de lote podem chegar depois de sequências maiores. Não há ordem global entre conta, dispositivo, agente ou URLs.

## 3. Riscos priorizados

### P0 · Corrigir antes de prometer integridade e três tentativas

| Falha | Evidência e consequência | Mudança recomendada |
|---|---|---|
| Quarta reserva após três interrupções | Reproduzido. [claimNext](../apps/api/src/modules/webhooks/infrastructure/repository/prisma-webhook-deliveries.repository.ts#L232) não limita o contador. [LineDeliverer](../apps/api/src/modules/webhooks/application/service/line-deliverer.ts#L77) só consulta o máximo no retorno negativo. | Tornar o teto parte da reserva atômica e encerrar a última reserva vencida sem outro POST. |
| Limpeza durante o envio | Reproduzido com entrega de oito dias reservada. [purge](../apps/api/src/modules/webhooks/infrastructure/repository/prisma-webhook-deliveries.repository.ts#L417) apagou a linha e a persistência do 200 retornou falso. Auditoria registrou `interrupted` e `expired` para a mesma tentativa. | Impedir novas reservas perto do fim do prazo, respeitar reservas ativas, encerrar pendências explicitamente e eliminar o corpo no prazo definido. |
| Evento inválido bloqueia a conta | Reproduzido com JSON escalar injetado no banco. O [leitor](../apps/api/src/modules/activity/domain/value-object/event-reader.ts#L15) faz `in` sobre o payload. Duas passagens falharam e o fato válido seguinte ficou sem sequência. Tipo futuro foi numerado sem entrega. | Validar contrato na escrita e antes da distribuição. Quarentena individual auditada para formato inválido ou versão incompatível. Preservar o cursor e liberar a próxima linha. |
| Avanço do cursor com fato ausente | Simulei exclusão entre seleção e [numeração](../apps/api/src/modules/webhooks/infrastructure/repository/prisma-account-event-relay.repository.ts#L169). Resultado com um cursor avançado, uma entrega e zero fatos. É uma janela possível na limpeza de fatos temporários. | Exigir `seq IS NULL` e conferir os IDs atualizados com `RETURNING`. Divergência desfaz toda a transação, relê e gera alerta. Coordenar a limpeza com o relay. |
| Dispositivo sem novo despertar | Por inspeção. Falha ao enfileirar após commit pode ficar apenas no log. O [catchUp](../apps/api/src/modules/webhooks/infrastructure/job/webhook.job.ts#L110) depende de início ou reconexão. | Varredura periódica independente, incluindo streams atrasados e hooks devidos. Paginar com desempate, limitar concorrência e continuar após falha individual. |

### P1 · Evitar estados divergentes e perda de contexto

- **Pausa perdida.** Simulei falha em [recordDead](../apps/api/src/modules/webhooks/application/use-case/account-webhooks/deliver-account-webhooks.use-case.ts#L84) após persistir um 410. A entrega ficou `DEAD`, a próxima foi enviada e a assinatura seguiu aberta. Gravar resultado, contador e pausa de conta atomicamente. Para agente, reconciliar também os efeitos pendentes após o encerramento. Notificações administrativas devem ser idempotentes.
- **Lote atrasado.** Um lote já vencido aguardou 2.000 eventos sem relação até o relay ler uma página curta. O [fechamento](../apps/api/src/modules/webhooks/application/use-case/account-webhooks/relay-account-events.use-case.ts#L118) pode ser adiado indefinidamente sob fluxo contínuo. Preferir conclusão explícita do produtor com total ou marcador final. Até lá, fechar por lote com verificação de pendências daquele lote e limite de espera observável. Evitar reler todos os lotes e contar por webhook sem limite.
- **Entrada incompleta.** WhatsApp oficial e Instagram tentam aplicar antes de responder. Itens sem referência podem seguir para [RetryLater](../apps/api/src/shared/util/retry-later.ts), em memória, com atrasos de 1, 5 e 30 s e máximo de 5.000 em espera por instância. Reinício perde essa espera. [E-mail](../apps/api/src/modules/email-marketing/application/use-case/webhook/receive-email-webhook.use-case.ts#L105) pode registrar ignorado após 3 s sem destinatário conhecido. Persistir dependências relevantes em uma caixa de entrada deduplicada antes do aceite, com motivo explícito para ignorados. Para [leads](../apps/api/src/modules/pipeline/application/use-case/webhooks/receive-pipeline-webhook.use-case.ts#L41), distinguir nova submissão de repetição por chave do emissor quando disponível. Reutilizar um contato não deduplica uma submissão.
- **Mudança de destino.** [Alterar URL de conta](../apps/api/src/modules/webhooks/infrastructure/repository/prisma-account-webhooks.repository.ts#L106) troca segredo, reinicia tentativas pendentes e pode encaminhar dados antigos ao novo destino. A retomada altera a janela de escuta. Versionar configuração, registrar operador e tornar explícito o destino do backlog. Revogação tem precedência. Não zerar tentativas automaticamente na troca. A mesma verificação deve cobrir agente e dispositivo.
- **Pós-retenção.** O [trigger de auditoria](../apps/api/prisma/migrations/20270213000001_delivery_audit/migration.sql) registra perdas em vários caminhos, mas depende de conseguir resolver a conta ao remover a linha. Exclusão em cascata do destino pode deixar lacunas. Preservar identificação mínima antes da exclusão autorizada. Um reenvio perto do sétimo dia também pode perder o corpo logo depois.

## 4. Política proposta de três tentativas

Assumo **três tentativas totais por entrega e ciclo**, incluindo a primeira, com remoção da fila ativa ao esgotar. A decisão preserva rastreabilidade e permite distinguir desistência de perda. Apagar imediatamente o histórico impediria explicar o resultado e deduplicar reenvios. A regra abrange webhooks de conta, dispositivo e agente. Proponho o mesmo teto para retiradas do agente, com contador persistido compartilhado quando o mesmo trabalho alternar entre push e pull.

| Camada | Como funciona hoje | Decisão proposta |
|---|---|---|
| Job pg-boss | `retryLimit=3` admite a execução inicial e até três repetições. [runOrAskAgain](../apps/api/src/core/provider/queue/run-or-ask-again.ts) pode pedir novo job em 60 s e retornar sucesso ao pg-boss. | Separar recuperação da infraestrutura da contagem de envios. Job reexecutado deve consultar o estado persistido. Registrar reagendamento como resultado da rodada. |
| HTTP | [Padrões](../apps/api/src/core/config/schema/whatsapp.schema.ts#L39) de 8 tentativas, 5 s por requisição, espera exponencial de base 10 s com variação de 80–100%, `Retry-After` limitado a 1 h. Reserva de 35 s no padrão. | Manter inicialmente os intervalos atuais de 8–10 s e 16–20 s para isolar o efeito do novo teto. O alvo geral da [política operacional](operating-policy.md) é 30/60/120 s. Se adotado para eventos, cabem só 30 e 60 s. Medir o impacto nos destinos lentos e em falhas transitórias. |
| Retirada pelo agente | [MAX_TAKES=8](../apps/api/src/modules/ai-actions/infrastructure/repository/prisma-agent-works.repository.ts#L57), reserva de 10 min via `work_next`. Expiração devolve à fila até o teto. | Máximo de três reservas. Confirmar com `work_done` e aceitar confirmação tardia idempotente sem reabrir envios. |
| Push com confirmação | 2xx com confirmação exigida aguarda até 30 min. Sem confirmação vira `no_answer`. Sem exigência, 2xx pode encerrar como `done`. | Preservar a diferença. Não reenviar automaticamente um POST já aceito porque falta confirmação. |
| Destino inteiro | Pausa automática de conta ou agente em 410 ou 20 entregas terminais consecutivas. No agente, a pausa pode descartar outros trabalhos. | Conservar como proteção separada. A terceira tentativa de uma entrega encerra aquele item. Exibir a consequência de pausar o destino. |

### Transições a implementar

1. Persistir por entrega a política aplicada, `cycleId`, limite e contador. Preservar `eventId` lógico. Contar **reservas com autorização para enviar**, pois uma queda entre banco e rede impede saber quantos POSTs saíram. Uma reserva perdida antes do POST também consome orçamento. Guardar uma tentativa por reserva, com chave única por entrega, ciclo e número.
2. Em transação curta, bloquear a primeira pendência da fila, conferir elegibilidade, versão do destino, prazo, reserva e contador. Se outra execução já a possui, aguardar. Não pular a primeira para enviar a segunda. Se a última reserva expirou com limite atingido, persistir resultado incerto e retirar da fila. Apenas adicionar `attempts < 3` ao filtro deixaria a primeira travada.
3. Reservar e confirmar a transação antes de chamar o receptor. Revalidar o prazo antes do envio. Impor prazo total incluindo DNS, preparação e persistência. Conservar a proteção [contra retorno de reserva antiga](../apps/api/src/modules/webhooks/infrastructure/repository/prisma-webhook-deliveries.repository.ts#L362) com `claim_id`, ciclo e versão. Registrar recusas de gravação tardia.
4. **2xx** encerra o transporte. **408, 429, 5xx e falhas transitórias** permitem nova tentativa dentro do orçamento, respeitando `Retry-After` e retenção. Conservar as exceções atuais de 401/403 somente em conta e agente para rotação de segredo. **410, URL bloqueada por regra permanente, corpo ilegível e outros erros definitivos** encerram antes de três. Sem URL de agente, preservar a possibilidade de retirada quando aplicável. Ver [classificação HTTP](../apps/api/src/modules/webhooks/infrastructure/provider/http-webhook-sender.ts#L43).
5. Após falha conhecida na terceira, marcar `DEAD` com motivo de esgotamento. Após resposta perdida, registrar `resultado desconhecido` separadamente. Deduplicar no receptor por conta, destino e ID lógico, com gravação durável antes do 2xx. Quando o consumidor não suportar idempotência, reconciliar resultados ambíguos antes de repetir. A infraestrutura sozinha não garante efeito externo único.
6. Liberar a próxima entrega se o destino seguir habilitado. Falha permanente individual ou quarentena não pode manter a conta travada. Erro sistêmico de banco deve suspender a rodada e alertar, preservando os fatos. Não descartar o log após três falhas de infraestrutura.
7. Reenvio manual autorizado cria novo ciclo auditado com motivo e operador. Manter o ID lógico e congelar a operação contra clique duplicado. Confirmar quantidade, destino atual, risco de repetição e disponibilidade do corpo. Impor lote limitado e retomar por cursor. Hoje [reenviar todas](../apps/api/src/modules/webhooks/infrastructure/repository/prisma-webhook-deliveries.repository.ts#L117) reinicia todas as falhas de uma vez, inclusive as ausentes da primeira página.

## 5. Contratos, integridade e retenção

O catálogo compilado contém [50 tipos de conta, 29 no histórico padrão](../packages/shared-types/src/account-events.ts#L54), [43 opções de escuta de agentes](../packages/shared-types/src/agent-queue.ts#L21), [10 tipos de dispositivo](../packages/shared-types/src/events.ts#L14) e 11 avisos ao vivo. São conjuntos com finalidades diferentes.

| Saída atual | Identidade e contrato | Como acompanhar |
|---|---|---|
| Conta e [events_list](../apps/api/src/modules/public-api/application/service/events-tools.service.ts#L24) | `eventId, type, seq, timestamp, actor, source, data`. Em `chat.started` o ID lógico pode ser o `batchId` compartilhado entre negócios. | Persistir cursor após processar a página. Usar `after: 0` para o início disponível e os mesmos filtros. Sem `after`, vêm os mais recentes. Um salto de sequência pode ser legítimo. |
| Resumo de operação em massa | `batch.completed`, ID `batchId:lastSeq`, contagens filtradas por assinatura. | Buscar detalhes por lote. Não mover o cursor incremental para a sequência do resumo sem consumir as páginas intermediárias. |
| Dispositivo | `evt_<deviceId>_<seq>`, tipo, dispositivo, sequência, horário e dados do hook. Pode incluir prévia da mensagem. | [get_updates](../apps/api/src/modules/events/application/use-case/events/get-device-updates.use-case.ts#L50) informa `gap`. Um cursor perdido exige ressincronização. |
| Agente | [agent.work](../apps/api/src/modules/ai-actions/application/service/agent-work-messages.ts#L70) usa `workId` como ID externo, até 50 fatos e `moreEvents`. Decisão usa `actionId:decided` no push e tem `workId` distinto. | Usar `work_events` paginado, `workId` nas ferramentas e `work_done`. Rastrear também `ai_action`. Uma decisão pode não ter vínculo em `agent_work_event`. |

**Evolução compatível.** Manter os envelopes públicos atuais. No registro interno, distinguir ID do fato, ID lógico, conta, tipo, versão do esquema, instante do fato, gravação, publicação, origem, ator e assunto. Adicionar IDs de correlação, causa e operação do produtor quando disponíveis. Para fatos de conta derivados do dispositivo, gravar a referência de origem. Para resumos, persistir a faixa e os critérios usados. Não reconstruir vínculos históricos por proximidade de horário.

- Validar esquema por tipo no produtor e no consumidor, incluindo gravações SQL e Go. Começar com verificação de JSON objeto e validação em modo de observação. Projetar campos permitidos explicitamente. Hoje [toEventMessage](../apps/api/src/modules/activity/domain/value-object/event-message.ts#L38) espalha o payload sobre o assunto, o que pode sobrescrever IDs se o produtor publicar campos inesperados. Testar paridade do catálogo, exemplos, leitores e filtro de módulos.
- Registrar na transação de publicação o instante, a versão da regra, contagens de destinos e a disposição do fato, como roteado, agrupado, sem assinatura, filtrado, duplicata lógica ou em quarentena. Para decisões por destino, guardar identificadores mínimos e motivo quando necessário. Evitar multiplicar registros por toda assinatura que não escuta o tipo. Não inferir “sem destino” no legado pela ausência de entrega após a limpeza.
- O [feed de conta](../apps/api/src/modules/activity/infrastructure/repository/prisma-account-event-feed.repository.ts#L119) não oferece o mesmo `gap` do dispositivo. A retenção é seletiva. Um mínimo global de sequência não detecta lacunas internas. Manter marco de expiração por conta e categoria, sinalizar cobertura incompleta conforme o filtro e especificar recuperação por snapshot. A quarentena corrigida precisa de republicação explícita em nova posição, com referência ao original.
- A [limpeza diária](../apps/api/src/core/service/background/daily.ts#L96) usa 7 dias para eventos de dispositivo e entregas a partir da criação. Para `chat.message*` e `email.*` da conta são 30 dias. Tentativas têm 30 dias próprios. Eventos comerciais seguem política distinta. Vínculos podem desaparecer por cascata. Trabalhos de agente com prazo vencido há sete dias podem ser descartados. Manter metadados mínimos dos resultados, expirar o conteúdo temporário e sinalizar indisponibilidade de reenvio. Não prolongar o prazo silenciosamente a cada retry.

## 6. Volume e capacidade

### Medições locais

PostgreSQL 17 descartável com migrações aplicadas, Node 26.13.0 e pg-boss 12.41.0. Passaram **1.198 testes da API em 148 arquivos, 169 da web em 15 arquivos e 77 testes de banco do conector Go**. São conjuntos selecionados, incluindo testes de concorrência, reinício e duas instâncias de pg-boss. Os testes web usam jsdom, com avisos de interpretação de CSS. Não foi feita inspeção visual em navegador.

Executei ainda três rodadas de nove [ensaios](ensaios-eventos.md) e validei o roteiro em outro banco novo. Cada rodada de volume gravou 3.000 fatos `deal.won` em três transações para uma conta com cinco assinaturas. Verifiquei 15.000 pares destino/evento distintos, sequência final 3.000 e todos os 3.000 envios em ordem **de um destino**, com 3.000 registros de aceite. As outras quatro filas foram verificadas na criação das entregas.

| Etapa em segundos | Rodada 1 | Rodada 2 | Rodada 3 |
|---|---:|---:|---:|
| Gravação de 3.000 fatos | 0,412 | 0,427 | 0,420 |
| Distribuição em 15.000 entregas, duas rodadas do relay | 1,737 | 1,801 | 1,818 |
| Drenagem de 3.000 entregas em uma fila com resposta imediata simulada | 11,257 | 10,127 | 10,294 |

Os tempos medem chamadas diretas aos casos de uso, com PostgreSQL real e agendador e HTTP simulados. Não incluem fila efetiva do pg-boss, DNS, TLS, latência externa ou tráfego concorrente de produto. São uma referência para regressão local. Capacidade sustentável de produção continua sem medição.

### Onde a fila cresce

- **Uma URL lenta domina sua própria fila.** Com 200 ms por POST, uma linha serial tem teto ideal de 5 envios/s, antes de SQL e retries. A 20 entradas/s, acumula pelo menos 900/min. Mesmo com 32 workers, 3.000 envios nessa linha levam no mínimo dez minutos. Com três timeouts de 5 s e as duas esperas padrão, a primeira entrega ocupa a frente por cerca de 39–45 s, além de agendamento, DNS e banco. Um `Retry-After` pode alongar cada espera até 1 h.
- **Dimensionar por destino.** Entregas/s equivalem à soma dos fatos elegíveis por assinatura, resumos, trabalhos push e hooks de dispositivo. Multiplicar pelas tentativas médias para estimar reservas/s. Medir separadamente operações em massa e agrupamento. Drenagem após pico exige saída maior que entrada. Tempo estimado = pendências ÷ (saída − entrada), na mesma unidade e fila.
- **Banco e processo.** Dois grupos de 32 entregadores compartilham o processo com HTTP, outros jobs e [pool Prisma padrão de 20](../apps/api/src/core/config/schema/database.schema.ts#L7). O pg-boss usa pool próprio de 4. Concorrência configurada não equivale a conexões ocupadas. Medir espera por conexão, CPU, locks, atraso do loop, WAL, autovacuum, tamanho de tabelas e índices. A 100 entregas/s constantes seriam 60,48 milhões de entregas em sete dias e pelo menos 259,2 milhões de tentativas em 30 dias se todas tivessem uma reserva. É um cenário hipotético.
- **Custo crescente.** [listListening e findById](../apps/api/src/modules/webhooks/infrastructure/repository/prisma-account-webhooks.repository.ts#L53) incluem contagem de falhas até no caminho de envio. Separar leitura operacional da contagem da tela. Medir planos para a primeira pendência, varreduras e auditoria por conta. Usar paginação determinística em [pending](../apps/api/src/modules/webhooks/infrastructure/repository/prisma-account-event-relay.repository.ts#L20). Limites de 10 mil sem rotação e enfileiramento sequencial podem atrasar outras contas. Avaliar índices parciais, agregados por minuto e particionamento temporal com medições.
- **Sequências.** `last_seq`, `seq` e `event_seq` usam inteiros de 32 bits nos streams relevantes. A 100 fatos/s constantes em uma única conta, partindo de zero, o limite positivo chega em cerca de 249 dias. Monitorar margem por stream. Planejar migração coordenada para bigint, inclusive casts SQL, cursores, Go e serialização JSON antes de atingir o limite.

### Teste necessário para declarar capacidade

Medir sete dias representativos de entradas, tamanho, destinos por fato, picos por minuto, p95/p99 de resposta e concentração por conta. Em ambiente equivalente, executar 30 min no pico observado, 15 min a 2×, rajada de 5× por 1 min, retorno à carga normal e teste sustentado de 24 h com tabelas envelhecidas. Usar pg-boss real, receptores controlados e idempotentes, várias contas e uma conta dominante. Injetar 429, 5xx, timeout, perda de conexão, desligamento durante POST, perda de NOTIFY, 10.001 filas, troca de URL, retenção e lote sob fluxo contínuo. Comparar com e sem tráfego HTTP da aplicação.

Para aprovar a mudança, exigir que toda saída da fila tenha motivo registrado. Nenhum ciclo pode ter uma quarta reserva. Nenhum teste deve apresentar acesso entre contas ou efeito repetido no receptor idempotente. Usar como alvos iniciais, com base na [política interna](operating-policy.md), p95 da espera elegível prioritária até 5 s, leituras até 300 ms, escritas até 500 ms, 5xx da API abaixo de 0,5% e falhas permanentes de jobs abaixo de 1%. Medir separadamente o atraso deliberado. A fila deve voltar ao patamar inicial no prazo calculado com a vazão livre medida, sem degradar contas de controle. Se o processo HTTP degradar por disputa, separar workers mantendo o mesmo banco. Se o gargalo estiver na URL serial, negociar lote ou paralelismo por assunto com garantia explícita de ordem.

## 7. Observabilidade para operação e cliente

### Diagnóstico disponível agora

Em uma conexão autorizada, preferencialmente numa réplica, executar a partir da raiz com `psql` configurado para o banco correto. Substituir os identificadores de exemplo. O parâmetro `evento` é opcional.

```bash
psql -X -v conta='ID_DA_CONTA' -v evento='ID_EXTERNO' -f docs/fila-eventos-conta.sql
```

A [consulta](fila-eventos-conta.sql) usa transação somente leitura, horário UTC e limite de cinco segundos por instrução. Foi testada com duas contas sintéticas que compartilham o mesmo ID externo, com e sem filtro de evento. A saída limita o detalhe a cem linhas e traz totais das filas pendentes antes do limite. Usar como diagnóstico pontual. Consultas que expiram não indicam ausência de trabalho.

1. Verificar fatos sem sequência, lote vencido e diferença de cursores dos dispositivos. Comparar duas amostras separadas por uma varredura. Se a distância cresce sem distribuição, verificar listener, relay e o primeiro fato inválido.
2. Encontrar a primeira entrega de cada fila, reserva, próxima tentativa e quantidade atrás dela. `next_attempt_at` significa fim de reserva quando há `claim_id`. Com pausa ou módulo desativado, a chegada do horário por si só não habilita envio.
3. Comparar resultados das últimas 24 h com trabalhos de agentes. O agrupamento de tentativas usa o instante de término, inclusive resultados de ciclos anteriores. O contador acima de três é informativo enquanto o padrão for oito.
4. Investigar pelo ID externo. Para um fato de conta, seguir os IDs de trabalho relacionados. Consultar o ID do push ou o `workId` do pull para ver as tentativas respectivas. Para lote, usar o ID do resumo. Ausência de registro pode significar filtragem, atraso ou retenção. Não disparar reenvio automático a partir dessa ausência.
5. Cruzar com [saúde do pg-boss](../infra/queue-health.sql) e [reconciliação global](diagnostico-eventos-agentes.sql) somente na operação autorizada. O [observador de jobs](../apps/api/src/core/provider/queue/job-observation.ts#L14) registra espera, idade, duração, ocupação e resultado. O log de sucesso do job não comprova entrega.

### Proposta de interface

Hoje [Webhooks de conta](../apps/web/src/modules/webhooks/presentation/components/AccountWebhooksPanel.tsx), [falhas do dispositivo](../apps/web/src/modules/devices/presentation/components/FailedWebhooksPanel.tsx) e [fila do agente](../apps/web/src/modules/ai-actions/presentation/components/AgentQueueTab.tsx) são visões separadas. Os dois endpoints de entregas listam apenas falhas definitivas, até 50, sem paginação. O [detalhe do agente](../apps/web/src/modules/ai-actions/presentation/components/AgentWorkTrace.tsx) já permite ver tentativas e confirmações. A [projeção de status](../apps/api/src/modules/ai-actions/domain/entity/agent-work.entity.ts#L65) converte `sending` em `queued`. A configuração e o catálogo continuam úteis nas telas atuais.

**Adicionar uma seção Eventos nas Configurações, ao lado de Webhooks**, com acesso direto a partir de cada destino. Separar contagens instantâneas das de período. O exemplo abaixo mostra uma fila de webhook de conta com dados ilustrativos.

```text
Eventos     Conta atual                        Atualizado às 14h08 UTC
Agora       24 pendentes · 1 retry agendado · 23 atrás da primeira
Últimas 24h 8.412 aceites HTTP · 6 falhas definitivas · 0 expirações

Fila | Histórico | Agentes                          Buscar por ID…
Destino     Primeira pendência   Tentativas   Próxima ação    Atrás
CRM         deal.won             2/3          em 18 s           23

Detalhe de deal.won · sequência 4821
14h07m12s   Gravado e distribuído para CRM
14h07m13s   Tentativa 1 · HTTP 503
14h07m23s   Tentativa 2 · HTTP 429
14h08m18s   Tentativa 3 prevista · Retry-After
```

| Visão | Pergunta e interação |
|---|---|
| Fila | O que espera agora? Mostrar origem, destino, idade do mais antigo, tempo elegível em atraso, posição, próxima ação, tentativa/limite, pausa e motivo. Abrir a primeira entrega e os itens retidos. Separar “aguardando distribuição” de “aguardando envio”. |
| Histórico | O que aconteceu neste período? Filtrar por tipo, origem, destino, módulo, situação, HTTP e IDs. Expandir um fato em destinos, lotes, trabalhos e tentativas. Distinguir sem destino, ausência de evidência, expiração, resultado incerto e falha conhecida. |
| Agentes | O que o agente recebeu e confirmou? Mostrar agrupando, retido, em fila, enviando, retirado, aceito, esperando confirmação, confirmado, sem resposta, falhou e descartado. Vincular ações e resultados. Mostrar confirmação tardia. |
| Detalhe | Linha do tempo com IDs copiáveis, timestamps, duração, códigos sanitizados, ações e motivo da última decisão. Exibir prazo do corpo e botão de reenvio só quando permitido. Antes de reenviar em massa, prévia por destino e total afetado, incluindo páginas ocultas. |

### API de leitura proposta

Criar projeções próprias, mantendo os endpoints atuais compatíveis. Cada consulta deriva a conta da sessão, aplica módulos e canais vigentes antes de paginar, e restringe conteúdo e reenvios a perfis autorizados. Separar administração global. Evitar mostrar URL completa, tokens, segredos, texto de mensagem, respostas HTTP e resumo livre em logs e métricas.

| Rota proposta | Dados |
|---|---|
| `GET /api/event-operations/summary` | `asOf`, janela, fatos sem distribuição, filas por estado, item mais antigo, aceites, confirmações, falhas e expirações. Informar unidade e denominador. |
| `GET /api/event-operations/queues` | Uma linha por destino e chave de ordenação, primeira pendência, total atrás, motivo de bloqueio, última atividade, próxima ação. |
| `GET /api/event-operations/events` | Fatos paginados com filtros e cursor estável por instante de gravação e ID. Mostrar também fatos ainda sem sequência. |
| `GET /api/event-operations/events/:id` | Vínculos, destinos e decisões conhecidos, escopo de origem, disponibilidade do histórico. Aceitar namespace de ID, pois um ID de trabalho e um ID de transporte têm papéis diferentes. |
| `GET /api/event-operations/deliveries/:id/attempts` | Histórico por ciclo incluindo interrupções, reservas, resposta, reenvio e último resultado. Preservar acesso autorizado a metadados após expirar o corpo. |

Começar com páginas de 50, cursor com desempate por ID, atualização a cada 10–15 s enquanto a aba está visível, indicação de dados desatualizados e reconsulta após reconexão. Depois, invalidar por SSE agrupado. Agregar contadores históricos por minuto para evitar varrer a auditoria inteira a cada atualização. Não consultar `pgboss.job.data` na interface do cliente.

### Métricas e alarmes iniciais

| Sinal | Como interpretar e agir |
|---|---|
| Fatos gravados/s, publicados/s, sem sequência e idade p95/p99 até publicar | Crescimento por cinco minutos com saída menor que entrada pede inspeção de relay, bloqueios e formato do primeiro fato. Persistir `published_at` para medir com precisão. |
| Filas prontas, tempo desde elegibilidade, itens atrás da primeira, reservas vencidas | Alertar espera prioritária acima de 5 s por cinco minutos. Excluir pausa, agrupamento e espera deliberada. Persistir separadamente `eligible_at` e `lease_until`. |
| Reservas/s, latência, 2xx, 429, 5xx, timeouts, retries, esgotamentos, resultados incertos | Taxa de aceite de transporte por entregas distintas encerradas no período. Separar tentativas de entregas, cancelamentos e expirações. Alertar no primeiro envio além do teto após ativação da política. |
| Trabalhos aceitos, confirmados, expirados e sem resposta | Medir confirmação apenas entre trabalhos com confirmação exigida e janela já encerrada. Separar pull e push. Alertar por aumento em relação ao histórico. |
| Varredura, reconciliação, retenção e quarentena | Alertar sem varredura bem-sucedida por mais de dois ciclos, pendência a um dia da limpeza, fato expirado sem distribuição, entrega sumida ou divergência de contador. Investigar a primeira ocorrência de perda. |
| Pool, CPU, disco, WAL, locks e atraso do processo | Comparar com o tráfego da API e a saúde do pg-boss. Diferenciar saturação local de lentidão de um receptor. |

Usar rótulos de baixa cardinalidade em métricas, como fila, classe de destino, resultado e classe HTTP. Manter IDs de conta, fato, operação, entrega, ciclo, reserva, trabalho, ação e job em logs estruturados de acesso restrito. Propagar correlação entre produtor, relay e workers. Validar a igualdade por ciclo entre estoque inicial + entradas e estoque final + encerramentos, incluindo cancelados e expirados. Essa igualdade usa entregas, sem misturar fatos e tentativas.

## 8. Ordem de implementação e aceite

1. **Instrumentação e referência.** Registrar atrasos e resultados, inclusive reagendamentos, e medir volumes por destino. Inventariar entregas já acima do novo teto e em reserva. Comparar contagens com o SQL de diagnóstico. A simples mudança de configuração fica fora desta etapa.
2. **Integridade da fila.** Implementar reserva limitada, ciclo de reenvio, tratamento da última reserva vencida, pausa consistente, limpeza coordenada, varredura de dispositivo, validação e quarentena. Converter os ensaios de falha em testes de regressão exigindo a correção. Exercitar duas réplicas, queda após a terceira tentativa, concorrência entre reenvio e retorno antigo, exclusão e reativação.
3. **Visibilidade por conta.** Disponibilizar histórico de entregas e tentativas em todos os destinos. Acrescentar diagnóstico de fila e ligações para ações. Testar filtros, isolamento entre contas, revogação, paginação, histórico incompleto, atualização e reenvio idempotente.
4. **Carga e expansão.** Executar o teste representativo, medir o tempo de escoamento e ajustar só o gargalo observado. Validar cenários de indisponibilidade de longa duração e a recuperação após reinício sem novos eventos.

**Implantação gradual.** Adicionar campos e índices compatíveis, implantar primeiro a leitura e a proteção em todos os workers e só depois ativar a política por conta. Em ciclos antigos, conservar contagem e resultados, sem zerar nem encerrar em massa silenciosamente. Drenar reservas ativas antes de migrar. Comparar falhas, atrasos e duplicidades com grupo de controle. Em regressão, suspender a expansão, manter o limite dos ciclos já iniciados e preservar a auditoria. Um worker antigo sem a proteção de reserva não deve retomar esses ciclos.

**Critério final.** Para qualquer ID dentro da retenção, um operador autorizado deve conseguir explicar o que foi registrado, quais destinos foram escolhidos, qual entrega segura a fila, quantas reservas ocorreram, o que foi aceito, o que foi confirmado e por que o restante terminou ou ainda aguarda. Quando a evidência for insuficiente, o estado exibido deve ser “desconhecido”.
