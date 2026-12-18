-- ============================================================
-- 031_missions_titles.sql | Aditiva e segura
-- Conquistas por MISSÕES: cada missão tem uma meta medida nos dados reais do sistema (verificações concluídas, taxa de sucesso, O.S.,
-- sequência de dias, TMA, nível, atividade do ADM...) e, ao ser cumprida, concede uma CONQUISTA e um TÍTULO que a pessoa pode usar no perfil.
--   missions        o catálogo (o ADM cria, edita, liga/desliga e apaga; vem com um conjunto inicial)
--   user_missions   quem já conquistou o quê e quando (o progresso NÃO é gravado: é sempre calculado dos dados; só o desbloqueio fica).
--                   notified_at = a pessoa já foi avisada (aviso na tela); seen_at = já viu a conquista no perfil (some o "Novo")
--   users.title_mission   o título que a pessoa escolheu usar (NULL = nenhum)
-- ============================================================
CREATE TABLE IF NOT EXISTS missions (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name       VARCHAR(40)  NOT NULL,
  descr      VARCHAR(160) NOT NULL DEFAULT '',
  icon       VARCHAR(8)   NOT NULL DEFAULT '🏆',
  metric     VARCHAR(20)  NOT NULL,
  target     INT UNSIGNED NOT NULL,
  min_n      INT UNSIGNED NOT NULL DEFAULT 0,
  rarity     VARCHAR(10)  NOT NULL DEFAULT 'comum',
  title      VARCHAR(30)  NOT NULL DEFAULT '',
  track      VARCHAR(4)   NOT NULL DEFAULT 'tec',
  active     TINYINT(1)   NOT NULL DEFAULT 1,
  pos        INT UNSIGNED NOT NULL DEFAULT 0,
  created_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY ix_missions_track (track, active, pos)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_missions (
  user_id     VARCHAR(40)  NOT NULL,
  mission_id  INT UNSIGNED NOT NULL,
  unlocked_at DATETIME     NOT NULL,
  notified_at DATETIME     NULL,
  seen_at     DATETIME     NULL,
  PRIMARY KEY (user_id, mission_id),
  KEY ix_um_mission (mission_id),
  CONSTRAINT fk_um_user    FOREIGN KEY (user_id)    REFERENCES users(id)    ON DELETE CASCADE,
  CONSTRAINT fk_um_mission FOREIGN KEY (mission_id) REFERENCES missions(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE users
  ADD COLUMN title_mission INT UNSIGNED NULL,
  ADD CONSTRAINT fk_users_title_mission FOREIGN KEY (title_mission) REFERENCES missions(id) ON DELETE SET NULL;

-- conjunto inicial (o ADM pode editar, desligar ou apagar qualquer uma)
INSERT INTO missions (name, descr, icon, metric, target, min_n, rarity, title, track, pos) VALUES
 ('Primeiros Passos',   'Conclua a sua primeira verificação.',                                        '🚀', 'done',         1,    0, 'comum',    'Recém-Chegado',     'tec', 10),
 ('Pegando o Ritmo',    'Conclua 25 verificações.',                                                   '⚡', 'done',         25,   0, 'comum',    'Em Ritmo',          'tec', 20),
 ('Dedicação',          'Conclua 50 verificações.',                                                   '💪', 'done',         50,   0, 'comum',    'Dedicado',          'tec', 30),
 ('Centurião',          'Conclua 100 verificações.',                                                  '🛡️', 'done',         100,  0, 'raro',     'Centurião',         'tec', 40),
 ('Lenda da Fila',      'Conclua 500 verificações.',                                                  '👑', 'done',         500,  0, 'epico',    'Lenda da Fila',     'tec', 50),
 ('Imparável',          'Conclua 1.000 verificações.',                                                '🔥', 'done',         1000, 0, 'lendario', 'Imparável',         'tec', 60),
 ('Resolvedor',         'Resolva 50 verificações.',                                                   '✅', 'resolved',     50,   0, 'raro',     'Resolvedor',        'tec', 70),
 ('Precisão Cirúrgica', 'Mantenha 80% de taxa de sucesso, com pelo menos 30 verificações concluídas.', '🎯', 'success_rate', 80,   30, 'epico',    'Cirurgião',         'tec', 80),
 ('Mão na Massa',       'Crie 10 ordens de serviço.',                                                 '🛠️', 'os',           10,   0, 'comum',    'Mão na Massa',      'tec', 90),
 ('Sempre no Prazo',    'Conclua 50 verificações dentro do prazo.',                                   '⏱️', 'ontime',       50,   0, 'raro',     'Pontual',           'tec', 100),
 ('Retomada',           'Retome 5 verificações que estavam pendentes.',                               '🔄', 'pend_took',    5,    0, 'comum',    'Persistente',       'tec', 110),
 ('Maratonista',        'Conclua verificações por 5 dias seguidos.',                                  '📅', 'streak',       5,    0, 'raro',     'Maratonista',       'tec', 120),
 ('Dia de Fúria',       'Conclua 20 verificações em um único dia.',                                   '💥', 'day_best',     20,   0, 'epico',    'Furacão',           'tec', 130),
 ('Relâmpago',          'Tenha TMA médio de até 10 minutos, com pelo menos 30 atendimentos medidos.', '⚡', 'tma_minutes',  10,   30, 'epico',    'Relâmpago',         'tec', 140),
 ('Em Ascensão',        'Alcance o nível 3.',                                                         '📈', 'level',        3,    0, 'raro',     'Em Ascensão',       'tec', 150),
 ('Veterano',           'Complete 90 dias na equipe.',                                                '🎖️', 'tenure',       90,   0, 'comum',    'Veterano',          'all', 160),
 ('Comando Ativo',      'Realize 50 ações de operação.',                                              '🧭', 'adm_ops',      50,   0, 'comum',    'Comandante',        'adm', 210),
 ('Cuidando do Time',   'Realize 25 ações com pessoas (aprovações, férias, ajustes).',                '🤝', 'adm_people',   25,   0, 'raro',     'Guardião do Time',  'adm', 220),
 ('Engenheiro do Sistema','Realize 25 ações de configuração do sistema.',                             '⚙️', 'adm_sys',      25,   0, 'raro',     'Engenheiro',        'adm', 230),
 ('Alto Comando',       'Alcance o nível 3 dos administradores.',                                     '⭐', 'adm_level',    3,    0, 'epico',    'Alto Comando',      'adm', 240);
