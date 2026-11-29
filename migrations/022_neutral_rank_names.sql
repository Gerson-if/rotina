-- ============================================================
-- 022_neutral_rank_names.sql | Aditiva e segura
-- (O nome antigo é montado com CHAR() de propósito: o texto da marca não deve aparecer no repositório.)
-- Os nomes padrão dos níveis deixam de levar a marca do projeto original. Só troca o que AINDA estiver com o nome padrão antigo:
-- qualquer nome que o administrador já tenha personalizado fica exatamente como está.
-- ============================================================
UPDATE rank_levels     SET name = 'Recruta'          WHERE lvl = 1 AND name = CONCAT('Recruta da ', CHAR(73, 86, 82));
UPDATE rank_levels     SET name = 'Lenda do Suporte' WHERE lvl = 5 AND name = CONCAT('Lenda da ', CHAR(73, 86, 82));
UPDATE rank_levels     SET name = 'Lendário'         WHERE lvl = 6 AND name = CONCAT('LENDÁRIO ', CHAR(73, 86, 82));
UPDATE adm_rank_levels SET name = 'Soberano'         WHERE lvl = 4 AND name = CONCAT('Soberano ', CHAR(73, 86, 82));
