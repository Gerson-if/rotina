-- ============================================================
-- 026_levelup_celebration.sql | Aditiva e segura
-- Celebração de ascensão de nível (tela cheia com relâmpagos, fanfarra e recompensas), gerenciada pelo ADM.
--   users.levelup_lvl     maior nível JÁ celebrado para a pessoa (NULL = ainda não conferido: na primeira conferência o sistema
--                         só anota o nível atual, sem celebrar retroativamente). O XP continua sendo CALCULADO; aqui só se guarda
--                         "até qual nível a celebração já foi mostrada".
--   *.cel_on / cel_theme / cel_msg / cel_rewards   a celebração DE CADA NÍVEL (liga/desliga, tema, mensagem e até 3 recompensas em
--                         JSON). Ficam na própria linha do nível: se o ADM reordenar os níveis, a celebração acompanha o nível.
--   levelup_audio         os 2 sons opcionais (prep = suspense em loop, reveal = revelação), enviados pelo ADM.
-- As configurações gerais (ligar, som, volume, suspense) ficam em app_state, chave 'levelup_cfg'.
-- ============================================================
ALTER TABLE users
  ADD COLUMN levelup_lvl SMALLINT UNSIGNED NULL;

ALTER TABLE rank_levels
  ADD COLUMN cel_on      TINYINT(1)   NOT NULL DEFAULT 1,
  ADD COLUMN cel_theme   VARCHAR(12)  NOT NULL DEFAULT 'auto',
  ADD COLUMN cel_msg     VARCHAR(400) NULL,
  ADD COLUMN cel_rewards TEXT         NULL;

ALTER TABLE adm_rank_levels
  ADD COLUMN cel_on      TINYINT(1)   NOT NULL DEFAULT 1,
  ADD COLUMN cel_theme   VARCHAR(12)  NOT NULL DEFAULT 'auto',
  ADD COLUMN cel_msg     VARCHAR(400) NULL,
  ADD COLUMN cel_rewards TEXT         NULL;

CREATE TABLE IF NOT EXISTS levelup_audio (
  kind       VARCHAR(8)   NOT NULL,
  mime       VARCHAR(40)  NOT NULL,
  fname      VARCHAR(120) NOT NULL,
  data       MEDIUMBLOB   NOT NULL,
  v          INT UNSIGNED NOT NULL DEFAULT 1,
  updated_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (kind)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
