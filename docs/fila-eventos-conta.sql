-- Fotografia operacional de UMA conta. Uso administrativo com permissão de leitura.
-- psql -X -v conta=... [-v evento=...] -f docs/fila-eventos-conta.sql
-- evento é o ID externo enviado ou o workId. Não imprime corpo, URL ou segredo.
-- Prefira réplica. O filtro de conta não substitui autorização.
\set ON_ERROR_STOP on
\if :{?conta}
\else
  \echo 'Informe o identificador da conta com -v conta=...'
  \quit
\endif
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL TIME ZONE 'UTC';
SET LOCAL statement_timeout = '5s';

-- 1. Antes da entrega. Distância de cursores pode incluir eventos sem destino.
SELECT now() AS observado_utc, a.deleted_at IS NOT NULL AS conta_excluida,
       coalesce(s.last_seq,0) AS ultima_seq_publicada,
       (SELECT count(*) FROM account_event WHERE account_id=a.id AND seq IS NULL) AS sem_seq,
       (SELECT min(created_at) FROM account_event WHERE account_id=a.id AND seq IS NULL) AS sem_seq_desde,
       (SELECT count(*) FROM account_event_batch WHERE account_id=a.id AND due_at<=now()) AS lotes_vencidos,
       (SELECT coalesce(sum(ds.last_seq-ds.relayed_seq),0)
          FROM device d JOIN device_event_stream ds ON ds.device_id=d.id
         WHERE d.account_id=a.id) AS distancia_dispositivos
FROM account a LEFT JOIN account_event_stream s ON s.account_id=a.id
WHERE a.id=:'conta';

SELECT origem, disposition, count(*) AS fatos_24h, max(published_at) AS ultimo_utc
FROM (
  SELECT 'conta' AS origem, disposition, published_at FROM account_event
  WHERE account_id=:'conta' AND published_at >= now()-interval '24 hours'
  UNION ALL
  SELECT 'dispositivo', e.disposition,e.published_at FROM device_event e
  JOIN device d ON d.id=e.device_id WHERE d.account_id=:'conta'
    AND e.published_at >= now()-interval '24 hours'
) fatos GROUP BY origem, disposition ORDER BY origem, disposition;

-- 2. Uma linha por fila lógica com pendência. Só a primeira está em disputa.
-- O prazo pode ser reserva, espera inicial ou retry. O indicador de habilitação
-- usa os módulos atuais. Não testa segredo, URL, DNS ou estado do consumidor.
WITH modulos AS (
  SELECT key FROM account_feature WHERE account_id=:'conta'
), filas AS (
  SELECT 'conta' AS tipo, w.id AS destino,
         w.paused_at IS NOT NULL AS pausada,
         EXISTS (SELECT FROM modulos WHERE key='DEVICE_WEBHOOKS') AS habilitada
  FROM account_webhook w WHERE w.account_id=:'conta'
  UNION ALL
  SELECT 'dispositivo', d.id, false,
         EXISTS (SELECT FROM modulos WHERE key='DEVICE_WEBHOOKS')
         AND EXISTS (SELECT FROM modulos WHERE key=CASE WHEN d.type='WHATSAPP' THEN 'WHATSAPP_QR' ELSE d.type::text END)
  FROM device d WHERE d.account_id=:'conta'
  UNION ALL
  SELECT 'agente', g.id, g.queue_paused_at IS NOT NULL,
         g.active AND g.deleted_at IS NULL AND
         (SELECT count(*) FROM modulos WHERE key IN ('AI_ACTIONS','MCP'))=2
  FROM agent g WHERE g.account_id=:'conta'
), pendentes AS (
  SELECT f.tipo, f.destino, d.hook AS linha, f.pausada, f.habilitada,
         d.id, d.event_seq, d.created_at, d.cycle, d.attempts, d.claim_id,
         d.next_attempt_at, d.last_status_code,
         coalesce(d.event_id,'evt_'||d.device_id||'_'||d.event_seq) AS evento
  FROM filas f JOIN webhook_delivery d ON
       (f.tipo='conta' AND d.account_webhook_id=f.destino)
    OR (f.tipo='dispositivo' AND d.device_id=f.destino)
    OR (f.tipo='agente' AND d.agent_id=f.destino)
  WHERE d.status='PENDING'
), cabecas AS (
  SELECT *, row_number() OVER (PARTITION BY tipo,destino,linha ORDER BY event_seq,id) AS pos,
         count(*) OVER (PARTITION BY tipo,destino,linha) AS total,
         min(created_at) OVER (PARTITION BY tipo,destino,linha) AS mais_antiga
  FROM pendentes
)
SELECT tipo, destino, linha, total, total-1 AS atras_da_primeira, mais_antiga,
       count(*) OVER () AS filas_da_conta, sum(total) OVER () AS pendentes_da_conta,
       mais_antiga <= now()-interval '6 days' AS risco_retencao,
       evento, id AS entrega, cycle AS ciclo, attempts AS reservas, last_status_code, next_attempt_at AS prazo_utc,
       pausada, habilitada AS modulos_e_atividade,
       CASE WHEN claim_id IS NOT NULL AND next_attempt_at<=now() THEN 'reserva vencida'
            WHEN claim_id IS NOT NULL THEN 'em envio'
            WHEN pausada OR NOT habilitada THEN 'suspensa'
            WHEN next_attempt_at<=now() THEN 'pronta pelo prazo'
            WHEN attempts>0 THEN 'retry agendado'
            ELSE 'envio agendado' END AS primeira
FROM cabecas WHERE pos=1
ORDER BY mais_antiga, tipo, destino, linha LIMIT 100;

-- 3. Resultados registrados nas últimas 24 h. Contar uma expiração e uma
-- interrupção como dois POSTs seria incorreto. O trigger também registra
-- expiração sem envio. Uma mesma entrega pode ter vários resultados.
SELECT destination, outcome, http_code, count(*) AS registros,
       count(DISTINCT delivery_id) AS entregas_http_distintas,
       count(*) FILTER (WHERE attempt=0) AS sem_tentativa,
       count(*) FILTER (WHERE attempt>3) AS acima_de_tres,
       max(finished_at) AS ultimo_utc
FROM delivery_attempt WHERE account_id=:'conta'
  AND finished_at >= now()-interval '24 hours'
GROUP BY 1,2,3 ORDER BY 1,2,3;

-- 4. Estoque aberto e encerramentos recentes dos agentes. O estado atual
-- muda com o reenvio. Uma confirmação tardia pode substituir no_answer.
SELECT status, via, requires_confirmation, count(*) AS trabalhos,
       count(*) FILTER (WHERE confirmed_at IS NOT NULL) AS confirmados,
       count(*) FILTER (WHERE status='done' AND confirmed_at IS NULL) AS concluidos_sem_confirmacao,
       count(*) FILTER (WHERE status='delivered' AND expires_at<=now()) AS prazo_vencido,
       min(due_at) FILTER (WHERE status IN ('queued','gathering','held')) AS primeiro_prazo_utc
FROM agent_work WHERE account_id=:'conta' AND
  (status IN ('gathering','held','queued','sending','delivered')
   OR finished_at>=now()-interval '24 hours')
GROUP BY 1,2,3 ORDER BY 1,2,3;

-- As pendências dos provedores têm orçamento próprio. Nenhum corpo em claro.
SELECT source, state, attempts, count(*) AS entradas, min(due_at) FILTER (WHERE finished_at IS NULL) AS proxima
FROM event_inbox WHERE account_id=:'conta' AND
 (finished_at IS NULL OR finished_at>=now()-interval '24 hours')
GROUP BY 1,2,3 ORDER BY 1,2,3;

SELECT id AS revisao,destination,destination_id,hook,reason,operator_id,created_at
FROM destination_revision WHERE account_id=:'conta'
ORDER BY created_at DESC,id DESC LIMIT 100;

-- 5. Histórico do ID informado. Um evento de conta pode abrir vários trabalhos.
-- Para lote, consultar o ID do resumo (batchId:lastSeq). Para decisão por push,
-- usar actionId:decided. Para pull, usar workId. Máximo de 100 linhas por saída.
\if :{?evento}
SELECT id AS fato, type, seq, occurred_at, created_at, batch_id, batch_event_id, published_at, disposition
FROM account_event WHERE account_id=:'conta' AND
  (id=:'evento' OR batch_event_id=:'evento' OR (type='chat.started' AND batch_id=:'evento'))
ORDER BY seq, id LIMIT 100;

SELECT e.device_id,e.seq,e.type,e.created_at,e.published_at,e.disposition
FROM device_event e JOIN device d ON d.id=e.device_id AND d.account_id=:'conta'
WHERE 'evt_'||e.device_id||'_'||e.seq=:'evento' LIMIT 1;

-- Mesmo sem tentativa, mostra se já existe entrega para o ID externo.
SELECT d.id AS entrega, coalesce(d.account_webhook_id,d.agent_id,d.device_id) AS destino,
       d.hook, d.event_type, d.event_seq, d.status, d.cycle, d.attempts, d.last_status_code,
       d.claim_id, CASE WHEN d.status='PENDING' THEN d.next_attempt_at END AS prazo_utc,
       d.created_at, d.updated_at
FROM webhook_delivery d
WHERE (d.event_id=:'evento' OR (d.device_id IS NOT NULL AND
       'evt_'||d.device_id||'_'||d.event_seq=:'evento'))
  AND (EXISTS (SELECT FROM account_webhook h WHERE h.id=d.account_webhook_id AND h.account_id=:'conta')
    OR EXISTS (SELECT FROM agent g WHERE g.id=d.agent_id AND g.account_id=:'conta')
    OR EXISTS (SELECT FROM device v WHERE v.id=d.device_id AND v.account_id=:'conta'))
ORDER BY d.created_at DESC,d.id LIMIT 100;

SELECT w.id AS trabalho, w.agent_id, w.status, w.via, w.cycle, w.attempts,
       w.sent_at, w.delivered_at, w.confirmed_at, w.finished_at,
       CASE WHEN w.subject_type='action' THEN w.subject_id||':decided'
            ELSE w.id END AS evento_push
FROM agent_work w WHERE w.account_id=:'conta' AND (
  w.id=:'evento' OR (w.subject_type='action' AND w.subject_id||':decided'=:'evento')
  OR EXISTS (
    SELECT FROM agent_work_event l JOIN account_event e ON e.id=l.event_id
    WHERE l.work_id=w.id AND e.account_id=w.account_id
      AND (e.id=:'evento' OR (e.type='chat.started' AND e.batch_id=:'evento'))))
ORDER BY w.created_at DESC,w.id LIMIT 100;

SELECT destination, destination_id, delivery_id, id AS registro, cycle, attempt,
       started_at, finished_at, outcome, http_code, next_at,
       CASE WHEN error ~ '^[a-z_]{1,48}$' THEN error END AS codigo
FROM delivery_attempt WHERE account_id=:'conta' AND event_id=:'evento'
ORDER BY started_at DESC, id DESC LIMIT 100;
\endif
ROLLBACK;
