-- Para operação autorizada no banco inteiro. Só totais, sem IDs, URLs ou corpos.
-- Preferir réplica com o schema do Pingo. Uma fila em trânsito é normal.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '5s';
SET LOCAL TIME ZONE 'UTC';

-- Linhas de antes da migração podem não ter ordinal.
SELECT ordinal IS NULL AS legado, count(*) AS sem_sequencia,
       min(created_at) AS mais_antigo_utc
FROM account_event WHERE seq IS NULL GROUP BY 1;

SELECT count(*) AS dispositivos_atrasados, sum(last_seq - relayed_seq) AS distancia
FROM device_event_stream WHERE relayed_seq < last_seq;

-- A data inclui o prazo da reserva do worker. Não indica, sozinha, uma falha.
SELECT CASE WHEN agent_id IS NOT NULL THEN 'agente'
            WHEN device_id IS NOT NULL THEN 'dispositivo' ELSE 'conta' END AS destino,
       status, last_status_code, count(*) AS entregas,
       count(*) FILTER (WHERE status = 'PENDING' AND next_attempt_at <= now()) AS vencidas,
       count(*) FILTER (WHERE status = 'PENDING' AND created_at <= now() - interval '6 days') AS risco_retencao,
       min(created_at) AS mais_antiga_utc
FROM webhook_delivery GROUP BY 1, 2, 3 ORDER BY 1, 2, 3;

SELECT status, via, count(*) AS trabalhos,
       count(*) FILTER (WHERE status IN ('gathering','queued') AND due_at <= now()) AS aguardando,
       count(*) FILTER (WHERE status = 'delivered' AND expires_at <= now()) AS expirados
FROM agent_work WHERE status IN ('gathering','held','queued','sending','delivered')
GROUP BY 1, 2 ORDER BY 1, 2;

-- Candidatos à reconciliação. Comparar com a próxima varredura antes de agir.
SELECT coalesce(d.status::text, 'ausente') AS entrega, count(*) AS trabalhos,
       min(w.sent_at) AS envio_mais_antigo_utc
FROM agent_work w LEFT JOIN webhook_delivery d
  ON d.agent_id = w.agent_id AND d.event_id =
     CASE WHEN w.subject_type = 'action' THEN w.subject_id || ':decided' ELSE w.id END
WHERE w.status = 'sending' AND w.sent_at <= now() - interval '60 seconds'
  AND (d.id IS NULL OR (d.status <> 'PENDING' AND d.updated_at <= now() - interval '60 seconds'))
GROUP BY 1;

-- O envelope é limitado a 50. Trabalhos novos guardam todos os vínculos.
-- Versões anteriores ou a retenção em cascata podem explicar lacunas.
WITH amostra AS (
  SELECT w.id, w.event_count, count(e.event_id) AS vinculados
  FROM agent_work w LEFT JOIN agent_work_event e ON e.work_id = w.id
  WHERE w.subject_type <> 'action' AND w.created_at >= now() - interval '7 days'
  GROUP BY w.id, w.event_count
)
SELECT count(*) AS trabalhos_recentes,
       count(*) FILTER (WHERE event_count > 50) AS alem_do_limite,
       count(*) FILTER (WHERE vinculados < event_count) AS abaixo_do_esperado
FROM amostra;
-- Inclui as expirações sem HTTP (attempt = 0) e os fatos sem distribuição.
SELECT destination, outcome, http_code, count(*) AS registros,
       count(*) FILTER (WHERE outcome = 'expired' AND attempt = 0) AS expirados_sem_tentativa,
       min(started_at) AS inicio_mais_antigo_utc,
       max(finished_at) AS fim_mais_recente_utc
FROM delivery_attempt
WHERE started_at >= now() - interval '30 days' OR finished_at >= now() - interval '30 days'
GROUP BY 1, 2, 3 ORDER BY 1, 2, 3;

-- Um recibo HTTP pode ter encerrado o trabalho em modo compatível.
SELECT via, status, requires_confirmation,
       count(*) AS trabalhos,
       count(*) FILTER (WHERE delivered_at IS NOT NULL) AS recebidos,
       count(*) FILTER (WHERE confirmed_at IS NOT NULL) AS confirmados,
       count(*) FILTER (WHERE status = 'done' AND confirmed_at IS NULL) AS sem_confirmacao_registrada
FROM agent_work WHERE created_at >= now() - interval '7 days'
GROUP BY 1, 2, 3 ORDER BY 1, 2, 3;

-- Suspeitas, nunca um comando de replay. Habilitação de escuta pode ter mudado.
SELECT a.status, count(*) AS decisoes_sem_trabalho, min(a.updated_at) AS mais_antiga_utc
FROM ai_action a JOIN agent g ON g.id = a.agent_id AND g.account_id = a.account_id
WHERE a.mode = 'APPROVAL' AND a.updated_at >= now() - interval '7 days'
  AND ((a.status IN ('EXECUTED', 'FAILED', 'REFUSED') AND a.decided_at IS NOT NULL)
       OR a.status = 'EXPIRED')
  AND g.active AND g.deleted_at IS NULL AND g.queue_paused_at IS NULL
  AND coalesce(g.hears ->> 'action.decided', 'true') <> 'false'
  AND g.hears_since <= coalesce(a.decided_at, a.expires_at, a.created_at + interval '72 hours')
  AND NOT EXISTS (SELECT 1 FROM agent_work w
    WHERE w.account_id = a.account_id AND w.agent_id = a.agent_id
      AND w.subject_type = 'action' AND w.subject_id = a.id)
GROUP BY a.status;

-- Pendências já dentro da margem de um dia antes da limpeza diária.
SELECT 'device_event' AS origem, count(*) AS em_risco
FROM device_event e JOIN device_event_stream s ON s.device_id = e.device_id
WHERE e.seq > s.relayed_seq AND e.created_at < now() - interval '6 days'
UNION ALL
SELECT 'account_event', count(*) FROM account_event
WHERE seq IS NULL AND (type LIKE 'chat.message%' OR type LIKE 'email.%')
  AND created_at < now() - interval '29 days';
ROLLBACK;
