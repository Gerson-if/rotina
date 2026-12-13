-- ============================================================
-- 029_profile_backgrounds.sql | Aditiva e segura
-- Plano de fundo do perfil como RECOMPENSA da celebração de nível (ao lado das molduras da 027).
--   users.pbg          o plano de fundo que a pessoa escolheu usar: chave de um dos prontos (app/LevelUp.php, BGS) ou "u<id>" de uma arte
--                      enviada pelo ADM. NULL = nenhum. O desbloqueio é CALCULADO pelo nível (igual às molduras), nada é gravado por pessoa.
--   levelup_bgs        a biblioteca de artes enviadas pelo ADM (os arquivos ficam em storage/levelup/, fora da pasta pública).
-- As novas opções "quando a pessoa só acessa depois" e "mostrar o que foi desbloqueado nos níveis intermediários" ficam em app_state ('levelup_cfg').
-- ============================================================
ALTER TABLE users
  ADD COLUMN pbg VARCHAR(16) NULL;

CREATE TABLE IF NOT EXISTS levelup_bgs (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name       VARCHAR(60)  NOT NULL,
  file       VARCHAR(80)  NOT NULL,
  mime       VARCHAR(20)  NOT NULL,
  fsize      INT UNSIGNED NOT NULL,
  width      SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  height     SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  created_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
