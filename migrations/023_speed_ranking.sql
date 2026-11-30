-- ============================================================
-- 023_speed_ranking.sql | Aditiva. Acelera o ranking e as habilidades (que somam o histórico de verificações concluídas).
--  - on_time / doc_ok: colunas VIRTUAIS (calculadas, não ocupam espaço na linha) com a mesma regra que as consultas já usavam;
--  - ix_verif_agg / ix_verif_agg30: índices que cobrem toda a conta (total e últimos 30 dias), então o banco responde só pelo índice, sem ler as linhas;
--  - ix_audit_event_user: o mesmo para o ranking dos administradores (conta eventos da auditoria).
-- Em tabelas muito grandes o índice leva alguns segundos para ser criado (só na atualização).
-- ============================================================
ALTER TABLE verifications
  ADD COLUMN on_time TINYINT(1) AS (COALESCE(DATE(finished_at) <= due_date, 0)) VIRTUAL,
  ADD COLUMN doc_ok  TINYINT(1) AS (CHAR_LENGTH(COALESCE(obs, '')) >= 80) VIRTUAL;

ALTER TABLE verifications
  ADD INDEX ix_verif_agg (finalizado, tech_id, action_id, priority, on_time, resolvido, os_criada, ligou, doc_ok),
  ADD INDEX ix_verif_agg30 (finalizado, finished_at, tech_id, priority, resolvido, on_time);

ALTER TABLE audit_log
  ADD INDEX ix_audit_event_user (event, user_id, created_at);
