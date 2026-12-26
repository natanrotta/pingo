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

-- O limite contratual é 50. Cascata da retenção também remove vínculos.
WITH amostra AS (
  SELECT w.id, w.event_count, count(e.event_id) AS vinculados
  FROM agent_work w LEFT JOIN agent_work_event e ON e.work_id = w.id
  WHERE w.subject_type <> 'action' AND w.created_at >= now() - interval '7 days'
  GROUP BY w.id, w.event_count
)
SELECT count(*) AS trabalhos_recentes,
       count(*) FILTER (WHERE event_count > 50) AS alem_do_limite,
       count(*) FILTER (WHERE vinculados < least(event_count, 50)) AS abaixo_do_esperado
FROM amostra;
ROLLBACK;
