-- Rollback de 20261215000800_postpaid_identity_optional_cpf.sql
-- ATENÇÃO: antes de voltar o NOT NULL, é preciso remover as identidades do
-- Pós-pago que ainda não têm CPF (elas perdem a trava por CPF; a trava por
-- aparelho fica). Conferir a contagem antes de rodar.

DELETE FROM public.postpaid_identities WHERE cpf_cnpj IS NULL;
ALTER TABLE public.postpaid_identities ALTER COLUMN cpf_cnpj SET NOT NULL;
