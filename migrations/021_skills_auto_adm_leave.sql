-- ============================================================
-- 021_skills_auto_adm_leave.sql | Aditiva (nada existente é alterado ou apagado)
--  1) HABILIDADES AUTOMÁTICAS: cada habilidade passa a ter uma regra (metric) que o sistema aplica às verificações concluídas
--     de cada técnico para descobrir o grau. O técnico NÃO escolhe mais nada; o ADM pode ajustar (user_skill_overrides).
--       metric   manual (só o ADM atribui) | action (procedimentos em 'actions') | resolved | os | contact | docs
--       base     quantas atividades valem o 1º grau; os graus seguintes pedem base x multiplicador do grau (skill_grades.mult)
--       min_rate % mínimo de resolvidas nessas atividades para passar da metade dos graus
--  2) GRAUS PERSONALIZÁVEIS (skill_grades): nome, cor e multiplicador de cada grau; o ADM adiciona/edita/remove.
--  3) RANKING DOS ADMINISTRADORES (adm_rank_levels): categoria superior, separada dos técnicos.
--  4) AFASTAMENTOS: a tabela de férias passa a aceitar também afastamentos (médico, licença...) registrados pelo ADM.
--  A tabela user_skills (marcações antigas dos técnicos) fica como está, sem uso: nada é perdido.
-- ============================================================

ALTER TABLE skills
  ADD COLUMN metric   VARCHAR(12)  NOT NULL DEFAULT 'manual'  AFTER icon,
  ADD COLUMN actions  VARCHAR(700) NULL                       AFTER metric,
  ADD COLUMN base     SMALLINT UNSIGNED NOT NULL DEFAULT 5    AFTER actions,
  ADD COLUMN min_rate TINYINT UNSIGNED  NOT NULL DEFAULT 50   AFTER base,
  ADD COLUMN color    VARCHAR(7)   NOT NULL DEFAULT '#38bdf8' AFTER min_rate,
  ADD COLUMN descr    VARCHAR(160) NOT NULL DEFAULT ''        AFTER color;

UPDATE skills SET metric = 'action',   actions = '["FIBER_ATTN","SCHEDULE_VISIT"]', base = 5,  color = '#22d3ee', descr = 'Ajuste de sinal, limpeza de fibra e visitas técnicas.' WHERE id = 'sk-fibra';
UPDATE skills SET metric = 'action',   actions = '["WIFI_DNS","REBOOT_ONU"]',       base = 5,  color = '#a78bfa', descr = 'Canal Wi-Fi, DNS e reinício de ONU/roteador.'        WHERE id = 'sk-wifi';
UPDATE skills SET metric = 'action',   actions = '["RESET_CREDENTIALS"]',           base = 3,  color = '#34d399', descr = 'Redefinição de senha e autenticação PPPoE.'            WHERE id = 'sk-pppoe';
UPDATE skills SET metric = 'resolved',                                              base = 10, color = '#fbbf24', descr = 'Resolve o problema do cliente sem precisar de visita.' WHERE id = 'sk-diag';
UPDATE skills SET metric = 'contact',                                               base = 10, color = '#f472b6', descr = 'Fala com o cliente e conduz o atendimento até o fim.'  WHERE id = 'sk-atend';
UPDATE skills SET metric = 'os',                                                    base = 3,  color = '#fb923c', descr = 'Abre ordens de serviço quando o caso pede campo.'      WHERE id = 'sk-os';
UPDATE skills SET metric = 'docs',                                                  base = 10, color = '#94a3b8', descr = 'Registra o que foi feito com observações completas.'  WHERE id = 'sk-doc';

CREATE TABLE IF NOT EXISTS skill_grades (
  lvl    TINYINT UNSIGNED NOT NULL,
  name   VARCHAR(30)  NOT NULL,
  mult   SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  color  VARCHAR(7)   NOT NULL DEFAULT '#94a3b8',
  descr  VARCHAR(100) NOT NULL DEFAULT '',
  PRIMARY KEY (lvl)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO skill_grades (lvl, name, mult, color, descr) VALUES
  (1, 'Iniciante',      1,  '#94a3b8', 'Já pratica e está pegando o jeito.'),
  (2, 'Intermediário',  4,  '#38bdf8', 'Resolve o dia a dia com segurança.'),
  (3, 'Avançado',       10, '#a78bfa', 'Alto volume e bons resultados.'),
  (4, 'Referência',     25, '#fbbf24', 'A pessoa a quem a equipe recorre.');

-- Ajuste do ADM sobre uma habilidade de um técnico. level 0 = esconder; 1..N = grau fixo. Sem linha = vale o automático.
CREATE TABLE IF NOT EXISTS user_skill_overrides (
  user_id   VARCHAR(40) NOT NULL,
  skill_id  VARCHAR(40) NOT NULL,
  level     TINYINT UNSIGNED NOT NULL DEFAULT 0,
  note      VARCHAR(160) NULL,
  set_by    VARCHAR(40) NULL,
  set_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, skill_id),
  KEY ix_uso_skill (skill_id),
  CONSTRAINT fk_uso_user  FOREIGN KEY (user_id)  REFERENCES users(id)  ON DELETE CASCADE,
  CONSTRAINT fk_uso_skill FOREIGN KEY (skill_id) REFERENCES skills(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Níveis do ranking dos ADMINISTRADORES (mesma estrutura de rank_levels; o XP vem da atividade administrativa na auditoria)
CREATE TABLE IF NOT EXISTS adm_rank_levels (
  lvl      TINYINT UNSIGNED NOT NULL,
  name     VARCHAR(60)  NOT NULL,
  min_xp   INT UNSIGNED NOT NULL DEFAULT 0,
  descr    VARCHAR(160) NOT NULL DEFAULT '',
  art      VARCHAR(40)  NOT NULL DEFAULT 'preset:comando',
  img      MEDIUMBLOB NULL,
  img_v    INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (lvl)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO adm_rank_levels (lvl, name, min_xp, descr, art) VALUES
  (1, 'Capitão da Operação', 0,    'Comanda a rotina e mantém a equipe em movimento.',  'preset:comando'),
  (2, 'Comandante',          400,  'Decisões firmes, equipe organizada.',               'preset:torre'),
  (3, 'Almirante',           1200, 'Domina todas as frentes da operação.',              'preset:rei'),
  (4, 'Soberano IVR',        3000, 'O topo do comando. Referência para toda a casa.',   'preset:sol');

-- AFASTAMENTOS: kind FERIAS (padrão, como antes) ou AFASTAMENTO (registrado só pelo ADM, com motivo). Os dois tiram o técnico das
-- verificações e da redistribuição pelo mesmo caminho.
ALTER TABLE vacations
  ADD COLUMN kind   ENUM('FERIAS','AFASTAMENTO') NOT NULL DEFAULT 'FERIAS' AFTER user_id,
  ADD COLUMN reason VARCHAR(20) NULL AFTER kind;
