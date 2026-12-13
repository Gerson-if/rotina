-- ============================================================
-- 027_profile_decorations.sql | Aditiva e segura
-- Decorações de perfil (molduras no avatar) como RECOMPENSA da celebração de nível.
--   users.deco   a decoração que a pessoa escolheu usar (chave do catálogo em app/LevelUp.php, DECOS). NULL = nenhuma.
-- Quem desbloqueou o quê NÃO é gravado: é calculado (a decoração está desbloqueada para quem chegou ao menor nível cuja celebração a
-- oferece como recompensa). Se o ADM tirar a decoração da recompensa, ela deixa de valer sozinha para quem a usava.
-- ============================================================
ALTER TABLE users
  ADD COLUMN deco VARCHAR(16) NULL;
