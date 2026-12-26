# Eventos, fila e histórico de execução dos agentes do Pingo

Veja também o [procedimento de operação das filas de eventos](eventos-p0.md) para os limites, o painel e a publicação desta revisão.

Base auditada em `origin/develop`, commit `1621b222464692d91c0b586f8c9fa43c5a820fe1`. Revisão local em `/Users/natanrotta/.codex/worktrees/cfe0/pingo`, branch `codex/agent-events-review`. Os caminhos e trechos abaixo identificam os pontos principais da implementação. As duas migrações foram verificadas em PostgreSQL 17 isolado. A revisão está em commits locais, sem implantação.

## Resultado e decisão de arquitetura

Mantivemos o PostgreSQL e o pg-boss. O fato de conta já era registrado na transação de negócio. A **resposta de uma decisão elegível agora entra diretamente em `agent_work` na transação que encerra a ação**. O job acelera o despacho. A fila persistida permite recuperar uma interrupção superior a uma hora.

A tela diferencia aceitação HTTP de confirmação pelo agente. Um trabalho novo conserva todos os vínculos, e a primeira mensagem continua limitada a 50 eventos. A fila, os detalhes de ação e a ferramenta `work_events` permitem investigar o restante, respeitando o acesso atual. A tabela `delivery_attempt` registra metadados de cada tentativa e das perdas por expiração. O conteúdo temporário continua sujeito à retenção.

Para integrações que precisam comprovar conclusão, ativar `confirmsDone`, persistir o recebimento antes do 2xx, passar `workId` nas ferramentas e chamar `work_done` depois do processamento. Um 2xx isolado prova aceitação HTTP. O Pingo não observa o raciocínio nem a execução interna do agente externo.

| Pergunta | Fonte de verdade | Limite atual |
|---|---|---|
| O que aconteceu na conta? | `account_event` e `account_event_stream` | Filtros, retenção e projeções diferentes por leitor |
| Por que o agente acordou? | `agent_work` e `agent_work_event` | Um assunto reúne vários fatos. Até 50 vão no envelope inicial. Os demais ficam disponíveis por página enquanto os fatos existirem |
| O destino recebeu? | `webhook_delivery` e `delivery_attempt` | Estado atual e tentativas. O reenvio conserva o ID lógico e cria outra tentativa |
| O que o agente fez no Pingo? | `ai_action` e `ai_action_event` | O vínculo à origem depende de `workId`. Nem toda chamada gera um fato de conta |
| Terminou fora do Pingo? | `work_done` e resumo declarado pelo agente | Uma confirmação do consumidor, sem validação independente do efeito externo |

**Como localizar as evidências.** `A` representa `apps/api/src`, `M` representa `apps/api/src/modules`, `AI` representa `M/ai-actions`, `WH` representa `M/webhooks`, `P` representa `apps/api/prisma`, `S` representa `packages/shared-types/src` e `W` representa `apps/web/src/modules/ai-actions/presentation`. `R` e `D` identificam respectivamente [o repositório de trabalhos](../apps/api/src/modules/ai-actions/infrastructure/repository/prisma-agent-works.repository.ts) e [o de entregas](../apps/api/src/modules/webhooks/infrastructure/repository/prisma-webhook-deliveries.repository.ts).

## 1. Caminho de uma alteração até o agente

```mermaid
flowchart TD
  U["Dashboard, API, MCP, canal ou job"] --> T["Transação de domínio"]
  T --> E[("account_event · seq nula")]
  E -->|"NOTIFY após commit ou varredura"| L["event-relay por conta"]
  L --> X["Transação de numeração, distribuição e agrupamento"]
  X --> F["events_list e histórico com filtros próprios"]
  X --> C["Entrega por webhook de conta ou resumo de lote"]
  X --> Q[("agent_work + vínculos")]
  Q --> B["Planejador por agente e assunto"]
  B -->|"push"| H[("webhook_delivery")]
  C --> H
  V[("device_event_stream e eventos do dispositivo")] -->|"relay próprio"| H
  H -->|"POST assinado, por linha"| O["Consumidor externo"]
  B -->|"work_next"| O
  O -->|"work_done"| Q
  O -->|"Ferramenta MCP com workId"| K["Política, aprovação e execução"]
  K --> J[("ai_action + ai_action_event")]
  K -->|"Efeito de domínio"| T
  J -->|"Trabalho de decisão na mesma transação"| Q
```

1. **Escrita.** O produtor registra IDs, ator, origem, instante e atributos dentro da transação de negócio. Há caminhos em SQL além do helper em lotes de 1.000. A entrada de provedores como WhatsApp oficial e Instagram passa por casos de uso próprios. O contrato de entrega auditado aqui começa no Pingo, depois que a entrada foi aceita e persistida. Ver `A/core/database/append-account-event.ts:18–50`, `A/core/database/message-account-events.db.spec.ts:96–164`, `M/whatsapp-official/application/use-case/webhooks/receive-webhook.use-case.ts:61` e `M/instagram/application/use-case/webhooks/receive-instagram-webhook.use-case.ts:67`.
2. **Despertar e numerar.** O trigger avisa a conta. O relay lê até 10 páginas de 200 linhas confirmadas com `seq` nula, por `ordinal`. Na mesma transação, valida a versão de `last_seq`, numera, materializa entregas, resumos e trabalhos. Mesmo um evento sem destinatário consome sequência. `seq` ordena o feed publicado da conta. Não inferir essa ordem pelo relógio ou pelo ID. Ver `P/migrations/20270203000002_account_webhook/migration.sql:9–38`, `WH/application/use-case/account-webhooks/relay-account-events.use-case.ts:28–30,66–155,171–222` e `WH/infrastructure/repository/prisma-account-event-relay.repository.ts:151–218`.
3. **Executar.** Os jobs são solicitados depois da persistência. Há 4 relays e 32 entregadores concorrentes por processo no fluxo de contas. `event-sweep` procura contas e linhas pendentes a cada minuto, até 10.000 por categoria. Uma queda após o commit pode atrasar o envio. O estado persistido permite retomar. Ver `A/core/service/background/background-jobs.ts:39–55` e `WH/infrastructure/job/account-events.job.ts:21–132`.
4. **Dispositivo.** Caminho paralelo com `last_seq`, `relayed_seq` e corpo próprio por hook, como `onReceive`. A identidade segue `evt_<deviceId>_<seq>`. A recuperação inclui início e reconexão do listener e varredura de minuto em minuto. Ver `WH/application/use-case/webhooks/relay-events.use-case.ts:34–47,99–134` e `WH/infrastructure/job/webhook.job.ts:30–42,110–128`.

## 2. Contrato de dados e gatilhos

O catálogo tem **50 fatos de conta**, **43 opções de escuta do agente** e **29 tipos de histórico padrão**. São projeções diferentes. A tabela agrupa os nomes pelo prefixo, com campos adicionais de `data`. Fonte normativa em [account-events.ts](../packages/shared-types/src/account-events.ts#L20), [account-webhooks.ts](../packages/shared-types/src/account-webhooks.ts#L100) e [agent-queue.ts](../packages/shared-types/src/agent-queue.ts#L21). Há exemplos de payload no catálogo de webhooks, a partir de `S/account-webhooks.ts:208`.

| Prefixo | Gatilhos e campos específicos | Quem pode acordar |
|---|---|---|
| `contact.` | `created` com source, `updated` com fields, customFields e template quando aplicáveis, `tagged/untagged` com tags, `merged` com fromContactId, `deleted` sem extras | Responsáveis por negócios abertos e chats do contato, ou alcance sem responsável |
| `deal.` | `created` com IDs e nomes de pipeline e etapa, `updated` com valueCents de/para e campos personalizados, `tagged/untagged` com tags, `stage_moved` com etapas de/para, `won` sem extras, `lost` com reason, `reopened` com etapa | Responsável pelo negócio, ou alcance do pipeline |
| `deal.` | `assigned` com from, to e taken, `removed` com nomes de pipeline e etapa, `stalled` com etapa, stageEnteredAt e stalledDays, `note_added` com noteId | Inclui o responsável anterior na transferência |
| `lead.` | `received` mesmo quando há reuso. webhookId, webhookName, contact, deal possivelmente nulo e assignment entre assigned, kept, unavailable e none | Assunto negócio ou contato quando não há negócio |
| `chat.` | `started` com by, `assigned` com from, to e taken, `updated` com fields, `deleted`. Base chatId, channel, deviceId e isGroup quando conhecidos | Atribuição do chat, vínculos do contato na abertura, escopo do dispositivo |
| `chat.message_` | `received/sent/delivered/read/failed/edited/deleted/reacted` com base do chat, messageId, messageType e by. Falha informa reason. Reação inclui removed e permite ID e tipo nulos | Chat atribuído ou negócios do contato se livre. Grupos ficam fora da expansão para sem responsável |
| `chats.` | `waiting` com channel, deviceId, deviceName, reason, chats e waitingSince | Agente das conversas em espera, agrupado por dispositivo |
| `scheduled_message.` | `sent` com messageId, `failed` com reason, `canceled` com replied, canceled ou chat_deleted. Base do chat mais scheduledMessageId, scheduledAt e author | Autor do agendamento, mesmo após transferência |
| `email.` | `delivered/opened/clicked/bounced/complained/unsubscribed` com recipientId e campaignName. Clique traz link sem query ou nulo, bounce traz reason | Como contato, exceto delivered |
| `email_campaign.` | `started` com resumed, `paused` com reason, `completed`. Todos trazem campaignName | Somente fluxo de conta |
| `action.` | `requested/failed` com kind, `decided` com kind, outcome, via e adjust opcional | Só decided, por caminho próprio após a decisão e eventual execução |
| `handoff.` | `opened/assumed/closed`, com via em assumed. O título interno é omitido | Solicitante em assumed e closed |

**Pontos de escrita para investigação.** Em `M`, ver `contacts/infrastructure/repository/prisma-contacts.repository.ts:362,451`, `pipeline/infrastructure/repository/deal-transaction.ts:26`, `pipeline/application/service/lead-arrival.service.ts:82`, `conversations/infrastructure/repository/prisma-conversations.repository.ts:655,960`, `replies/infrastructure/repository/prisma-replies.repository.ts:422` e `email-marketing/infrastructure/repository/recipient-events.ts:108` e `campaign-events.ts:42`. Para ações e mensagens agendadas, ver `AI/domain/value-object/action-log-fact.ts:36–90` e `A/core/database/scheduled-message-events.ts:23–93`. O resultado de um agendamento pode aparecer também como `message_sent`, `message_failed` ou `message_canceled` na ação.

### O que deve chegar em cada saída

- **Conta e `events_list`.** Envelope `eventId, type, seq, timestamp, actor, source, data`. Em `data` vêm `contactId, dealId, pipelineId, chatId, campaignId, assignee, aiActionId, batchId`, possivelmente nulos, mais os campos da tabela. `source` distingue dashboard, mcp, api, whatsapp, import, webhook e system. Não enviar texto de mensagem, valores de campos personalizados, título livre da ação ou nome de membro. Buscar detalhes pelos IDs com autorização. `chat.started` pode ter uma linha por negócio aberto. O evento lógico usa o ID compartilhado e zera dealId, pipelineId e batchId na saída. Ver `M/activity/domain/value-object/event-message.ts:32–71`.
- **Assinatura de conta.** Até cinco endpoints. Respeita início da escuta, tipos, módulos e filtro de pipeline quando aplicável. Um fato sem pipeline ou de conversa pode escapar desse filtro. `batch.completed` sintetiza a operação após 15 s de silêncio, com `batchId` e `counts` por tipo ouvido. ID composto de lote e última sequência. Pode chegar após eventos de sequência maior. Para ler o lote, filtrar por `batchId`.
- **Leitura incremental.** `events_list` sem cursor busca os últimos registros. Para consumir desde o início disponível, começar com `after: 0`, repetir os mesmos filtros, persistir o cursor de resposta depois de processar a página e observar `hasMore`. Tamanho padrão 50, máximo 200. Solicitar explicitamente tipos fora do histórico, inclusive `scheduled_message.*` pelos nomes completos. Ver `M/public-api/application/service/events-tools.service.ts:24–74` e `M/activity/infrastructure/repository/prisma-account-event-feed.repository.ts:119–210`.
- **Trabalho comum.** POST e `work_next` usam `agent.work`, `eventId = workId`, timestamp de montagem e `data` com workId, agentId, subject {type, id}, eventTypes, contactId, dealId, chatId, pipelineId, events e moreEvents. Os eventos internos têm o contrato da conta, ordenados por seq. Só inferir IDs comuns quando unívocos no conjunto disponível e completo. O ID do próprio assunto permanece. `moreEvents` sinaliza excesso ou registros desaparecidos, sem contabilizar eventos encontrados e barrados por módulos. Zero não comprova acesso irrestrito.
- **Resposta ao agente.** `action.decided` usa `eventId = <actionId>:decided` e um `workId` distinto. Em `data`, workId, agentId, eventTypes, actionId, actionType, decision (approved, refused, expired), decidedVia, adjust, reason, result (executed, failed ou nulo), error, chatId, dealId, contactId, campaignId, pipelineId e occurredAt. O instante corresponde à decisão ou expiração. Não esperar `events[]`. A projeção de conta com o mesmo nome admite também `outcome = cancelled`. Aprovação pode terminar com `result = failed`. Ver `AI/application/service/agent-work-messages.ts:26–140`.

**Exemplo de correlação.** `contact.created` de sequência 42 gera o trabalho W1. Um POST com ID W1 contém o fato original E42. A ferramenta chamada com `workId=W1` gera a ação A1. Se exigir aprovação e executar, a resposta pode abrir W2 com ID externo `A1:decided`. O efeito de domínio pode registrar E43 com `aiActionId=A1`. O consumidor deduplica por destino e ID externo. Para reconstruir a cadeia, conserva os IDs internos e o vínculo da ferramenta com W1. Há relações de muitos para muitos, sem equivalência entre o total de eventos, trabalhos, entregas e ações.

<details>
<summary>Exemplo de corpo de agent.work com um contato criado e IDs abreviados</summary>

```json
{
  "eventId": "W1",
  "type": "agent.work",
  "timestamp": "2026-12-01T12:00:15.000Z",
  "data": {
    "workId": "W1", "agentId": "G1",
    "subject": { "type": "contact", "id": "C1" },
    "contactId": "C1", "dealId": null, "chatId": null, "pipelineId": null,
    "eventTypes": ["contact.created"],
    "events": [{
      "eventId": "E42", "type": "contact.created", "seq": 42,
      "timestamp": "2026-12-01T12:00:00.000Z",
      "actor": { "type": "user", "id": "U1" }, "source": "dashboard",
      "data": {
        "contactId": "C1", "dealId": null, "pipelineId": null, "chatId": null,
        "campaignId": null, "assignee": null, "aiActionId": null, "batchId": null,
        "source": "MANUAL"
      }
    }],
    "moreEvents": 0
  }
}
```

O evento E42 também representa o formato de saída de conta. O campo externo `source` identifica a superfície de entrada. O campo `data.source` do fato informa a origem cadastral do contato.

</details>

## 3. Configuração, concorrência e estados

**Elegibilidade.** `AI_ACTIONS` e `MCP` devem estar habilitados. A escuta combina agente ativo, fila aberta, `hears_since`, tipo habilitado e alcance. Por padrão só entram `action.decided`, `scheduled_message.failed` e `scheduled_message.canceled`. A política de ferramentas decide o que o agente pode fazer depois. A leitura filtra módulos e canais, inclusive TAGS, PIPELINE_WEBHOOKS e SCHEDULED_MESSAGES quando aplicáveis. Ver `P/schema.prisma:247–290`, `M/activity/domain/value-object/event-reader.ts:12–25` e `S/account-events.ts:187–212`.

**Alcance.** O agrupador ignora ações do próprio agente. Reconhece atribuição atual e anterior, autor do agendamento e solicitante do handoff. Evita duplicar a recusa como atribuição para quem já recebe a resposta. Com `unassigned` ativo, listas vazias significam todos os pipelines ou dispositivos elegíveis. Um contato sem qualquer vínculo exige os dois escopos irrestritos. Mensagens sem responsável no chat levam em conta os negócios do contato. O cálculo de titulares ocorre no relay, portanto uma transferência entre gravação e leitura pode mudar o destinatário. Ver `WH/application/service/agent-gatherer.ts:29–113,130–309`.

**Agrupamento.** A chave lógica é conta, agente, tipo e ID do assunto. Há seis tipos, deal, contact, chat, device, batch e action. O upsert soma ocorrências, guarda tipos distintos na ordem e vincula todas as linhas em blocos de 1.000. Por assunto pode haver um trabalho reunindo eventos e outro em trânsito. A decisão possui índice próprio. O envio confere a versão por `event_count` e grava `sending` junto com a entrega. Se outro fato entrou, remonta a mensagem. Ver `A/core/database/gather-agent-work.ts:38–116`, `P/migrations/20270204000000_agent_queue/migration.sql:59–91`, `R:495–676` e `A/core/database/agent-deliveries.ts:14–37`.

| Parâmetro | Padrão e efeito |
|---|---|
| `AGENT_QUEUE_QUIET_MS` e `AGENT_QUEUE_MAX_WAIT_MS` | 15 s sem novidade e teto de 60 s desde o primeiro fato comum. Atribuição, lead, transferência humana e espera usam 2 s. Lote usa silêncio de 15 s sem o mesmo teto |
| `AGENT_QUEUE_PARALLEL` | 5 assuntos simultâneos. O planejador examina até 100 candidatos vencidos |
| `AGENT_QUEUE_BRAKE_PER_HOUR` | 10 trabalhos por assunto por hora. Conversas recebidas e espera têm faixa própria com multiplicador 6. Lotes compartilham orçamento. Respostas de ação são isentas dos dois limites |
| `WEBHOOK_TIMEOUT_MS` | 5 s de timeout da requisição. Reserva do worker por timeout mais 30 s, rodada de até 10 s verificada entre envios |
| `WEBHOOK_MAX_ATTEMPTS` e `WEBHOOK_RETRY_BASE_DELAY_MS` | Até 3 tentativas totais por ciclo, base de 10 s. Variação entre 80% e 100% de 10 e 20 s. Retry-After em segundos ou data HTTP pode ampliar a espera. Teto de 1 h |

Valores em `A/core/config/schema/whatsapp.schema.ts:37–48`, `AI/domain/value-object/agent-dispatch.ts:57–149` e `WH/application/service/line-deliverer.ts:13–28,72–161`. São defaults do sistema. O painel não configura esses tempos por agente.

```mermaid
stateDiagram-v2
    [*] --> gathering
    gathering --> held : freio
    held --> gathering : mensagem recebida
    gathering --> sending : despacho HTTP
    held --> sending : liberado
    queued --> sending : nova tentativa de despacho
    sending --> sending : retry HTTP pendente
    sending --> queued : sem URL
    sending --> failed : entrega terminal
    sending --> done : 2xx sem confirmação ou work_done
    sending --> delivered : 2xx com confirmação
    gathering --> delivered : work_next
    queued --> delivered : work_next
    delivered --> done : work_done
    delivered --> no_answer : webhook sem resposta em 30 min
    delivered --> queued : reserva pull expirou em 10 min
    delivered --> failed : terceira reserva expirou
    queued --> discarded : pausa ou expiração
    failed --> queued : reenvio
    discarded --> queued : reenvio
    no_answer --> queued : reenvio
    no_answer --> done : confirmação tardia
```

O diagrama mostra as transições principais. `work_next` retorna mensagem e `reservedUntil` ou indicação de pausa e próxima oportunidade. A presença de URL não impede o pull no caso de uso. Padronizar um modo por integração para evitar disputa. `work_done` pode chegar durante o envio, após falha ou após devolução do pull. Em trabalho concluído, admite preencher uma vez um resumo ausente. A API exibe `sending` e `gathering` já vencido como `queued`. O ADMIN pode reenviar failed, no_answer e discarded, preservando o ID, zerando tentativas e removendo o erro. Ver `AI/domain/entity/agent-work.entity.ts:36–87`, `AI/application/use-case/works/dispatch-agent-works.use-case.ts:35–64`, `take-next-work.use-case.ts:9–57`, `settle-agent-work.use-case.ts:16–89` e `R:111–120,676–870`.

**Pausa tem consequências.** Pausar o agente descarta espera e envio pendente. Desativá-lo também cancela solicitações aplicáveis. Reabrir define novo `hears_since`. Eventos do intervalo não entram automaticamente. Pausar um webhook de conta pode deixar entregas antigas aguardando até a retenção. Mudar a URL do agente gera outro segredo e reinicia entregas pendentes para o destino atual. Coordenar a troca com o receptor e revisar o backlog antes de fazê-la. Ver `AI/application/use-case/agents/update-agent.use-case.ts:61–110` e `AI/infrastructure/repository/prisma-agents.repository.ts:172–254`.

### HTTP, confirmação e recuperação

1. Cada linha preserva a ordem da sua cabeça pendente. A partição é dispositivo e hook, webhook de conta ou agente e assunto. Os índices únicos usam dispositivo, sequência e hook ou destino e event_id. Uma falha bloqueia a respectiva linha até retry ou término. Ver `P/schema.prisma:919–961` e `D:231–258,289–407`.
2. O POST valida o destino HTTPS e a porta permitida (443 ou a partir de 1024), verifica endereço de saída e bloqueia redirecionamentos. `X-Event-Id` identifica a mensagem. `X-Timestamp` é o segundo Unix da tentativa. `X-Signature` contém `sha256=<hex>` do HMAC-SHA256 de `timestamp.rawBody`. Comparar sobre os bytes recebidos, validar janela de tempo e conferir o ID no corpo assinado. Os cabeçalhos opcionais `webhook-id`, `webhook-timestamp` e `webhook-signature` com segredo do receptor não são enviados no fluxo atual de agente. Ver `WH/infrastructure/provider/http-webhook-sender.ts:45–103`, `hmac-signer.ts:3–43` e `WH/application/use-case/agent-webhooks/deliver-agent-webhooks.use-case.ts:68–97`.
3. Timeout, rede, DNS transitório, 408, 429 e 5xx admitem retry. Conta e agente também toleram 401/403 durante rotação. Uma falha permanente ou esgotamento termina em `DEAD`. No agente, 410 ou 20 falhas terminais consecutivas acionam pausa e aviso aos administradores. Falha do próprio job tem reagendamento separado em `A/core/provider/queue/run-or-ask-again.ts`.
4. Uma queda depois do efeito remoto e antes da gravação de `DELIVERED` pode repetir o POST. O receptor deve gravar a entrada com unicidade por destino e eventId antes de devolver 2xx, processar em segundo plano, deduplicar o efeito e responder sucesso em repetições já recebidas. Para reprocessar uma falha interna do consumidor, retomar sua entrada persistida. Reenviar o mesmo ID pode apenas confirmar o recebimento anterior.
5. A varredura de trabalhos procura páginas de até 1.000 casos de `sending` sem entrega ou com entrega terminal estabilizada há 60 s, reconcilia o estado, expira reservas, descarta trabalhos em espera ou envio vencidos há sete dias ou com agente indisponível e desperta filas em páginas de até 10.000. Entrega ausente é reconciliada com a auditoria antes de considerar nova retirada. A reconciliação não reconstrói automaticamente toda a timeline de webhook. Ver `AI/application/use-case/works/sweep-agent-works.use-case.ts:8–49` e `R:811–943`.

### Execução e histórico de ações

O agente externo acessa ferramentas MCP. A camada pública valida a origem do trabalho por conta e agente, procura chamada equivalente pela ferramenta e argumentos estáveis, aplica política e registra a ação. Solicitações pendentes podem ser aprovadas, recusadas, expirar ou ser canceladas. A execução pode terminar em sucesso, falha ou `unconfirmed`. Ocorre revisão humana quando uma execução interrompida por 10 minutos pode ter produzido efeito. Handoffs acompanham o atendimento humano. O PostgreSQL enfileira a resposta da decisão na mudança terminal. O aviso imediato pós-commit usa o mesmo índice único por agente e ação. Uma mensagem agendada ainda pode falhar depois de a ação de agendar ter sido executada.

A unicidade parcial de `work_call` protege estados em andamento e concluídos elegíveis. Permite novas chamadas após falha, recusa, expiração ou cancelamento. Sem `workId` a correlação pode faltar. A ação detalhada reúne timeline e origem. A fila mostra uma amostra de 5 eventos e até 20 ações. Usa paginação descendente por criação e ID, com filtro de abertos e páginas de 30 itens por padrão, até 100 (ver `AI/application/dto/agent-work.dto.ts:3–20`). A consulta de atividade de contato ou negócio possui outro recorte.

Evidências em `M/public-api/application/action/agent-action.ts:136–161,234–249`, `AI/application/use-case/actions/find-work-call.use-case.ts:39–59`, `run-agent-action.use-case.ts:60–88,116–178,245–324`, `run-approved-action.use-case.ts:45–84`, `get-ai-action.use-case.ts:39–70`, `P/migrations/20270207000000_ai_action_work/migration.sql:16–25` e `R:49–74,145–181,203–266`.

## 4. Achados e mudanças aplicadas

P1 indica risco de perder uma obrigação, encerrar incorretamente ou repetir um efeito. P2 indica risco de atraso, inconsistência de contrato ou operação difícil. Os cenários descrevem comportamento do código em condições específicas. Não há dados de incidência em produção.

### Corrigido neste worktree

| Prioridade | Cenário e evidência | Mudança e verificação |
|---|---|---|
| P1 | O worker A perde a reserva, B assume e conclui, A chega atrasado e sobrescreve o resultado pelo ID. Isso também podia acionar pausa ou timeline incorreta. `D:231–258,361–428`, `WH/application/service/line-deliverer.ts:98–151` | A reserva retorna a linha do próprio UPDATE. O resultado exige PENDING, ID de entrega, UUID da reserva, tentativa e prazo da mesma reserva. Só quem persistiu chama a finalização. Coberto em `prisma-webhook-deliveries.repository.db.spec.ts` e `deliver-agent-webhooks.use-case.spec.ts` |
| P1 | Ao expirar um trabalho, a remoção por assunto podia excluir o POST de outro trabalho em envio. A reconciliação também aceitava dois formatos de ID para qualquer assunto. `R:836–919` | Seleção exata por agente e ID externo conforme o tipo. Regressão com dois trabalhos do mesmo assunto em `prisma-agent-works.repository.db.spec.ts` |
| P1 | Na rotação de URL, leituras separadas podiam combinar endereço e segredo de versões distintas. O retorno anterior podia interferir no retry. `AI/infrastructure/repository/prisma-agents.repository.ts:215–254` | Uma leitura de destino ativo e segredo por conta e agente. Limpeza de erro e código em rotação e novo envio. Teste em `WH/infrastructure/repository/agent-queue.db.spec.ts:511–556`. Uma requisição já emitida continua fora do controle da transação |
| P1 | Uma decisão anterior à retomada podia ser notificada por job atrasado ou atualização posterior da ação. `AI/application/use-case/actions/queue-action-webhook.use-case.ts:30–46` e `P/migrations/20270213000000_agent_decision_outbox/migration.sql:5–27` | Verificação pelo instante da decisão ou expiração nos dois caminhos. Testes do caso de uso e repositório |
| P2 | Um limite pequeno de varredura podia privilegiar retries futuros sobre linhas vencidas. A primeira espera podia exceder o teto configurado. `D:289–355`, `WH/application/service/agent-gatherer.ts:283–309` | Ordenar cabeças por prazo antes do limite e aplicar o teto na primeira janela comum. Testes com limite reduzido e silêncio maior que a espera máxima |
| P2 | Um evento expirado entre duas leituras fazia um conjunto parcial parecer completo e permitia inferir contato incorreto. A prévia usava outra ordem. `AI/application/service/agent-work-messages.ts:79–107` e `R:59–72` | Contar linhas efetivamente encontradas antes do filtro de permissão, usar sequência na prévia e ajustar descrições MCP. Testes de expiração e tipos agendados |
| P2 | Durante retry o painel mostrava tentativas antigas e horário do agrupamento. Contagem confundia tipos distintos e prévia. `R:203–266`, `W/components/AgentQueueTab.tsx:35–128` | Consulta em lote só dos metadados de entregas pendentes da página. Próxima verificação pode ser fim da reserva. Estado da fila atualizado, alerta de dados antigos, contagem total e cópia do ID. Testes de componentes e navegador |

### Confiabilidade implementada na segunda rodada

| Prioridade | Falha observada ou reproduzida | Tratamento e evidência |
|---|---|---|
| P1 | O processo podia cair entre a decisão e a solicitação do job. O recuperador lia no máximo 500 decisões de uma janela de uma hora | O trigger [ai_action_answer](../apps/api/prisma/migrations/20270213000000_agent_decision_outbox/migration.sql#L24) cobre INSERT e UPDATE. O índice parcial impede repetir a resposta. A varredura antiga foi removida |
| P1 | Um corpo PENDING ou fato ainda sem distribuição podia sumir na limpeza | Os triggers de [auditoria](../apps/api/prisma/migrations/20270213000001_delivery_audit/migration.sql#L28) deixam registros sem payload antes da remoção. Em caso de trabalho ainda em envio, `R:871–919` distingue expiração de uma entrega ausente. Uma expiração gera falha visível ou descarte por idade, conforme a ordem das varreduras |
| P1 | Um 2xx prematuro podia parecer conclusão | `confirmed_at` é preenchido por `work_done`, inclusive sem resumo. `requires_confirmation` preserva o contrato do despacho durante mudanças de configuração. O painel indica aceite em modo legado. Ver [work_transition](../apps/api/prisma/migrations/20270213000001_delivery_audit/migration.sql#L94) e `R:676–761` |
| P2 | O 51º fato deixava de ser vinculado | `A/core/database/gather-agent-work.ts:90–116` mantém referências. `R:300–371` aplica módulos e canal antes da página. `AI/application/service/agent-work-messages.ts:80–110` usa a projeção autorizada para lotes grandes |
| P2 | Uma abertura de chat em várias páginas podia despertar duas vezes | O feed sinaliza cópias de `chat.started` pela mesma regra `oncePerStart` da leitura. O relay numera todas as linhas e distribui uma abertura lógica. Teste com 201 linhas em `WH/infrastructure/repository/agent-queue.db.spec.ts` |
| P2 | Retentativas simultâneas concentravam carga e o status anterior era sobrescrito | Retry com dispersão, Retry-After e UUID de reserva. Consulta paginada de tentativas por conta, agente e trabalho, sem depender do corpo temporário. Ver `WH/application/service/line-deliverer.ts:98–172` e `R:415–468` |

### O que continua dependendo da integração

- O receptor precisa tornar seu efeito idempotente. Um processo pode cair entre o efeito remoto e a confirmação local. A confirmação registra o que o agente declarou. Ela não prova que um terceiro executou a tarefa.
- O estado atual de titulares no relay pode diferir do instante do fato. As permissões de leitura são reavaliadas. Remover acesso impede ler as páginas restritas.
- Os vínculos omitidos antes da migração e os fatos expirados não são inventados. A resposta indica `incomplete`. O reenvio de um trabalho de agente remonta o que ainda estiver disponível. Depois da exclusão de um corpo de conta ou dispositivo não existe reenvio automático daquele corpo.
- O corte de sete dias é executado pela rotina diária às 06 UTC, conforme [política](operating-policy.md#L51). Uma fila parada além desse prazo precisa de intervenção. A auditoria de tentativas tem retenção própria de 30 dias e não restaura o conteúdo eliminado.

## 5. Padrões de tela

A entrada é `/ai-actions`. O histórico admite `?tab=history&action=<id>`. A administração usa `?tab=agents`, modal de edição e fila. Rotas sob `/api/ai` incluem `GET /agents/:id/works`, `POST /agents/:id/works/:workId/resend`, `POST /actions/list` e `GET /actions/:id`. Ver `W/pages/AiActionsPage.tsx:37–90`, `A/core/http/routes/action-permissions.ts:23–26` e `AI/infrastructure/route/ai-actions.routes.ts:41–81`.

| Área | Comportamento |
|---|---|
| Configuração e política | `agentForm` e `apps/web/src/shared/utils/webhookUrl.ts` validam HTTPS e porta. A política de ferramentas fica separada do alcance de eventos. O formulário de criação ativa a confirmação por padrão. Agentes existentes preservam sua escolha, inclusive ao editar outros campos |
| O que ele ouve | `AgentHearsFields` reutiliza `EventTypesField` e explica a diferença entre push e pull. O escopo inclui filtros por pipeline e dispositivo |
| Fila | `AgentQueueTab` atualiza a cada 30 s, preserva o último dado em erro e oferece pausa, retomada e reenvio. `AgentWorkRow` apresenta assunto, total, momento, tentativa e erro. `AgentWorkEvents` identifica a origem e copia o workId |
| Eventos | Em **Ver detalhes**, a aba carrega os eventos permitidos, sequência, origem, data, cópia do ID, aviso de histórico parcial e link da ação quando disponível |
| Execuções | A prévia da fila mantém até 20 ações. `AgentWorkTrace` pagina todas as execuções vinculadas e abre a ação em outra aba para preservar o formulário. Na resposta de decisão há um link direto ao pedido |
| Tentativas | A mesma visualização no detalhe de ação e na fila permite inspecionar método, número, ID, horário, duração, resultado, HTTP e prazo. O acesso administrativo é obrigatório. Não há coluna de URL, segredo, corpo ou resposta livre |

A navegação usa PageTabs, botões com rótulos, estado textual além da cor, layout empilhado no celular e traduções pt-BR, en e es. Testes de teclado e layout móvel em português cobrem o percurso principal. A revisão com leitor de tela e a inspeção visual em todos os idiomas continuam recomendadas.

## 6. Contratos e migração

### Leitura por trabalho

As três rotas usam `GET /api/ai/agents/{agentId}/works/{workId}/` seguido do recurso abaixo. A sessão administrativa precisa pertencer à conta. O identificador de trabalho sozinho não dá acesso. O MCP limita `work_events` ao agente da conexão. Seguir o próximo cursor com os mesmos filtros até receber nulo.

| Recurso | Parâmetros | Resultado |
|---|---|---|
| `events` | `after` numérico a partir de 0 e `limit` de 1 a 100, padrão 50 | `events` em ordem de sequência, `nextAfter` e `incomplete`. Decisões têm envelope próprio |
| `executions` | `cursor` e `limit` de 1 a 100, padrão 30 | `items` com ID, título, status e criação, em ordem crescente. `nextCursor` desempata pelo ID |
| `attempts` | `cursor` e `limit` de 1 a 100, padrão 30 | `items` em ordem decrescente e `nextCursor`. O UUID distingue as reservas. Só o reenvio explícito inicia outro ciclo |

Exemplo de leitura MCP, com ID ilustrativo. Usar `nextAfter` como `after` no pedido seguinte. A primeira chamada pode partir de zero para reconstituir todo o trabalho ou da última sequência efetivamente processada.

```json
{"name":"work_events","arguments":{"workId":"00000000-0000-4000-8000-000000000001","after":0,"limit":50}}
```

Exemplo de página de tentativas. `nextAt` de uma tentativa em andamento indica o fim da reserva. Uma entrada `expired` ou `cancelled` pode ter número zero e representar encerramento administrativo antes do primeiro POST.

```json
{"items":[{"id":"T2","via":"webhook","attempt":2,"outcome":"accepted","startedAt":"2026-12-01T12:00:25.000Z","finishedAt":"2026-12-01T12:00:25.120Z","httpCode":202,"error":null,"nextAt":null}],"nextCursor":null}
```

### Sequência recomendada para integração

1. Conferir a carga em réplica e revisar as decisões elegíveis dos últimos sete dias antes da atualização. O preenchimento inicial pode criar trabalhos pendentes para agentes com URL. Planejar a ativação dos consumidores. Nenhum ambiente remoto foi atualizado nesta revisão.
2. Aplicar `20270213000000_agent_decision_outbox`. A migração reusa `agent_work`, cobre transições de aprovação executada, falha após aprovação, recusa e expiração, e respeita data da decisão, pausa, escuta e unicidade. O preenchimento inicial olha o período útil de sete dias. Novas decisões são registradas na transação, independentemente do tempo em que os workers estiverem desligados.
3. Aplicar `20270213000001_delivery_audit` antes do código que consulta os novos campos. A migração é aditiva. Trabalhos antigos sem comprovação permanecem com `confirmed_at` nulo. Os agentes antigos e os clientes da API que omitem `confirmsDone` mantêm a semântica anterior. Recomenda-se ativar a confirmação após validar que o receptor chama `work_done`.
4. Atualizar os workers, API e web, monitorar tentativas e reconciliação e evitar manter workers antigos gravando vínculos com o teto anterior. Conferir as consultas de diagnóstico. Os tempos de retry são os do produto com jitter e limite de uma hora. Uma alteração para os alvos gerais de 30/60/120 s da [política](operating-policy.md#L21) requer avaliação do tráfego.
5. Em reversão, preservar as tabelas, os índices e a trilha. O código anterior pode ler a estrutura aditiva e tenta inserir a mesma decisão sob a chave única. Ele não oferece as novas garantias de reserva e paginação. Reconciliar por eventId antes de retomar o envio. Evitar reversão destrutiva de dados ou replay indiscriminado.

**Operação futura.** Medir idade da fila e latências até o 2xx e a confirmação. Alertar quando houver pendências a um dia do corte. Provisionamento de alertas, painéis externos e políticas por instalação ficam para a operação. Uma versão futura pode oferecer assinatura Standard Webhooks também para agentes.

### Referências comparadas com o Pingo

- A [orientação da AWS sobre transactional outbox](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html) fundamenta registrar fato e alteração juntos. O fluxo de conta já adota esse princípio. A resposta de decisão agora grava a própria obrigação de entrega na transação terminal.
- A [documentação do PostgreSQL sobre NOTIFY](https://www.postgresql.org/docs/17/sql-notify.html) explica entrega após commit e agrupamento de notificações iguais. Manter o listener como acelerador e as tabelas como fonte de recuperação.
- A [documentação de webhooks da Stripe](https://docs.stripe.com/webhooks#handle-duplicate-events) recomenda deduplicar IDs recebidos e processar de forma assíncrona. No Pingo isso se aplica ao ID do envelope por destino, preservando as correlações internas.
- A [especificação Standard Webhooks](https://github.com/standard-webhooks/standard-webhooks/blob/main/spec/standard-webhooks.md) orienta identificação, timestamp, assinatura e tratamento de falhas. O agente hoje recebe o esquema X-* do Pingo. Oferecer o esquema padrão como opção versionada em vez de trocar assinaturas silenciosamente.
- A [Amazon Builders’ Library sobre timeout e retries](https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/) explica por que atrasos idênticos concentram carga. Medir latência real, manter limites e testar jitter com relógio e aleatoriedade controlados.
- O [padrão de abas WAI-ARIA](https://www.w3.org/WAI/ARIA/apg/patterns/tabs/) orienta foco, seleção, associação do painel e navegação pelas setas. Usá-lo como roteiro para validar as abas do modal e da página.

## 7. Diagnóstico e aceite

Executar [diagnostico-eventos-agentes.sql](diagnostico-eventos-agentes.sql) com acesso operacional autorizado, preferencialmente em réplica. As dez consultas são somente leitura, agregadas para o banco inteiro e limitadas a 5 s cada. Comparar duas amostras separadas por ao menos uma varredura. Uma reserva em andamento, um filtro de acesso ou um salto de sequência isolado não provam perda de evento.

1. Se há fatos sem sequência acumulando, conferir worker, listener, conectividade e pg-boss. Se o atraso for de dispositivo, conferir o relay correspondente.
2. Se o feed avançou sem trabalho, verificar módulos, canal, data de escuta, autoria, responsável, lote e pausa. Para resposta de decisão, verificar o estado da ação e o trabalho de decisão criado na transação.
3. Se existe trabalho, verificar freio, URL, reservas, `next_attempt_at` e código HTTP. Diante de 401/403 conferir a versão do segredo. Diante de 410 confirmar o destino antes de retomar. Investigar entregas com seis dias imediatamente.
4. Para 2xx sem efeito, consultar primeiro a entrada durável do receptor e as ações ligadas ao workId. Reconciliar efeitos incertos antes de um reenvio administrativo. Registrar operador e justificativa.

**Verificação local.** PostgreSQL 17 e Redis em contêineres descartáveis. A suíte web passou nos 2.207 testes de 270 arquivos. O Chromium passou no setup e em um cenário funcional. TypeScript na API, web e E2E, ESLint dos fontes alterados, builds da API e web e `git diff --check` passaram. Os testes da API foram executados com banco dedicado e Redis. A rodada final passou nos 7.131 testes da API em 742 arquivos, sem exclusões. O teste de integração de conversas usa limpeza sequencial das contas que compartilham usuários para evitar deadlock durante o teardown.

```sh
# Na raiz do worktree. Usar apenas instâncias isoladas de teste.
# DATABASE_URL e API_TEST_DATABASE_URL apontam ao mesmo PostgreSQL descartável.
# API_TEST_REDIS_PORT é a porta do Redis local de teste.
yarn shared:build
yarn workspace @pingo/api prisma:generate
yarn workspace @pingo/api prisma:deploy
yarn workspace @pingo/api type-check
yarn workspace @pingo/web type-check
yarn workspace @pingo/api test
yarn workspace @pingo/web test --minWorkers=1 --maxWorkers=4
yarn workspace @pingo/api build
yarn workspace @pingo/web build
# Em outra base E2E local migrada, com seed, API local e login rápido habilitado
(cd apps/web && E2E_LOCAL_QUICK_LOGIN=true E2E_RETRIES=0 yarn playwright test ai-actions/agent-queue.spec.ts)
```

O fluxo em [agent-queue.spec.ts](../apps/web/e2e/tests/ai-actions/agent-queue.spec.ts) rejeita uma porta inválida, configura escuta e alcance pelo teclado, cria um contato, aguarda a fila, abre as três abas de detalhes a 390 px e compara o ID copiado com a API. A opção de teste `E2E_LOCAL_QUICK_LOGIN=true` usa a conta de seed e aceita apenas uma API de loopback com `DEV_QUICK_LOGIN_ENABLED=true`. O teste usou o endereço local 127.0.0.1. O comportamento de autenticação do produto não mudou. O fixture antigo, se usado sem sessão e sem a opção local, ainda espera credenciais na primeira etapa do login por código.

| Critério de aceite | Evidência e alcance |
|---|---|
| A decisão e o trabalho fazem commit ou rollback juntos | Teste transacional com interrupção, repetição e data anterior à retomada. Na atualização da base original com 510 decisões de duas horas antes, uma já concluída foi preservada e as outras 509 foram enfileiradas. Prisma migrate diff sem divergência |
| Não sobrescrever uma entrega posterior | Testes de reserva concorrente, retomada, rotação de segredo, falha tardia e descarte de outro trabalho do mesmo assunto |
| Omitir somente o que o leitor não pode acessar ou já expirou | Lote de 100 fatos, 50 no envelope, duas páginas sem repetição, escopo de agente e conta, filtros de módulo, remoção concorrente e aviso de incompletude |
| Uma abertura lógica por conversa | 201 cópias em duas páginas foram numeradas e despertaram uma vez o agente |
| Recebimento e conclusão distintos | Receptor HTTP em loopback com transporte de teste. Conexão interrompida depois do primeiro efeito, mesmo ID nas duas requisições, um único efeito, 202 e duas chamadas concorrentes de work_done. O POST assinado e a política de destino são testados separadamente |
| Expiração visível e reenvio administrativo | Caso de payload com oito dias, registro de expiração, trabalho em falha e reenvio com o mesmo ID. Em SQL, uma linha distribuída e outra sem distribuição de cada origem foram removidas. Só as duas pendências geraram `not_relayed` |
| Fila e histórico navegáveis | Testes de detalhe, carregamento de mais tentativas, execução vinculada, estado de aceite, cópia de ID e percurso móvel. Sem validação de destinos de terceiros ou medição de carga em produção |

<details>
<summary>Índice dos 90 arquivos de implementação, migrações e testes</summary>

**Banco** em `apps/api/prisma/`

- [`migrations/20270213000000_agent_decision_outbox/migration.sql`](../apps/api/prisma/migrations/20270213000000_agent_decision_outbox/migration.sql)
- [`migrations/20270213000001_delivery_audit/migration.sql`](../apps/api/prisma/migrations/20270213000001_delivery_audit/migration.sql)
- [`schema.prisma`](../apps/api/prisma/schema.prisma)

**API** em `apps/api/src/`

- [`core/database/agent-deliveries.ts`](../apps/api/src/core/database/agent-deliveries.ts)
- [`core/database/gather-agent-work.ts`](../apps/api/src/core/database/gather-agent-work.ts)
- [`modules/activity/domain/value-object/event-message.ts`](../apps/api/src/modules/activity/domain/value-object/event-message.ts)
- [`modules/activity/infrastructure/repository/prisma-account-event-feed.repository.ts`](../apps/api/src/modules/activity/infrastructure/repository/prisma-account-event-feed.repository.ts)
- [`modules/ai-actions/application/dto/agent-work.dto.ts`](../apps/api/src/modules/ai-actions/application/dto/agent-work.dto.ts)
- [`modules/ai-actions/application/service/agent-work-messages.spec.ts`](../apps/api/src/modules/ai-actions/application/service/agent-work-messages.spec.ts)
- [`modules/ai-actions/application/service/agent-work-messages.ts`](../apps/api/src/modules/ai-actions/application/service/agent-work-messages.ts)
- [`modules/ai-actions/application/use-case/actions/queue-action-webhook.use-case.spec.ts`](../apps/api/src/modules/ai-actions/application/use-case/actions/queue-action-webhook.use-case.spec.ts)
- [`modules/ai-actions/application/use-case/actions/queue-action-webhook.use-case.ts`](../apps/api/src/modules/ai-actions/application/use-case/actions/queue-action-webhook.use-case.ts)
- [`modules/ai-actions/application/use-case/actions/sweep-ai-actions.use-case.spec.ts`](../apps/api/src/modules/ai-actions/application/use-case/actions/sweep-ai-actions.use-case.spec.ts)
- [`modules/ai-actions/application/use-case/actions/sweep-ai-actions.use-case.ts`](../apps/api/src/modules/ai-actions/application/use-case/actions/sweep-ai-actions.use-case.ts)
- [`modules/ai-actions/application/use-case/agents/create-agent.use-case.spec.ts`](../apps/api/src/modules/ai-actions/application/use-case/agents/create-agent.use-case.spec.ts)
- [`modules/ai-actions/application/use-case/agents/update-agent.use-case.spec.ts`](../apps/api/src/modules/ai-actions/application/use-case/agents/update-agent.use-case.spec.ts)
- [`modules/ai-actions/application/use-case/works/index.ts`](../apps/api/src/modules/ai-actions/application/use-case/works/index.ts)
- [`modules/ai-actions/application/use-case/works/read-agent-work.use-case.ts`](../apps/api/src/modules/ai-actions/application/use-case/works/read-agent-work.use-case.ts)
- [`modules/ai-actions/domain/entity/agent-work.entity.spec.ts`](../apps/api/src/modules/ai-actions/domain/entity/agent-work.entity.spec.ts)
- [`modules/ai-actions/domain/entity/agent-work.entity.ts`](../apps/api/src/modules/ai-actions/domain/entity/agent-work.entity.ts)
- [`modules/ai-actions/domain/repository/agent-works-repository.interface.ts`](../apps/api/src/modules/ai-actions/domain/repository/agent-works-repository.interface.ts)
- [`modules/ai-actions/domain/repository/agents-repository.interface.ts`](../apps/api/src/modules/ai-actions/domain/repository/agents-repository.interface.ts)
- [`modules/ai-actions/domain/repository/ai-actions-repository.interface.ts`](../apps/api/src/modules/ai-actions/domain/repository/ai-actions-repository.interface.ts)
- [`modules/ai-actions/infrastructure/controller/agent.controller.ts`](../apps/api/src/modules/ai-actions/infrastructure/controller/agent.controller.ts)
- [`modules/ai-actions/infrastructure/repository/prisma-agent-works.repository.db.spec.ts`](../apps/api/src/modules/ai-actions/infrastructure/repository/prisma-agent-works.repository.db.spec.ts)
- [`modules/ai-actions/infrastructure/repository/prisma-agent-works.repository.ts`](../apps/api/src/modules/ai-actions/infrastructure/repository/prisma-agent-works.repository.ts)
- [`modules/ai-actions/infrastructure/repository/prisma-agents.repository.ts`](../apps/api/src/modules/ai-actions/infrastructure/repository/prisma-agents.repository.ts)
- [`modules/ai-actions/infrastructure/repository/prisma-ai-actions.repository.db.spec.ts`](../apps/api/src/modules/ai-actions/infrastructure/repository/prisma-ai-actions.repository.db.spec.ts)
- [`modules/ai-actions/infrastructure/repository/prisma-ai-actions.repository.ts`](../apps/api/src/modules/ai-actions/infrastructure/repository/prisma-ai-actions.repository.ts)
- [`modules/ai-actions/infrastructure/route/ai-actions.routes.ts`](../apps/api/src/modules/ai-actions/infrastructure/route/ai-actions.routes.ts)
- [`modules/ai-actions/test/in-memory-agents.repository.ts`](../apps/api/src/modules/ai-actions/test/in-memory-agents.repository.ts)
- [`modules/ai-actions/test/in-memory-ai-actions.repository.ts`](../apps/api/src/modules/ai-actions/test/in-memory-ai-actions.repository.ts)
- [`modules/ai-actions/test/mock-agent-works.repository.ts`](../apps/api/src/modules/ai-actions/test/mock-agent-works.repository.ts)
- [`modules/conversations/infrastructure/repository/prisma-conversations.repository.db.spec.ts`](../apps/api/src/modules/conversations/infrastructure/repository/prisma-conversations.repository.db.spec.ts)
- [`modules/public-api/application/service/agent-outputs.ts`](../apps/api/src/modules/public-api/application/service/agent-outputs.ts)
- [`modules/public-api/application/service/agents-tools.service.spec.ts`](../apps/api/src/modules/public-api/application/service/agents-tools.service.spec.ts)
- [`modules/public-api/application/service/agents-tools.service.ts`](../apps/api/src/modules/public-api/application/service/agents-tools.service.ts)
- [`modules/public-api/application/service/events-tools.service.spec.ts`](../apps/api/src/modules/public-api/application/service/events-tools.service.spec.ts)
- [`modules/public-api/application/service/events-tools.service.ts`](../apps/api/src/modules/public-api/application/service/events-tools.service.ts)
- [`modules/public-api/application/service/mcp-catalog.ts`](../apps/api/src/modules/public-api/application/service/mcp-catalog.ts)
- [`modules/public-api/application/service/tool-features.ts`](../apps/api/src/modules/public-api/application/service/tool-features.ts)
- [`modules/public-api/infrastructure/provider/mcp-handler.spec.ts`](../apps/api/src/modules/public-api/infrastructure/provider/mcp-handler.spec.ts)
- [`modules/webhooks/application/service/agent-gatherer.spec.ts`](../apps/api/src/modules/webhooks/application/service/agent-gatherer.spec.ts)
- [`modules/webhooks/application/service/agent-gatherer.ts`](../apps/api/src/modules/webhooks/application/service/agent-gatherer.ts)
- [`modules/webhooks/application/service/line-deliverer.ts`](../apps/api/src/modules/webhooks/application/service/line-deliverer.ts)
- [`modules/webhooks/application/use-case/account-webhooks/deliver-account-webhooks.use-case.spec.ts`](../apps/api/src/modules/webhooks/application/use-case/account-webhooks/deliver-account-webhooks.use-case.spec.ts)
- [`modules/webhooks/application/use-case/account-webhooks/relay-account-events.use-case.ts`](../apps/api/src/modules/webhooks/application/use-case/account-webhooks/relay-account-events.use-case.ts)
- [`modules/webhooks/application/use-case/agent-webhooks/deliver-agent-webhooks.use-case.spec.ts`](../apps/api/src/modules/webhooks/application/use-case/agent-webhooks/deliver-agent-webhooks.use-case.spec.ts)
- [`modules/webhooks/application/use-case/agent-webhooks/deliver-agent-webhooks.use-case.ts`](../apps/api/src/modules/webhooks/application/use-case/agent-webhooks/deliver-agent-webhooks.use-case.ts)
- [`modules/webhooks/application/use-case/webhooks/deliver-webhooks.use-case.spec.ts`](../apps/api/src/modules/webhooks/application/use-case/webhooks/deliver-webhooks.use-case.spec.ts)
- [`modules/webhooks/domain/entity/webhook-delivery.entity.ts`](../apps/api/src/modules/webhooks/domain/entity/webhook-delivery.entity.ts)
- [`modules/webhooks/domain/provider/webhook-sender.interface.ts`](../apps/api/src/modules/webhooks/domain/provider/webhook-sender.interface.ts)
- [`modules/webhooks/domain/repository/webhook-deliveries-repository.interface.ts`](../apps/api/src/modules/webhooks/domain/repository/webhook-deliveries-repository.interface.ts)
- [`modules/webhooks/infrastructure/provider/http-webhook-sender.spec.ts`](../apps/api/src/modules/webhooks/infrastructure/provider/http-webhook-sender.spec.ts)
- [`modules/webhooks/infrastructure/provider/http-webhook-sender.ts`](../apps/api/src/modules/webhooks/infrastructure/provider/http-webhook-sender.ts)
- [`modules/webhooks/infrastructure/repository/account-event-delivery.db.spec.ts`](../apps/api/src/modules/webhooks/infrastructure/repository/account-event-delivery.db.spec.ts)
- [`modules/webhooks/infrastructure/repository/agent-queue.db.spec.ts`](../apps/api/src/modules/webhooks/infrastructure/repository/agent-queue.db.spec.ts)
- [`modules/webhooks/infrastructure/repository/prisma-webhook-deliveries.repository.db.spec.ts`](../apps/api/src/modules/webhooks/infrastructure/repository/prisma-webhook-deliveries.repository.db.spec.ts)
- [`modules/webhooks/infrastructure/repository/prisma-webhook-deliveries.repository.ts`](../apps/api/src/modules/webhooks/infrastructure/repository/prisma-webhook-deliveries.repository.ts)
- [`modules/webhooks/test/mock-webhook-deliveries.repository.ts`](../apps/api/src/modules/webhooks/test/mock-webhook-deliveries.repository.ts)
- [`modules/webhooks/test/webhook-delivery.factory.ts`](../apps/api/src/modules/webhooks/test/webhook-delivery.factory.ts)
- [`test/architecture/__snapshots__/module-boundaries.spec.ts.snap`](../apps/api/src/test/architecture/__snapshots__/module-boundaries.spec.ts.snap)

**Web e Playwright** em `apps/web/`

- [`e2e/fixtures/api-client.ts`](../apps/web/e2e/fixtures/api-client.ts)
- [`e2e/tests/ai-actions/agent-queue.spec.ts`](../apps/web/e2e/tests/ai-actions/agent-queue.spec.ts)
- [`src/modules/ai-actions/application/query/useAgentWorks.ts`](../apps/web/src/modules/ai-actions/application/query/useAgentWorks.ts)
- [`src/modules/ai-actions/domain/entities/Agent.ts`](../apps/web/src/modules/ai-actions/domain/entities/Agent.ts)
- [`src/modules/ai-actions/domain/repositories/AgentRepository.ts`](../apps/web/src/modules/ai-actions/domain/repositories/AgentRepository.ts)
- [`src/modules/ai-actions/infrastructure/repositories/HttpAgentRepository.ts`](../apps/web/src/modules/ai-actions/infrastructure/repositories/HttpAgentRepository.ts)
- [`src/modules/ai-actions/presentation/components/AgentHearsFields.tsx`](../apps/web/src/modules/ai-actions/presentation/components/AgentHearsFields.tsx)
- [`src/modules/ai-actions/presentation/components/AgentModal.spec.tsx`](../apps/web/src/modules/ai-actions/presentation/components/AgentModal.spec.tsx)
- [`src/modules/ai-actions/presentation/components/AgentQueueTab.tsx`](../apps/web/src/modules/ai-actions/presentation/components/AgentQueueTab.tsx)
- [`src/modules/ai-actions/presentation/components/AgentWorkEvents.tsx`](../apps/web/src/modules/ai-actions/presentation/components/AgentWorkEvents.tsx)
- [`src/modules/ai-actions/presentation/components/AgentWorkRow.tsx`](../apps/web/src/modules/ai-actions/presentation/components/AgentWorkRow.tsx)
- [`src/modules/ai-actions/presentation/components/AgentWorkTrace.tsx`](../apps/web/src/modules/ai-actions/presentation/components/AgentWorkTrace.tsx)
- [`src/modules/ai-actions/presentation/components/AiActionModal.tsx`](../apps/web/src/modules/ai-actions/presentation/components/AiActionModal.tsx)
- [`src/modules/ai-actions/presentation/components/AiActionWork.tsx`](../apps/web/src/modules/ai-actions/presentation/components/AiActionWork.tsx)
- [`src/modules/ai-actions/presentation/hooks/useAgents.ts`](../apps/web/src/modules/ai-actions/presentation/hooks/useAgents.ts)
- [`src/modules/ai-actions/presentation/pages/AiActionsPage.deepLink.spec.tsx`](../apps/web/src/modules/ai-actions/presentation/pages/AiActionsPage.deepLink.spec.tsx)
- [`src/modules/ai-actions/presentation/pages/AiActionsPage.spec.tsx`](../apps/web/src/modules/ai-actions/presentation/pages/AiActionsPage.spec.tsx)
- [`src/modules/ai-actions/presentation/utils/agentForm.spec.ts`](../apps/web/src/modules/ai-actions/presentation/utils/agentForm.spec.ts)
- [`src/modules/ai-actions/presentation/utils/agentForm.ts`](../apps/web/src/modules/ai-actions/presentation/utils/agentForm.ts)
- [`src/modules/ai-actions/presentation/utils/agentWorkDisplay.spec.ts`](../apps/web/src/modules/ai-actions/presentation/utils/agentWorkDisplay.spec.ts)
- [`src/modules/ai-actions/presentation/utils/agentWorkDisplay.ts`](../apps/web/src/modules/ai-actions/presentation/utils/agentWorkDisplay.ts)
- [`src/shared/components/forms/EventTypesField.tsx`](../apps/web/src/shared/components/forms/EventTypesField.tsx)
- [`src/shared/i18n/locales/en/aiActions.json`](../apps/web/src/shared/i18n/locales/en/aiActions.json)
- [`src/shared/i18n/locales/es/aiActions.json`](../apps/web/src/shared/i18n/locales/es/aiActions.json)
- [`src/shared/i18n/locales/pt-BR/aiActions.json`](../apps/web/src/shared/i18n/locales/pt-BR/aiActions.json)
- [`src/shared/utils/webhookUrl.spec.ts`](../apps/web/src/shared/utils/webhookUrl.spec.ts)
- [`src/shared/utils/webhookUrl.ts`](../apps/web/src/shared/utils/webhookUrl.ts)

**Contrato compartilhado** em `packages/`

- [`shared-types/src/agent-queue.ts`](../packages/shared-types/src/agent-queue.ts)

</details>
