-- Desfaz o pagamento retroativo da migração 20261130000276: remove só as linhas criadas por ela
-- (refs com o prefixo próprio). Não toca em missões pagas pelos gatilhos normais.
-- Atenção: o saldo que já saiu por Pix não volta sozinho; decidir caso a caso.
DELETE FROM public.gamification_ledger
WHERE ref LIKE 'primeira_compra:ord:%'
   OR ref LIKE 'cadastro_loja:store:%'
   OR ref LIKE 'cadastro_motorista:veh:%'
   OR ref LIKE 'publicar_flash:flash:%'
   OR ref LIKE 'curtir_flash:like:%'
   OR ref LIKE 'comentar_flash:com:%'
   OR ref LIKE 'corrida_concluida:corrida:%';
