-- ============================================================
-- 024_rank_fx.sql | Aditiva. Animação de cada elo (nível) escolhida pelo ADM.
--   fx        estilo da animação do emblema: 'auto' (o sistema escolhe um estilo diferente para cada nível) ou um dos estilos
--             fixos (giro, pulso, raios, faiscas, orbita, aurora, onda, reflexo, nenhum). A lista válida fica em app/Rank.php (FX).
--   fx_speed  velocidade em % (50 = metade, 100 = normal, 200 = o dobro). Vale para o emblema e para o selo da Equipe.
-- Vale para os dois rankings (técnicos e administradores). Níveis que já existem ficam em 'auto' / 100: o que o ADM não
-- escolher continua funcionando, agora com um estilo diferente em cada nível.
-- ============================================================
ALTER TABLE rank_levels
  ADD COLUMN fx       VARCHAR(16)       NOT NULL DEFAULT 'auto' AFTER art,
  ADD COLUMN fx_speed SMALLINT UNSIGNED NOT NULL DEFAULT 100    AFTER fx;

ALTER TABLE adm_rank_levels
  ADD COLUMN fx       VARCHAR(16)       NOT NULL DEFAULT 'auto' AFTER art,
  ADD COLUMN fx_speed SMALLINT UNSIGNED NOT NULL DEFAULT 100    AFTER fx;
