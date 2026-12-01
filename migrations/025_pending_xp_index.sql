-- ============================================================
-- 025_pending_xp_index.sql | Aditiva. XP pequeno para quem deixa uma verificação pendente de contato (conta eventos PENDENTE).
--  - ix_vev_pend: cobre a consulta do ranking (evento, técnico, verificação, data), então o banco responde só pelo índice.
-- A regra nova ("pend") fica em app_state 'rank_xp' junto das outras; sem ela gravada, vale o padrão (2 XP).
-- ============================================================
ALTER TABLE verification_events
  ADD INDEX ix_vev_pend (event, user_id, verification_id, created_at);
