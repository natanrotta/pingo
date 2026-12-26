# Eventos, fila e histórico de execução dos agentes do Pingo

Base auditada em `origin/develop`, commit `1621b222464692d91c0b586f8c9fa43c5a820fe1`. Revisão local em `/Users/natanrotta/.codex/worktrees/cfe0/pingo`, branch `codex/agent-events-review`. As linhas abaixo apontam para o worktree com as correções. Não houve migração de banco.

## Decisão recomendada

Manter o registro transacional no PostgreSQL e a fila pg-boss. A prioridade é fechar dois intervalos sem recuperação garantida. Uma decisão pode ficar sem resposta para o agente depois de uma hora de indisponibilidade. Uma entrega pendente pode atingir a limpeza de sete dias. Ambos precisam de um registro durável da obrigação de entregar e do motivo de encerramento, respeitando o prazo dos dados temporários.

Para integrações que precisam comprovar conclusão, ativar `confirmsDone`, persistir o recebimento antes do 2xx, passar `workId` nas ferramentas e chamar `work_done` depois do processamento. Um 2xx isolado prova aceitação HTTP. O Pingo não observa o raciocínio nem a execução interna do agente externo.

| Pergunta | Fonte de verdade | Limite atual |
|---|---|---|
| O que aconteceu na conta? | `account_event` e `account_event_stream` | Filtros, retenção e projeções diferentes por leitor |
| Por que o agente acordou? | `agent_work` e `agent_work_event` | Um assunto reúne vários fatos. Só os 50 primeiros ficam vinculados |
| O destino recebeu? | `webhook_delivery` | Último resultado por entrega. O reenvio reaproveita a linha |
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
  J -->|"Resposta ao solicitante via job e recuperação limitada"| Q
```

1. **Escrita.** O produtor registra IDs, ator, origem, instante e atributos dentro da transação de negócio. Há caminhos em SQL além do helper em lotes de 1.000. A entrada de provedores como WhatsApp oficial e Instagram passa por casos de uso próprios. O contrato de entrega auditado aqui começa no Pingo, depois que a entrada foi aceita e persistida. Ver `A/core/database/append-account-event.ts:18–50`, `A/core/database/message-account-events.db.spec.ts:96–164`, `M/whatsapp-official/application/use-case/webhooks/receive-webhook.use-case.ts:61` e `M/instagram/application/use-case/webhooks/receive-instagram-webhook.use-case.ts:67`.
2. **Despertar e numerar.** O trigger avisa a conta. O relay lê até 10 páginas de 200 linhas confirmadas com `seq` nula, por `ordinal`. Na mesma transação, valida a versão de `last_seq`, numera, materializa entregas, resumos e trabalhos. Mesmo um evento sem destinatário consome sequência. `seq` ordena o feed publicado da conta. Não inferir essa ordem pelo relógio ou pelo ID. Ver `P/migrations/20270203000002_account_webhook/migration.sql:9–38`, `WH/application/use-case/account-webhooks/relay-account-events.use-case.ts:28–30,66–155,171–222` e `WH/infrastructure/repository/prisma-account-event-relay.repository.ts:151–218`.
3. **Executar.** Os jobs são solicitados depois da persistência. Há 4 relays e 32 entregadores concorrentes por processo no fluxo de contas. `event-sweep` procura contas e linhas pendentes a cada minuto, até 10.000 por categoria. Uma queda após o commit pode atrasar o envio. O estado persistido permite retomar. Ver `A/core/service/background/background-jobs.ts:39–55` e `WH/infrastructure/job/account-events.job.ts:21–132`.
4. **Dispositivo.** Caminho paralelo com `last_seq`, `relayed_seq` e corpo próprio por hook, como `onReceive`. A identidade segue `evt_<deviceId>_<seq>`. A recuperação inclui início e reconexão do listener. Não assumir a mesma varredura periódica da conta. Ver `WH/application/use-case/webhooks/relay-events.use-case.ts:34–47,99–134` e `WH/infrastructure/job/webhook.job.ts:30–42,110–128`.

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

**Agrupamento.** A chave lógica é conta, agente, tipo e ID do assunto. Há seis tipos, deal, contact, chat, device, batch e action. O upsert soma ocorrências, guarda tipos distintos na ordem e limita vínculos a 50. Por assunto pode haver um trabalho reunindo eventos e outro em trânsito. A decisão possui índice próprio. O envio confere a versão por `event_count` e grava `sending` junto com a entrega. Se outro fato entrou, remonta a mensagem. Ver `A/core/database/gather-agent-work.ts:38–116`, `P/migrations/20270204000000_agent_queue/migration.sql:59–91`, `R:362–505` e `A/core/database/agent-deliveries.ts:14–37`.

| Parâmetro | Padrão e efeito |
|---|---|
| `AGENT_QUEUE_QUIET_MS` e `AGENT_QUEUE_MAX_WAIT_MS` | 15 s sem novidade e teto de 60 s desde o primeiro fato comum. Atribuição, lead, transferência humana e espera usam 2 s. Lote usa silêncio de 15 s sem o mesmo teto |
| `AGENT_QUEUE_PARALLEL` | 5 assuntos simultâneos. O planejador examina até 100 candidatos vencidos |
| `AGENT_QUEUE_BRAKE_PER_HOUR` | 10 trabalhos por assunto por hora. Conversas recebidas e espera têm faixa própria com multiplicador 6. Lotes compartilham orçamento. Respostas de ação são isentas dos dois limites |
| `WEBHOOK_TIMEOUT_MS` | 5 s de timeout da requisição. Reserva do worker por timeout mais 30 s, rodada de até 10 s verificada entre envios |
| `WEBHOOK_MAX_ATTEMPTS` e `WEBHOOK_RETRY_BASE_DELAY_MS` | 8 tentativas totais, base de 10 s. Esperas de 10, 20, 40, 80, 160, 320 e 640 s, somando 21 min 10 s, fora HTTP e filas. Teto por espera de 1 h |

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
    delivered --> failed : oitava reserva expirou
    queued --> discarded : pausa ou expiração
    failed --> queued : reenvio
    discarded --> queued : reenvio
    no_answer --> queued : reenvio
    no_answer --> done : confirmação tardia
```

O diagrama mostra as transições principais. `work_next` retorna mensagem e `reservedUntil` ou indicação de pausa e próxima oportunidade. A presença de URL não impede o pull no caso de uso. Padronizar um modo por integração para evitar disputa. `work_done` pode chegar durante o envio, após falha ou após devolução do pull. Em trabalho concluído, admite preencher uma vez um resumo ausente. A API exibe `sending` e `gathering` já vencido como `queued`. O ADMIN pode reenviar failed, no_answer e discarded, preservando o ID, zerando tentativas e removendo o erro. Ver `AI/domain/entity/agent-work.entity.ts:36–87`, `AI/application/use-case/works/dispatch-agent-works.use-case.ts:35–64`, `take-next-work.use-case.ts:9–57`, `settle-agent-work.use-case.ts:16–89` e `R:111–114,515–690`.

**Pausa tem consequências.** Pausar o agente descarta espera e envio pendente. Desativá-lo também cancela solicitações aplicáveis. Reabrir define novo `hears_since`. Eventos do intervalo não entram automaticamente. Pausar um webhook de conta pode deixar entregas antigas aguardando até a retenção. Mudar a URL do agente gera outro segredo e reinicia entregas pendentes para o destino atual. Coordenar a troca com o receptor e revisar o backlog antes de fazê-la. Ver `AI/application/use-case/agents/update-agent.use-case.ts:61–110` e `AI/infrastructure/repository/prisma-agents.repository.ts:172–254`.

### HTTP, confirmação e recuperação

1. Cada linha preserva a ordem da sua cabeça pendente. A partição é dispositivo e hook, webhook de conta ou agente e assunto. Os índices únicos usam dispositivo, sequência e hook ou destino e event_id. Uma falha bloqueia a respectiva linha até retry ou término. Ver `P/schema.prisma:919–961` e `D:231–258,289–407`.
2. O POST valida o destino HTTPS e a porta permitida (443 ou a partir de 1024), verifica endereço de saída e bloqueia redirecionamentos. `X-Event-Id` identifica a mensagem. `X-Timestamp` é o segundo Unix da tentativa. `X-Signature` contém `sha256=<hex>` do HMAC-SHA256 de `timestamp.rawBody`. Comparar sobre os bytes recebidos, validar janela de tempo e conferir o ID no corpo assinado. Os cabeçalhos opcionais `webhook-id`, `webhook-timestamp` e `webhook-signature` com segredo do receptor não são enviados no fluxo atual de agente. Ver `WH/infrastructure/provider/http-webhook-sender.ts:45–103`, `hmac-signer.ts:3–43` e `WH/application/use-case/agent-webhooks/deliver-agent-webhooks.use-case.ts:68–97`.
3. Timeout, rede, DNS transitório, 408, 429 e 5xx admitem retry. Conta e agente também toleram 401/403 durante rotação. Uma falha permanente ou esgotamento termina em `DEAD`. No agente, 410 ou 20 falhas terminais consecutivas acionam pausa e aviso aos administradores. Falha do próprio job tem reagendamento separado em `A/core/provider/queue/run-or-ask-again.ts`.
4. Uma queda depois do efeito remoto e antes da gravação de `DELIVERED` pode repetir o POST. O receptor deve gravar a entrada com unicidade por destino e eventId antes de devolver 2xx, processar em segundo plano, deduplicar o efeito e responder sucesso em repetições já recebidas. Para reprocessar uma falha interna do consumidor, retomar sua entrada persistida. Reenviar o mesmo ID pode apenas confirmar o recebimento anterior.
5. A varredura de trabalhos procura até 1.000 casos de `sending` sem entrega ou com entrega terminal estabilizada há 60 s, reconcilia o estado, expira reservas, descarta trabalhos em espera ou envio vencidos há sete dias ou com agente indisponível e desperta até 10.000 filas. Entrega ausente volta à fila como sem URL. A reconciliação não reconstrói automaticamente toda a timeline de webhook. Ver `AI/application/use-case/works/sweep-agent-works.use-case.ts:8–49` e `R:642–751`.

### Execução e histórico de ações

O agente externo acessa ferramentas MCP. A camada pública valida a origem do trabalho por conta e agente, procura chamada equivalente pela ferramenta e argumentos estáveis, aplica política e registra a ação. Solicitações pendentes podem ser aprovadas, recusadas, expirar ou ser canceladas. A execução pode terminar em sucesso, falha ou `unconfirmed`. Ocorre revisão humana quando uma execução interrompida por 10 minutos pode ter produzido efeito. Handoffs acompanham o atendimento humano. A resposta da decisão é enfileirada separadamente. Uma mensagem agendada ainda pode falhar depois de a ação de agendar ter sido executada.

A unicidade parcial de `work_call` protege estados em andamento e concluídos elegíveis. Permite novas chamadas após falha, recusa, expiração ou cancelamento. Sem `workId` a correlação pode faltar. A ação detalhada reúne timeline e origem. A fila mostra uma amostra de 5 eventos e até 20 ações. Usa paginação descendente por criação e ID, com filtro de abertos e páginas de 30 itens por padrão, até 100 (ver `AI/application/dto/agent-work.dto.ts:3–20`). A consulta de atividade de contato ou negócio possui outro recorte.

Evidências em `M/public-api/application/action/agent-action.ts:136–161,234–249`, `AI/application/use-case/actions/find-work-call.use-case.ts:39–59`, `run-agent-action.use-case.ts:60–88,116–178,245–324`, `run-approved-action.use-case.ts:45–84`, `get-ai-action.use-case.ts:39–70`, `P/migrations/20270207000000_ai_action_work/migration.sql:16–25` e `R:49–74,145–181,203–266`.

## 4. Achados e mudanças aplicadas

P1 indica risco de perder uma obrigação, encerrar incorretamente ou repetir um efeito. P2 indica risco de atraso, inconsistência de contrato ou operação difícil. Os cenários descrevem comportamento do código em condições específicas. Não há dados de incidência em produção.

### Corrigido neste worktree

| Prioridade | Cenário e evidência | Mudança e verificação |
|---|---|---|
| P1 | O worker A perde a reserva, B assume e conclui, A chega atrasado e sobrescreve o resultado pelo ID. Isso também podia acionar pausa ou timeline incorreta. `D:231–258,361–406`, `WH/application/service/line-deliverer.ts:98–151` | A reserva retorna a linha do próprio UPDATE. O resultado exige PENDING, ID, tentativa e prazo da mesma reserva. Só quem persistiu chama a finalização. Coberto em `prisma-webhook-deliveries.repository.db.spec.ts` e `deliver-agent-webhooks.use-case.spec.ts` |
| P1 | Ao expirar um trabalho, a remoção por assunto podia excluir o POST de outro trabalho em envio. A reconciliação também aceitava dois formatos de ID para qualquer assunto. `R:662–729` | Seleção exata por agente e ID externo conforme o tipo. Regressão com dois trabalhos do mesmo assunto em `prisma-agent-works.repository.db.spec.ts` |
| P1 | Na rotação de URL, leituras separadas podiam combinar endereço e segredo de versões distintas. O retorno anterior podia interferir no retry. `AI/infrastructure/repository/prisma-agents.repository.ts:215–254` | Uma leitura de destino ativo e segredo por conta e agente. Limpeza de erro e código em rotação e novo envio. Teste em `WH/infrastructure/repository/agent-queue.db.spec.ts:511–556`. Uma requisição já emitida continua fora do controle da transação |
| P1 | Uma decisão anterior à retomada podia ser notificada por job atrasado ou atualização posterior da ação. `AI/application/use-case/actions/queue-action-webhook.use-case.ts:30–46` e `AI/infrastructure/repository/prisma-ai-actions.repository.ts:622–646` | Verificação pelo instante da decisão ou expiração nos dois caminhos. Testes do caso de uso e repositório |
| P2 | Um limite pequeno de varredura podia privilegiar retries futuros sobre linhas vencidas. A primeira espera podia exceder o teto configurado. `D:289–355`, `WH/application/service/agent-gatherer.ts:283–309` | Ordenar cabeças por prazo antes do limite e aplicar o teto na primeira janela comum. Testes com limite reduzido e silêncio maior que a espera máxima |
| P2 | Um evento expirado entre duas leituras fazia um conjunto parcial parecer completo e permitia inferir contato incorreto. A prévia usava outra ordem. `AI/application/service/agent-work-messages.ts:79–107` e `R:59–72` | Contar linhas efetivamente encontradas antes do filtro de permissão, usar sequência na prévia e ajustar descrições MCP. Testes de expiração e tipos agendados |
| P2 | Durante retry o painel mostrava tentativas antigas e horário do agrupamento. Contagem confundia tipos distintos e prévia. `R:203–266`, `W/components/AgentQueueTab.tsx:35–128` | Consulta em lote só dos metadados de entregas pendentes da página. Próxima verificação pode ser fim da reserva. Estado da fila atualizado, alerta de dados antigos, contagem total e cópia do ID. Testes de componentes e navegador |

### Riscos ainda abertos

| Prioridade | Falha possível e evidência | Medida recomendada |
|---|---|---|
| P1 | A ação termina e o processo morre antes de solicitar a resposta. Recuperação limitada a 500 por rodada, entre 1 minuto e 1 hora desde atualização. Depois disso pode restar só a consulta `actions_get`. `AI/application/service/action-decided-notifier.ts:19–40` e `AI/application/use-case/actions/sweep-ai-actions.use-case.ts:14–27,45–78` | Gravar obrigação na transação terminal. Consumir por cursor até confirmar trabalho ou registrar exclusão justificada |
| P1 | A limpeza diária às 06 UTC filtra idade de criação inclusive para entregas PENDING e eventos de dispositivo ainda não distribuídos. Fatos de mensagem e e-mail expiram em 30 dias inclusive se não numerados. A cascata pode apagar vínculos. `A/core/service/background/daily.ts:24–48,98–111`, `D:409–416`, `M/events/infrastructure/repository/prisma-device-events.repository.ts:58–65` e `M/activity/infrastructure/repository/prisma-account-event-feed.repository.ts:193–210` | Alertar antes da expiração, encerrar explicitamente com motivo e conservar só evidência operacional permitida. Manter os sete dias dos corpos temporários conforme [política](operating-policy.md#L51) |
| P1 | O receptor responde 200 em memória e cai antes de persistir. Sem confirmação, o trabalho já está done. O inverso também ocorre quando há processamento e perda da resposta. `AI/application/use-case/works/settle-agent-work.use-case.ts:44–81` | Caixa de entrada durável no receptor, idempotência por efeito, confirmação explícita e reconciliação de resultados incertos |
| P2 | No 51º evento, o vínculo deixa de ser gravado. O feed recupera contexto enquanto disponível, mas pode ser impossível reconstruir a composição exata de um trabalho comum. `A/core/database/gather-agent-work.ts:95–116`, `S/agent-queue.ts:120` | Paginar referências autorizadas do trabalho com retenção explícita. Preservar o limite do envelope inicial |
| P2 | Um início de chat distribuído em duas páginas pode entrar duas vezes no agrupador. O conjunto que descarta repetições é local à chamada. Mudanças de titular antes do relay também alteram a seleção. `WH/application/service/agent-gatherer.ts:142–208` | Testar a fronteira de 200 linhas e persistir identidade lógica por destinatário. Formalizar se vale atribuição no fato ou na distribuição |
| P2 | Um destino que responde 429 a muitos agentes concentra novas tentativas no mesmo segundo. Só o último resultado fica disponível. `WH/application/service/line-deliverer.ts:102–161`, `P/schema.prisma:919–957` | Introduzir dispersão aleatória, respeitar Retry-After limitado e guardar histórico mínimo de tentativas. Avaliar a divergência com os alvos de 30/60/120 s da [política operacional](operating-policy.md#L21) antes de alterar defaults |

## 5. Padrões de tela

A entrada é `/ai-actions`. O histórico admite `?tab=history&action=<id>`. A administração usa `?tab=agents`, modal de edição e fila. Rotas sob `/api/ai` incluem `GET /agents/:id/works`, `POST /agents/:id/works/:workId/resend`, `POST /actions/list` e `GET /actions/:id`. Ver `W/pages/AiActionsPage.tsx:37–90`, `A/core/http/routes/action-permissions.ts:23–26` e `AI/infrastructure/route/ai-actions.routes.ts:41–81`.

| Área | Aplicado ou preservado | Evolução proposta |
|---|---|---|
| Dados e política | Usar `agentForm` e `apps/web/src/shared/utils/webhookUrl.ts` para HTTPS explícito, porta e limpeza de URL. Manter política separada da escuta | Mostrar impacto sobre pendências antes de salvar outra URL. Testar endereço salvo com evento de teste isolado |
| O que ele ouve | `AgentHearsFields` reutiliza `EventTypesField`, rótulo próprio para decisão, agrupamento por domínio e seletores de alcance. Com URL, oferecer confirmação. Sem URL, explicar pull e prazo | Prévia de exemplos sanitizados, escopo efetivo e motivo de inelegibilidade. Avisar que lista vazia amplia alcance |
| Fila | `AgentQueueTab` atualiza agente e trabalhos enquanto aberta, em intervalos de 30 s. Preserva dados em erro de atualização com aviso. `AgentWorkRow` empilha no celular, apresenta assunto, estado com texto, tentativas, horário, motivo e reenvio permitido | Filtros por estado e período, busca por ID, último HTTP, idade e histórico de tentativas. Não expor corpo, segredo ou URL completa em logs |
| Histórico | `AgentWorkEvents` é compartilhado com `AiActionWork`. Mostra tipos, total quando há várias ocorrências e `CopyButton` para workId. Traduções pt-BR, en e es | Navegar nos dois sentidos entre trabalho e ações. Diferenciar recebimento, confirmação, decisão e resultado. Indicar dados expirados ou parciais |

**Critério visual e de uso.** Manter componentes e tokens Chakra do projeto, texto além da cor, foco visível, nomes acessíveis para ícones e estados de carregamento, vazio e erro distintos. Validar teclado, leitor de tela, rótulos longos nos três idiomas e 390 px. O teste de navegador desta revisão cobre a largura da linha e a cópia de ID em português. Auditoria completa de acessibilidade e todas as combinações de idioma ainda estão pendentes.

## 6. Arquitetura proposta e migração

As etapas a seguir são propostas. Não foram criadas tabelas, novos endpoints públicos ou jobs de produção nesta revisão.

1. **Medir primeiro.** Monitorar idade máxima e p95 da numeração, fila vencida por tipo de destino, tempo até o primeiro 2xx e até work_done, DEAD, no_answer, pausas, efeitos incertos e volume próximo da retenção. Usar métricas de baixa cardinalidade e IDs só em logs com escopo autorizado. Registrar a configuração efetiva sem segredos.
2. **Criar outbox de decisões no PostgreSQL.** Inserir `account_id, agent_id, action_id, event_id, occurred_at, status, next_attempt_at` na mesma transação da transição elegível. Chave única por agente e ID lógico. O worker revalida conta, acesso, pausa e data, cria ou encontra o trabalho e marca a obrigação atendida na mesma transação. Registrar exclusão com motivo quando aplicável. Manter o job rápido como sinal e a varredura como recuperação sem janela fixa de uma hora.
3. **Separar obrigação e tentativas.** Manter `webhook_delivery` como estado atual. Adicionar uma geração monotônica para cada rotação ou reenvio e tabela de tentativas por entrega, geração e número. Guardar tempos, classe de erro, status HTTP e prazo, sem copiar o corpo. Uma resposta de geração antiga não pode finalizar a atual. Registrar expiração antes da purga e expor somente metadados permitidos. Não aumentar a retenção de conteúdo.
4. **Evoluir o contrato por adesão.** Preservar v1, IDs e assinaturas existentes. Em v2 acrescentar versão, contagem visível, indicador de truncamento, motivo de indisponibilidade e cursor opaco para `work_events`. Conservar referências autorizadas além das 50 iniciais durante o prazo aplicável. Revalidar escopo e canal em cada página. Tratar fatos já apagados como indisponíveis. Evitar revelar contagens restritas.
5. **Implantar gradualmente.** Índices e campos aditivos primeiro. Escrita paralela dos metadados, comparação sem emitir outro POST e leitura por grupo piloto de contas. Preencher somente lacunas comprováveis e autorizadas. Não reenviar o intervalo de pausa ou toda a base histórica. Na reversão, desligar o novo consumidor, preservar registros para conciliação e retomar o caminho antigo após conferir IDs já processados. Nunca operar dois despachantes independentes para a mesma obrigação.

### Referências comparadas com o Pingo

- A [orientação da AWS sobre transactional outbox](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html) fundamenta registrar fato e alteração juntos. O fluxo de conta já adota esse princípio. A resposta de decisão ainda depende de um passo posterior.
- A [documentação do PostgreSQL sobre NOTIFY](https://www.postgresql.org/docs/17/sql-notify.html) explica entrega após commit e agrupamento de notificações iguais. Manter o listener como acelerador e as tabelas como fonte de recuperação.
- A [documentação de webhooks da Stripe](https://docs.stripe.com/webhooks#handle-duplicate-events) recomenda deduplicar IDs recebidos e processar de forma assíncrona. No Pingo isso se aplica ao ID do envelope por destino, preservando as correlações internas.
- A [especificação Standard Webhooks](https://github.com/standard-webhooks/standard-webhooks/blob/main/spec/standard-webhooks.md) orienta identificação, timestamp, assinatura e tratamento de falhas. O agente hoje recebe o esquema X-* do Pingo. Oferecer o esquema padrão como opção versionada em vez de trocar assinaturas silenciosamente.
- A [Amazon Builders’ Library sobre timeout e retries](https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/) explica por que atrasos idênticos concentram carga. Medir latência real, manter limites e testar jitter com relógio e aleatoriedade controlados.
- O [padrão de abas WAI-ARIA](https://www.w3.org/WAI/ARIA/apg/patterns/tabs/) orienta foco, seleção, associação do painel e navegação pelas setas. Usá-lo como roteiro para validar as abas do modal e da página.

## 7. Diagnóstico e aceite

Executar [diagnostico-eventos-agentes.sql](diagnostico-eventos-agentes.sql) com acesso operacional autorizado, preferencialmente em réplica. As seis consultas são somente leitura, agregadas para o banco inteiro e limitadas a 5 s cada. Comparar duas amostras separadas por ao menos uma varredura. Uma reserva em andamento, um filtro de acesso ou um salto de sequência isolado não provam perda de evento.

1. Se há fatos sem sequência acumulando, conferir worker, listener, conectividade e pg-boss. Se o atraso for de dispositivo, conferir o relay correspondente.
2. Se o feed avançou sem trabalho, verificar módulos, canal, data de escuta, autoria, responsável, lote e pausa. Para resposta de decisão, verificar ação e janela do job específico.
3. Se existe trabalho, verificar freio, URL, reservas, `next_attempt_at` e código HTTP. Diante de 401/403 conferir a versão do segredo. Diante de 410 confirmar o destino antes de retomar. Investigar entregas com seis dias imediatamente.
4. Para 2xx sem efeito, consultar primeiro a entrada durável do receptor e as ações ligadas ao workId. Reconciliar efeitos incertos antes de um reenvio administrativo. Registrar operador e justificativa.

**Verificação executada localmente.** PostgreSQL 17 descartável, dependências do lockfile, tipos compartilhados compilados e cliente Prisma gerado. A seleção da API passou em 1.178 testes de 136 arquivos. A seleção web passou em 165 testes de 13 arquivos. TypeScript na API, web e E2E, ESLint dos fontes alterados e `git diff --check` passaram. O SQL rodou no banco de testes e no banco local do E2E. Nenhum desses resultados mede tráfego real.

```sh
# Na raiz, apontar API_TEST_DATABASE_URL exclusivamente para o banco descartável migrado.
yarn shared:build
yarn workspace @pingo/api type-check
yarn workspace @pingo/web type-check
yarn workspace @pingo/api test src/modules/webhooks src/modules/ai-actions src/modules/activity src/modules/events src/test/architecture src/core/database/account-event-writes src/core/database/message-account-events src/core/service/background/daily src/modules/public-api/application/service/agents-tools src/modules/public-api/application/service/events-tools src/modules/public-api/application/service/mcp-catalog src/modules/public-api/infrastructure/provider/mcp-handler src/core/http/routes/action-permissions src/modules/conversations/infrastructure/repository/prisma-scheduled-messages
yarn workspace @pingo/web test src/modules/ai-actions src/modules/webhooks src/shared/utils/webhookUrl src/shared/components/forms/EventTypesField
# Com API local de teste, seed e sessão de teste válidos
(cd apps/web && E2E_RETRIES=0 yarn playwright test ai-actions/agent-queue.spec.ts)
```

O Chromium passou no setup e em **um cenário funcional** em `apps/web/e2e/tests/ai-actions/agent-queue.spec.ts`. O cenário cria agente via API, rejeita porta inválida na tela, configura escuta e alcance pelo teclado, cria contato, espera a fila, verifica o layout móvel e compara o ID copiado com a API. O primeiro login a frio falhou. `apps/web/e2e/fixtures/api-client.ts:117–139` espera token imediato, mas `M/auth/infrastructure/controller/auth.controller.ts:53–77` inicia um desafio. Foi usada uma sessão local da conta de seed pelo login rápido de desenvolvimento. A autenticação do produto e o fixture compartilhado ficaram intactos. A suíte completa do monorepo e integrações com receptores externos não foram executadas.

| Critério de aceite | Evidência atual ou teste ainda necessário |
|---|---|
| Um resultado antigo não muda entrega retomada, ação ou fila. Uma expiração preserva outro envio do mesmo assunto | Coberto por testes de repositório PostgreSQL e entregador |
| Rotação não mistura URL e segredo na leitura. A pendência mostra tentativas, erro e próximo prazo. Pausa não reproduz decisão anterior | Coberto por testes de rotação, decisão e componentes |
| 100 fatos do lote mostram 50 eventos e indicam os demais. Retenção concorrente não produz ID comum enganoso. Módulos limitam os dados | Coberto em `agent-queue.db.spec.ts:319–338,640–682` e `agent-work-messages.spec.ts` |
| Uma interrupção superior a uma hora deixa cada decisão elegível com exatamente um trabalho lógico ou motivo explícito | Pendente da outbox. Simular queda antes de publicar, backlog superior a 500, retomada e concorrência de workers |
| Nenhuma obrigação expira sem diagnóstico e nenhum corpo temporário excede o prazo por causa da recuperação | Pendente de registro de expiração. Testar virada diária nos limites de 7 e 30 dias e cascatas |
| Uma falha entre POST e gravação local pode repetir a entrega sem duplicar o efeito remoto | Pendente de teste com receptor controlado, perda de resposta, confirmação tardia e colisão entre push e pull |
| O painel distingue processamento, confirmação e falha em todos os idiomas e larguras | Pendente de navegação completa por teclado, leitor de tela, histórico de tentativas e validação visual nos três idiomas |

<details>
<summary>Índice dos 53 arquivos de código, traduções e testes desta revisão</summary>

**API** em `apps/api/src/`

- [`core/database/agent-deliveries.ts`](../apps/api/src/core/database/agent-deliveries.ts)
- [`modules/ai-actions/application/service/agent-work-messages.spec.ts`](../apps/api/src/modules/ai-actions/application/service/agent-work-messages.spec.ts)
- [`modules/ai-actions/application/service/agent-work-messages.ts`](../apps/api/src/modules/ai-actions/application/service/agent-work-messages.ts)
- [`modules/ai-actions/application/use-case/actions/queue-action-webhook.use-case.spec.ts`](../apps/api/src/modules/ai-actions/application/use-case/actions/queue-action-webhook.use-case.spec.ts)
- [`modules/ai-actions/application/use-case/actions/queue-action-webhook.use-case.ts`](../apps/api/src/modules/ai-actions/application/use-case/actions/queue-action-webhook.use-case.ts)
- [`modules/ai-actions/application/use-case/agents/create-agent.use-case.spec.ts`](../apps/api/src/modules/ai-actions/application/use-case/agents/create-agent.use-case.spec.ts)
- [`modules/ai-actions/application/use-case/agents/update-agent.use-case.spec.ts`](../apps/api/src/modules/ai-actions/application/use-case/agents/update-agent.use-case.spec.ts)
- [`modules/ai-actions/domain/repository/agents-repository.interface.ts`](../apps/api/src/modules/ai-actions/domain/repository/agents-repository.interface.ts)
- [`modules/ai-actions/infrastructure/repository/prisma-agent-works.repository.db.spec.ts`](../apps/api/src/modules/ai-actions/infrastructure/repository/prisma-agent-works.repository.db.spec.ts)
- [`modules/ai-actions/infrastructure/repository/prisma-agent-works.repository.ts`](../apps/api/src/modules/ai-actions/infrastructure/repository/prisma-agent-works.repository.ts)
- [`modules/ai-actions/infrastructure/repository/prisma-agents.repository.ts`](../apps/api/src/modules/ai-actions/infrastructure/repository/prisma-agents.repository.ts)
- [`modules/ai-actions/infrastructure/repository/prisma-ai-actions.repository.db.spec.ts`](../apps/api/src/modules/ai-actions/infrastructure/repository/prisma-ai-actions.repository.db.spec.ts)
- [`modules/ai-actions/infrastructure/repository/prisma-ai-actions.repository.ts`](../apps/api/src/modules/ai-actions/infrastructure/repository/prisma-ai-actions.repository.ts)
- [`modules/ai-actions/test/in-memory-agents.repository.ts`](../apps/api/src/modules/ai-actions/test/in-memory-agents.repository.ts)
- [`modules/public-api/application/service/agents-tools.service.ts`](../apps/api/src/modules/public-api/application/service/agents-tools.service.ts)
- [`modules/public-api/application/service/events-tools.service.spec.ts`](../apps/api/src/modules/public-api/application/service/events-tools.service.spec.ts)
- [`modules/public-api/application/service/events-tools.service.ts`](../apps/api/src/modules/public-api/application/service/events-tools.service.ts)
- [`modules/webhooks/application/service/agent-gatherer.spec.ts`](../apps/api/src/modules/webhooks/application/service/agent-gatherer.spec.ts)
- [`modules/webhooks/application/service/agent-gatherer.ts`](../apps/api/src/modules/webhooks/application/service/agent-gatherer.ts)
- [`modules/webhooks/application/service/line-deliverer.ts`](../apps/api/src/modules/webhooks/application/service/line-deliverer.ts)
- [`modules/webhooks/application/use-case/account-webhooks/deliver-account-webhooks.use-case.spec.ts`](../apps/api/src/modules/webhooks/application/use-case/account-webhooks/deliver-account-webhooks.use-case.spec.ts)
- [`modules/webhooks/application/use-case/agent-webhooks/deliver-agent-webhooks.use-case.spec.ts`](../apps/api/src/modules/webhooks/application/use-case/agent-webhooks/deliver-agent-webhooks.use-case.spec.ts)
- [`modules/webhooks/application/use-case/agent-webhooks/deliver-agent-webhooks.use-case.ts`](../apps/api/src/modules/webhooks/application/use-case/agent-webhooks/deliver-agent-webhooks.use-case.ts)
- [`modules/webhooks/application/use-case/webhooks/deliver-webhooks.use-case.spec.ts`](../apps/api/src/modules/webhooks/application/use-case/webhooks/deliver-webhooks.use-case.spec.ts)
- [`modules/webhooks/domain/entity/webhook-delivery.entity.ts`](../apps/api/src/modules/webhooks/domain/entity/webhook-delivery.entity.ts)
- [`modules/webhooks/domain/repository/webhook-deliveries-repository.interface.ts`](../apps/api/src/modules/webhooks/domain/repository/webhook-deliveries-repository.interface.ts)
- [`modules/webhooks/infrastructure/repository/account-event-delivery.db.spec.ts`](../apps/api/src/modules/webhooks/infrastructure/repository/account-event-delivery.db.spec.ts)
- [`modules/webhooks/infrastructure/repository/agent-queue.db.spec.ts`](../apps/api/src/modules/webhooks/infrastructure/repository/agent-queue.db.spec.ts)
- [`modules/webhooks/infrastructure/repository/prisma-webhook-deliveries.repository.db.spec.ts`](../apps/api/src/modules/webhooks/infrastructure/repository/prisma-webhook-deliveries.repository.db.spec.ts)
- [`modules/webhooks/infrastructure/repository/prisma-webhook-deliveries.repository.ts`](../apps/api/src/modules/webhooks/infrastructure/repository/prisma-webhook-deliveries.repository.ts)
- [`modules/webhooks/test/mock-webhook-deliveries.repository.ts`](../apps/api/src/modules/webhooks/test/mock-webhook-deliveries.repository.ts)
- [`modules/webhooks/test/webhook-delivery.factory.ts`](../apps/api/src/modules/webhooks/test/webhook-delivery.factory.ts)

**Web e Playwright** em `apps/web/`

- [`e2e/tests/ai-actions/agent-queue.spec.ts`](../apps/web/e2e/tests/ai-actions/agent-queue.spec.ts)
- [`src/modules/ai-actions/presentation/components/AgentHearsFields.tsx`](../apps/web/src/modules/ai-actions/presentation/components/AgentHearsFields.tsx)
- [`src/modules/ai-actions/presentation/components/AgentModal.spec.tsx`](../apps/web/src/modules/ai-actions/presentation/components/AgentModal.spec.tsx)
- [`src/modules/ai-actions/presentation/components/AgentQueueTab.tsx`](../apps/web/src/modules/ai-actions/presentation/components/AgentQueueTab.tsx)
- [`src/modules/ai-actions/presentation/components/AgentWorkEvents.tsx`](../apps/web/src/modules/ai-actions/presentation/components/AgentWorkEvents.tsx)
- [`src/modules/ai-actions/presentation/components/AgentWorkRow.tsx`](../apps/web/src/modules/ai-actions/presentation/components/AgentWorkRow.tsx)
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
