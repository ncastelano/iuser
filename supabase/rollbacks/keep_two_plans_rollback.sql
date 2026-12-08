-- Rollback de 20261130000234_keep_two_plans.sql
-- Recria os 7 planos com os valores que tinham antes da migração e devolve
-- ao plano Loja as assinaturas que foram migradas para o Pré-pago.

BEGIN;

INSERT INTO public.plans (id, code, name, price, grants_driver, grants_provider, grants_store, grants_recruiter, is_active, created_at, description, features, billing_cycle, max_active_subscriptions, promo_price, promo_starts_at, promo_ends_at, grantable, grant_permission) VALUES
('4c162fce-fe8b-49ac-be84-c45b7ea013f3','beta','Beta (teste)',20.00,true,true,true,true,false,'2026-09-16T18:40:41.506042+00:00','Plano de teste com as mesmas liberações do Combo, por uma fração do valor — vagas bem limitadas.',ARRAY['Libera motorista + prestador + loja + recrutador, igual o Combo','Renovação semanal de R$20,00','Vagas limitadas — enquanto durar'],'WEEKLY',20,NULL,NULL,NULL,false,NULL),
('3f12d0d8-3ca5-4edf-938c-786043fd9084','combo','Combo (loja + motorista + prestador + recrutador)',160.00,true,true,true,true,false,'2026-09-16T01:02:03.677891+00:00','Libera motorista + prestador + loja + recrutador, tudo junto.',ARRAY['Tudo junto: motorista + prestador + loja + recrutador','Um único valor mensal, mais barato que assinar os 4 separados','Ideal pra quem quer usar a plataforma em todas as frentes','Clube da loja com mensalidade e música dos artistas — taxa 0%'],'MONTHLY',NULL,NULL,NULL,NULL,false,NULL),
('9a427235-08a2-490b-afdc-a4a0ab9a52d7','loja','Loja',50.00,false,false,true,false,false,'2026-09-16T01:02:03.677891+00:00','Mantém sua loja aberta pra vender: adicionar produto e aparecer pros compradores.',ARRAY['Adicione quantos produtos quiser e apareça pros compradores','Você define o preço de cada produto','Receba 100% do valor das vendas — taxa 0%','Clube da loja com mensalidade e música dos artistas — taxa 0%'],'MONTHLY',NULL,NULL,NULL,NULL,false,NULL),
('a2d4476e-fdcc-4bf4-8729-2725f775e3f0','motorista','Motorista',50.00,true,false,false,false,false,'2026-09-16T01:02:03.677891+00:00','Libera o modo motorista: aceitar corridas.',ARRAY['Você define o preço da corrida — use a tabela da plataforma ou o seu próprio valor','Escolha seus clientes: aceite só as corridas que quiser','Receba 100% do valor das corridas — taxa 0%'],'MONTHLY',NULL,NULL,NULL,NULL,false,NULL),
('be5877c9-d47a-4cef-8af2-ebb4e15f40c2','motorista_beta','Motorista Beta',5.00,true,false,false,false,false,'2026-09-20T01:15:19.234716+00:00','Plano motorista de teste, concedido por convite — válido até o fim do ano.',ARRAY['Libera o modo motorista até 31/12','Concedido por convite (admin ou líder de motoristas)'],'YEARLY',NULL,NULL,NULL,NULL,false,NULL),
('f1960197-a89f-4a4b-a97c-742cc3a3b100','prestador','Prestador de serviço',50.00,false,true,false,false,false,'2026-09-16T01:02:03.677891+00:00','Libera o modo prestador: se candidatar a pedidos de serviço.',ARRAY['Veja o quadro de pedidos de serviço abertos e se candidate aos que quiser','Escolha seus clientes: você decide a quem atender','Receba 100% do valor do serviço — taxa 0%'],'MONTHLY',NULL,NULL,NULL,NULL,false,NULL),
('12c9a831-b506-4e77-87f1-da64299c3dbf','recrutador','Recrutador',50.00,false,false,false,true,false,'2026-09-16T02:19:11.363057+00:00','Libera o modo recrutador: ganhe comissão pela venda de planos que você indicar.',ARRAY['Indique pessoas pra plataforma e ganhe comissão quando elas assinarem um plano','Acompanhe seus indicados e sua comissão direto na carteira','Sem limite de indicações'],'MONTHLY',NULL,NULL,NULL,NULL,false,NULL);

-- Volta as assinaturas migradas para o plano Loja (marcadas pela migração).
UPDATE public.subscriptions
   SET plan_id = '9a427235-08a2-490b-afdc-a4a0ab9a52d7',
       granted_reason = NULLIF(replace(granted_reason,
           ' · migrado do plano Loja (descontinuado) para o Pré-pago em 08/12/2026', ''), ''),
       updated_at = now()
 WHERE granted_reason LIKE '%migrado do plano Loja (descontinuado) para o Pré-pago em 08/12/2026%';

COMMIT;
