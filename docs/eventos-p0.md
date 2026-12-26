# Operação dos eventos

A revisão parte de `origin/develop` em `12880a28`. O PostgreSQL mantém os fatos, os cursores, as entregas e as tentativas. O pg-boss agenda o trabalho. A conclusão de um job, o aceite HTTP do receptor e a confirmação de um agente são evidências distintas.

## Onde consultar

Em **Configurações → Webhooks → Ver operação**, o administrador com o módulo de webhooks pode examinar a conta ativa. O painel carrega sob demanda. A primeira página se atualiza a cada 15 segundos enquanto visível. As páginas seguintes permitem atualização manual. Os totais consideram os módulos e canais ativos na conta. Uma tentativa antiga sem evidência de escopo pode ficar oculta se o acesso for parcial. O filtro exato restringe a lista.

| Visão | O que verificar |
| --- | --- |
| Fila | Cada entrega pendente, da mais antiga à mais recente. A entrega à frente continua identificada ao filtrar pela segunda. Verifique o prazo, a reserva, o ciclo, o HTTP anterior, a suspensão e a idade. |
| Tentativas | Registro de reserva, aceite, retry, interrupção, expiração ou falha. A coluna de tentativas é o ordinal da reserva no ciclo. Zero significa que a eliminação pôde ocorrer sem envio. |
| Eventos | Fatos de conta e dispositivo, tipo, hora e decisão de distribuição. Uma decisão de encaminhar não comprova recebimento. Fatos históricos sem decisão ficam como desconhecidos. |
| Agentes | Trabalhos agrupados, retirada, envio, próxima data, prazo da resposta, conclusão e confirmação. Um agente pode concluir sem confirmação quando a configuração permitir. |
| Entradas | Dependências de Instagram, WhatsApp oficial e e-mail. Acompanhe a recuperação, a expiração e a remoção do corpo. |
| Alterações | Revisão da configuração, destino, hora, motivo e operador quando conhecido. O valor `system` indica ausência de operador registrado. |

A API de sessão usa `GET /api/account-webhooks/operations?view=queue`. As outras opções de `view` são `history`, `events`, `works`, `inbox` e `changes`. Filtros opcionais de igualdade incluem `state` (código interno), `destinationId`, `eventType` e `httpCode`. Nas alterações, o identificador da linha é a revisão. Use `eventId` com o ID exato do evento, do registro ou da entrega. Para trabalhos também vale o ID do fato vinculado. Com `hasMore`, envie `before` e `beforeId` com `at` e `id` do último item da página. São 30 registros por página, ordenados por data e ID. O cursor avança na ordem da visão, crescente na fila e decrescente nas demais. Cada resposta usa uma transação de leitura consistente. A fila pode mudar entre páginas.

O painel não retorna URL, segredo, corpo de mensagem ou resumo do agente. O identificador de dispositivo segue `evt_<deviceId>_<seq>`. Em um início de conversa use o ID compartilhado. Para lote consulte o resumo `batchId:lastSeq`. O envio de uma decisão usa `actionId:decided`. O trabalho comum usa o próprio ID. Para consultar os vínculos de um evento agrupado, filtre primeiro em Agentes e abra as tentativas do trabalho.

Com acesso administrativo ao banco, use [fila-eventos-conta.sql](fila-eventos-conta.sql) de preferência em réplica. O script é somente leitura e tem prazo de 5 s por consulta. A seleção da conta é obrigatória. O parâmetro de evento é opcional.

```sh
psql -X -v conta="$ACCOUNT_ID" -v evento="$EVENT_ID" -f docs/fila-eventos-conta.sql
```

## Integridade e recuperação

- A escrita pela API sinaliza formatos incompatíveis. O relay valida também as entradas do conector e de SQL, antes de montar o corpo ou reunir trabalhos. Um formato inválido recebe `quarantined`, ocupa sua posição e não sai no feed publicado. A leitura de dispositivo avança o cursor bruto e indica `gap`. Investigue o produtor pelo tipo e pela hora antes de corrigir os dados.
- A publicação confere os registros efetivamente atualizados na mesma transação da sequência e das entregas. Se um fato lido sumir, o banco desfaz a operação. A próxima execução relê o estado. A limpeza ignora reservas vivas. Uma reserva nova precisa caber na janela de sete dias da entrega. Fatos já expirados antes da leitura seguem as regras de retenção e auditoria da origem.
- Cada linha mantém ordem por sequência. A linha é um webhook de conta, um dispositivo e hook ou um agente e assunto. Uma falha transitória bloqueia a linha até o próximo prazo. Uma falha definitiva libera a próxima entrega, exceto se o destino for pausado. No webhook de conta, o resultado e a pausa são atômicos. No agente, a reconciliação grava o estado do trabalho, o contador e a pausa juntos. Somente quem efetivou a pausa solicita o e-mail. O aviso é de melhor esforço, sem garantia de chegada. HTTP 410 pausa imediatamente. O mecanismo de 20 falhas consecutivas continua separado.
- A primeira reserva conta. Há no máximo três por entrega e ciclo. Os dois intervalos padrão ficam em 8–10 s e 16–20 s, com `Retry-After` limitado a uma hora. `WEBHOOK_MAX_ATTEMPTS` pode reduzir o teto HTTP e valores antigos acima de três são limitados. Retirada e envio de um mesmo trabalho compartilham a contagem. Uma troca de URL mantém a contagem e encaminha a fila pendente ao novo destino. A reserva é conferida após a validação DNS e antes do POST. Uma chamada em curso pode chegar após a revogação. A geração do despacho protege o trabalho contra respostas anteriores no mesmo ciclo.
- Ao expirar a última reserva sem resposta gravada, o estado sai da fila ativa como `DEAD` e o resultado é `outcome_unknown`. O processo pode ter caído antes ou depois do POST. Confirme o ID no receptor antes de reenviar. O receptor deve deduplicar por destino e ID. O reenvio administrativo inicia outro ciclo, preserva o ID lógico e não recupera um corpo eliminado. Para agente, um novo despacho pode reconstruir o envelope a partir do trabalho.
- Reservas HTTP duram o timeout configurado mais 30 s. A retirada dura 10 minutos. Um 2xx que exige confirmação aguarda até 30 minutos e pode virar `no_answer`. Uma confirmação tardia é tratada pelo fluxo de conclusão.
- A cada minuto, `event-sweep` e `webhook-sweep` procuram trabalho perdido. Os dispositivos também recuperam na inicialização e reconexão. A recuperação pagina, solicita até quatro filas por vez e registra o erro após tentar as outras. O agente reconcilia entregas terminais após o intervalo de estabilização de 60 s. Reiniciar um job não concede orçamento adicional.
- Corpos de entrega estão sujeitos à limpeza de sete dias desde a criação. A auditoria tem janela própria de 30 dias, com limpeza periódica. Um registro de expiração ou cancelamento não equivale a um POST. Uma interrupção e uma expiração podem referir-se à mesma reserva. Linhas históricas sem ciclo conhecido mantêm o campo nulo. O painel não prova o processamento interno de um sistema externo.

## Dependências de entrada

Uma aplicação síncrona sem referência consome a primeira tentativa. A caixa de entrada sela a pendência e grava uma chave deduplicada antes do aceite do provedor. A segunda aplicação é agendada após um segundo e a terceira após mais 30 segundos. O job carrega apenas a chave. Uma varredura por minuto retoma o que perdeu o agendamento. A reserva dura dois minutos e o prazo da pendência é de 24 horas. O corpo sai no encerramento e a limpeza dos metadados ocorre após 30 dias. Um alvo removido ou transferido não recebe a aplicação atrasada.

Para leads, envie um `Idempotency-Key` por submissão, com até 200 caracteres. O recibo fica selado por sete dias. A repetição deve manter a mesma representação JSON após o parse, inclusive a ordem dos campos. O servidor devolve o recibo anterior ou responde 409 quando a chave já está ocupada, o corpo mudou ou a gravação ficou incerta. Nesse caso confira os efeitos antes de criar outra submissão. Sem a chave continua valendo o contrato anterior.

## Implantação e resposta a incidentes

1. Antes de atualizar, inventarie pendências no limite e reservas ativas. As consultas abaixo usam apenas colunas existentes na base anterior. Aguarde a drenagem dos executores antigos antes de migrar. Preserve a contagem e os IDs.
2. Aplique as migrações pelo procedimento Prisma do projeto. Inclua os índices concorrentes, a caixa de entrada, a auditoria de alterações, os identificadores de despacho e as proteções de contador. A implantação precisa das tabelas de conta e agente de `develop`. Confira espaço, tempo de bloqueio e índices válidos. O teto vale para todas as contas da base. Um worker antigo que tentar a quarta reserva receberá erro do banco.
3. Atualize API e executores antes da web. Confirme as agendas, distribuição, aceite, falha, retirada e confirmação em uma conta de teste. Compare o painel e o SQL. Se houver regressão, suspenda os envios afetados, mantenha os dados e a proteção de reserva e corrija antes de retomar. Evite reativar versões que reiniciam tentativas na troca de URL.
4. Monitore filas prontas sem progresso, lotes vencidos e reservas vencidas em duas varreduras consecutivas. Trate qualquer quarentena, resultado desconhecido ou pendência com seis dias como sinal para investigação. São critérios operacionais sugeridos. A configuração de alertas externos depende da infraestrutura de cada ambiente.
5. Nos logs, procure `job finished` com `outcome=rescheduled`, `job failed`, `account events quarantined`, `device events quarantined or missing`, `webhook result` e `webhook reservation closed`. Correlacione pelo ID da entrega e pelo ciclo. O resultado `stale` indica que outra reserva ou uma mudança de configuração invalidou aquela resposta. Em incidentes, confira se há pausa, módulo desabilitado ou falha no receptor antes de repetir um envio.

```sql
SELECT attempts, claim_id IS NOT NULL AS reservada, count(*)
FROM webhook_delivery WHERE status = 'PENDING'
GROUP BY 1, 2 ORDER BY 1, 2;

SELECT status, via, attempts, count(*)
FROM agent_work
WHERE status IN ('gathering','held','queued','sending','delivered') AND attempts >= 3
GROUP BY 1, 2, 3;
```

## Verificação local

Com Docker, dependências instaladas, contratos compilados (`yarn shared:build`) e cliente Prisma gerado (`yarn prisma:generate`), execute na raiz. Cada execução provisiona PostgreSQL 17 e Redis 7 em portas locais temporárias, aplica as migrações e remove os contêineres ao sair.

| Comando | Cenário |
| --- | --- |
| `scripts/test-event-load.sh` | Verificação curta com 240 eventos e falhas recuperáveis. |
| `scripts/test-event-load.sh --fanout` | Distribuição para três destinos e recuperação de 10.001 filas. |
| `scripts/test-event-load.sh --http` | Um GET de operações e um PUT de perfil por segundo, por 60 s sem eventos e 120 s com 20 eventos/s. |
| `scripts/test-event-load.sh --ramp` | 30 min a 5 eventos/s, 15 min a 10, 1 min a 25 e 1 min a 5. |
| `scripts/test-event-load.sh --soak` | Mesmas etapas da rampa, seguidas de 24 h a 5 eventos/s na mesma base. |

A rampa distribui eventos entre três contas (80%, 10% e 10%). Um receptor local idempotente simula 429, 503, timeout e perda de conexão. O relatório JSON inclui os percentis de publicação e espera, as tentativas, os efeitos únicos e o saldo de pendências. O comando falha se detectar uma quarta reserva, entrega fora de ordem, divergência de conta, falha de job ou diferença nos totais. Compare os tempos com as [metas de operação](analise-eventos.md). As taxas são sintéticas. Para certificar capacidade, ajuste o perfil às medições da réplica e reproduza o volume histórico em ambiente equivalente.

Para rodar o teste de distribuição diretamente com PostgreSQL 17 descartável e migrado, configure `API_TEST_DATABASE_URL` para essa base. Para o ensaio ampliado, execute em `apps/api` o comando abaixo.

```sh
EVENTS_LOAD_TEST=1 yarn vitest run account-event-delivery.db.spec.ts
```

Com PostgreSQL 17 local, duas execuções concorrentes do relay distribuíram 3.400 fatos para três destinos. A leitura de 10.200 pendências levou 79 ms após separar a consulta de lotes. Uma medição anterior levou 1.813 ms. O ensaio final levou 1.841 ms para gravar e publicar e 37.354 ms para processar as entregas. Dois grupos de workers do pg-boss executaram as linhas. O receptor HTTP local aplicou cada evento uma vez e devolveu 429 ou 503 em 99 primeiros recibos. O teste antecipou os prazos de retry, verificou sequência, 10.200 aceites, ausência de efeitos repetidos e fila final vazia. Ele usa um transporte de teste em loopback. A assinatura e a proteção da saída HTTP têm testes separados. Um segundo ensaio criou 10.001 filas de assuntos em duas contas no PostgreSQL. Duas varreduras paginadas levaram 6.276 ms no total e criaram 10.001 jobs distintos no pg-boss, sem duplicação na segunda passagem. O teste de falha isolada de enfileiramento usa um provedor simulado.

Essas medidas pontuais não são percentis nem capacidade de produção. Colete a [referência de sete dias](../infra/event-baseline.sql) em réplica após a atualização. A retenção pode reduzir a janela. Para declarar capacidade ainda é necessário reproduzir a distribuição por conta, os picos de 1×, 2× e 5× e a janela sustentada de 24 h definida na [análise](analise-eventos.md). Compare a latência de leitura e escrita da API com e sem a carga. Não use dados de clientes no gerador.

## Alertas de operação

O [monitor](../infra/event-watch.sh) executa a [consulta de saúde](../infra/event-watch.sql) no host do PostgreSQL. Instale apenas após a atualização dos workers e do banco. A unidade precisa de acesso ao contêiner do PostgreSQL e ao diretório de estado. Em `/etc/pingo/event-watch.env`, opcional e com modo 0600, defina `EVENT_ALERT_URL` para um receptor HTTPS autorizado. Sem esse destino as falhas ficam no journal e no status do serviço. Não compartilhe esse arquivo. Os padrões locais são contêiner `pingo-db`, usuário e banco `pingo`. Ajuste `PG_CONTAINER`, `PG_USER` e `PG_DB` se necessário.

```sh
cd /opt/pingo/app/infra
install -m 0644 pingo-event-watch.service pingo-event-watch.timer /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now pingo-event-watch.timer
systemctl start pingo-event-watch.service
journalctl -u pingo-event-watch.service -n 10 --no-pager
```

O serviço dispara a cada minuto e informa contadores agregados. Sem IDs ou conteúdo de eventos, o receptor recebe `service`, `state` e `metrics`. O estado é `alert` ou `ok`. Falha da própria consulta gera `probe_failed`. O alerta se repete a cada 15 minutos e a recuperação é informada na primeira leitura saudável. Monitore também a execução do timer fora do host.

- Investigue qualquer tentativa acima de três ou repetida na mesma entrega e ciclo, interrupção, quarentena, perda de entrada ou falha final de job. Confirme a situação no receptor antes de reenviar.
- Verifique ausência de varredura por 150 segundos, atraso de publicação, fila a um dia da retenção, confirmação vencida e sequência acima de 90% de um inteiro de 32 bits. Planeje a ampliação do tipo antes de esgotar a margem.
- A espera acima de cinco segundos na primeira entrega elegível e o atraso dos cursores de dispositivo têm tolerância de cinco minutos consecutivos. O alerta é agregado e pode envolver filas diferentes durante a janela. Verifique pausas e restrições de módulo.
- Investigue a taxa de aceite, 429, 5xx e trabalho sem resposta com a linha de base do ambiente. Os tempos registrados entre reserva e encerramento incluem os custos da aplicação.
