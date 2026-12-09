-- Rollback de 20261130000238: devolve o grant de escrita a anon (o RLS continua decidindo).
GRANT INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO anon;
