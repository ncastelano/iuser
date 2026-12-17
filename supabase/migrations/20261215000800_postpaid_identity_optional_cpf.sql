-- 20261215000800_postpaid_identity_optional_cpf.sql
--
-- O Pós-pago começa no cadastro, sem CPF/CNPJ. O CPF só é pedido quando o
-- plano é cobrado (pagamento da dívida por Pix) ou no saque. Por isso a
-- identidade do Pós-pago aceita CPF vazio. A trava anti-fraude por aparelho
-- (device_id, único) continua valendo desde o cadastro; a trava por CPF
-- entra assim que o CPF é informado.

ALTER TABLE public.postpaid_identities ALTER COLUMN cpf_cnpj DROP NOT NULL;
