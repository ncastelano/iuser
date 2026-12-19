-- Avisos de STATUS (a faixa da navbar: pedidos em preparo/prontos, viagem, mensagens) passam a ser guardados
-- como avisos da pessoa, para aparecerem na página de Avisos. Só ACRESCENTA: um tipo novo ('status_notice')
-- e uma função que a própria pessoa chama. O texto vai em meta.text (até 200 caracteres) e o destino em meta.path.
-- A deduplicação é por (pessoa, dedupe_key): o mesmo texto no mesmo dia não se repete.
alter table public.profile_notifications drop constraint profile_notifications_kind_check;
alter table public.profile_notifications add constraint profile_notifications_kind_check check (kind = any (array['appointment_cancelled'::text, 'appointment_changed'::text, 'appointment_confirmed'::text, 'appointment_new'::text, 'comment_like'::text, 'comment_reply'::text, 'customer_review'::text, 'delivery_at_door'::text, 'delivery_cancelled'::text, 'delivery_completed'::text, 'delivery_done'::text, 'delivery_driver_accepted'::text, 'delivery_driver_arrived'::text, 'delivery_driver_assigned'::text, 'delivery_driver_cancelled'::text, 'delivery_driver_idle'::text, 'delivery_driver_waiting'::text, 'delivery_issue'::text, 'delivery_late'::text, 'delivery_message'::text, 'delivery_order_preparing'::text, 'delivery_order_ready'::text, 'delivery_picked_up'::text, 'delivery_quit_blocked'::text, 'digital_access_released'::text, 'digital_order_new'::text, 'dispute_update'::text, 'dues_update'::text, 'favorite_accepted'::text, 'favorite_declined'::text, 'favorite_invite'::text, 'follow'::text, 'group_invite'::text, 'invite_signup'::text, 'link_visit'::text, 'moderation_update'::text, 'order_accepted'::text, 'order_customer_cancelled'::text, 'order_customer_update'::text, 'order_delivered'::text, 'order_new'::text, 'order_no_driver'::text, 'order_payment'::text, 'order_ready'::text, 'order_rejected'::text, 'order_store_timeout'::text, 'order_waiting_store'::text, 'product_like'::text, 'profile_comment'::text, 'profile_view'::text, 'publication_comment'::text, 'publication_like'::text, 'ride_application'::text, 'ride_offer_agreed'::text, 'ride_offer_declined'::text, 'ride_offer_expired'::text, 'ride_offer_new'::text, 'ride_review'::text, 'ride_selected'::text, 'ride_wait_declined'::text, 'ride_wait_ended'::text, 'ride_wait_requested'::text, 'ride_wait_started'::text, 'service_application'::text, 'service_completed'::text, 'service_like'::text, 'service_review'::text, 'service_selected'::text, 'status_notice'::text, 'store_cart_add'::text, 'store_client_approved'::text, 'store_client_request'::text, 'store_product_view'::text, 'store_reject_warning'::text, 'store_visit'::text]));

create or replace function public.record_status_notice(p_text text, p_path text default null, p_tone text default 'info', p_dedupe text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_uid uuid := auth.uid();
begin
    if v_uid is null then return; end if;
    if p_text is null or char_length(trim(p_text)) = 0 or char_length(p_text) > 200 then return; end if;
    if p_path is not null and (left(p_path, 1) <> '/' or char_length(p_path) > 300) then return; end if;
    if p_tone not in ('info', 'success', 'error', 'message') then p_tone := 'info'; end if;
    insert into public.profile_notifications (profile_id, kind, meta, dedupe_key)
    values (v_uid, 'status_notice',
            jsonb_build_object('text', trim(p_text), 'path', p_path, 'tone', p_tone),
            coalesce(p_dedupe, md5(p_text) || ':' || to_char(now() at time zone 'America/Porto_Velho', 'YYYYMMDD')))
    on conflict (profile_id, dedupe_key) do nothing;
end
$$;

revoke all on function public.record_status_notice(text, text, text, text) from public, anon;
grant execute on function public.record_status_notice(text, text, text, text) to authenticated;
