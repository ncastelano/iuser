-- Desfaz 20261230000226: tira o flash da mensagem e a função do cartão.
-- Esta é a reversão da migração 20261230000226_chat_flash_card (tabela direct_messages e função get_flash_share_cards).
drop function if exists public.get_flash_share_cards(uuid[]);
alter table public.direct_messages drop constraint if exists direct_messages_one_ref;
alter table public.direct_messages add constraint direct_messages_one_ref
    check (num_nonnulls(ref_product_id, ref_request_id, ref_store_id, ref_profile_id) <= 1);
alter table public.direct_messages drop column if exists ref_flash_id;
