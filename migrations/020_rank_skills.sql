-- ============================================================
-- 018_rank_skills.sql | Ranking de níveis (XP), emblemas escolhidos pelo ADM e habilidades dos técnicos
-- Aditiva: nada existente é alterado. O XP NÃO é gravado: é calculado a partir das verificações concluídas
-- (por isso nunca "descola" do histórico e vale também para o que já foi feito antes desta versão).
--
--   rank_levels  os níveis (nome, XP mínimo, descrição) e a ARTE do emblema de cada um:
--                art = 'preset:<chave>' (arte pronta do sistema) ou 'upload' (imagem enviada pelo ADM, em img/img_v)
--   skills       catálogo de habilidades (definido pelo ADM)
--   user_skills  quais habilidades cada técnico tem e em que grau (1 a 4)
-- A regra de XP (pontos por conclusão, bônus) fica em app_state, chave 'rank_xp' (JSON curto); sem ela vale o padrão.
-- ============================================================

CREATE TABLE IF NOT EXISTS rank_levels (
  lvl      TINYINT UNSIGNED NOT NULL,
  name     VARCHAR(60)  NOT NULL,
  min_xp   INT UNSIGNED NOT NULL DEFAULT 0,
  descr    VARCHAR(160) NOT NULL DEFAULT '',
  art      VARCHAR(40)  NOT NULL DEFAULT 'preset:recruta',
  img      MEDIUMBLOB NULL,
  img_v    INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (lvl)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO rank_levels (lvl, name, min_xp, descr, art) VALUES
  (1, 'Recruta da IVR',        0,    'O início da jornada. Todo grande herói começa aqui!', 'preset:recruta'),
  (2, 'Guardião da Conexão',   500,  'Começa a dominar as missões do suporte.',            'preset:escudo'),
  (3, 'Cavaleiro de Elite',    1000, 'Referência em agilidade e qualidade.',               'preset:cavaleiro'),
  (4, 'Mestre do Suporte',     2000, 'Domina as missões mais difíceis.',                   'preset:mago'),
  (5, 'Lenda da IVR',          3500, 'Um dos maiores heróis da equipe!',                   'preset:dragao'),
  (6, 'LENDÁRIO IVR',          5000, 'O topo da hierarquia. Uma verdadeira lenda!',        'preset:coroa');

CREATE TABLE IF NOT EXISTS skills (
  id          VARCHAR(40) NOT NULL,
  label       VARCHAR(60) NOT NULL,
  icon        VARCHAR(40) NOT NULL DEFAULT 'fa-star',
  sort_order  INT NOT NULL DEFAULT 0,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO skills (id, label, icon, sort_order) VALUES
  ('sk-fibra',     'Fibra óptica',           'fa-satellite-dish',  1),
  ('sk-wifi',      'Wi-Fi e roteadores',     'fa-wifi',            2),
  ('sk-pppoe',     'PPPoE e autenticação',   'fa-network-wired',   3),
  ('sk-diag',      'Diagnóstico remoto',     'fa-magnifying-glass-chart', 4),
  ('sk-atend',     'Atendimento ao cliente', 'fa-headset',         5),
  ('sk-os',        'Abertura de O.S.',       'fa-wrench',          6),
  ('sk-doc',       'Documentação e registro','fa-file-pen',        7);

-- Aqui as chaves estrangeiras são desejadas: excluir uma habilidade do catálogo remove o vínculo dos técnicos,
-- e excluir um usuário leva os vínculos dele junto (CASCADE).
CREATE TABLE IF NOT EXISTS user_skills (
  user_id     VARCHAR(40) NOT NULL,
  skill_id    VARCHAR(40) NOT NULL,
  level       TINYINT UNSIGNED NOT NULL DEFAULT 1,
  updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, skill_id),
  KEY ix_user_skills_skill (skill_id),
  CONSTRAINT fk_user_skills_user  FOREIGN KEY (user_id)  REFERENCES users(id)  ON DELETE CASCADE,
  CONSTRAINT fk_user_skills_skill FOREIGN KEY (skill_id) REFERENCES skills(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
