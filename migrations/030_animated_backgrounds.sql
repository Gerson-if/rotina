-- ============================================================
-- 030_animated_backgrounds.sql | Aditiva e segura
-- Planos de fundo ANIMADOS (GIF) na biblioteca de artes do ADM (levelup_bgs).
--   animated   1 = GIF com mais de um quadro (a chave da arte passa a ser "a<id>"; as estáticas seguem "u<id>")
--   poster     o primeiro quadro como imagem estática (JPEG, gerada no navegador do ADM): é o que aparece nas listas, miniaturas e
--              para quem prefere menos movimento. O GIF só anima onde há um cartão só (perfil) ou ao passar o mouse na equipe.
--   frames / dur_ms / pfsize   dados conferidos no servidor (número de quadros, duração de um ciclo e tamanho do poster).
-- ============================================================
ALTER TABLE levelup_bgs
  ADD COLUMN animated TINYINT(1)        NOT NULL DEFAULT 0,
  ADD COLUMN poster   VARCHAR(80)       NULL,
  ADD COLUMN frames   SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  ADD COLUMN dur_ms   INT UNSIGNED      NOT NULL DEFAULT 0,
  ADD COLUMN pfsize   INT UNSIGNED      NOT NULL DEFAULT 0;
