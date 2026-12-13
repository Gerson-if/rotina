-- ============================================================
-- 028_levelup_audio_files.sql | Aditiva e segura
-- Os sons da celebração passam a ser guardados em ARQUIVO (storage/levelup/), enviados em pedaços de 1 MB, para suportar até 8 MB cada
-- sem esbarrar em post_max_size / client_max_body_size / max_allowed_packet. A tabela guarda só os dados do arquivo.
-- Sons enviados antes desta versão (campo data) continuam tocando normalmente até o ADM trocá-los.
-- ============================================================
ALTER TABLE levelup_audio
  MODIFY data MEDIUMBLOB NULL,
  ADD COLUMN file  VARCHAR(80)  NULL,
  ADD COLUMN fsize INT UNSIGNED NULL;
