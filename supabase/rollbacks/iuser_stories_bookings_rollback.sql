-- Rollback do passo 2 das histórias (agendamentos). Desfaz 20261219000200_iuser_stories_bookings.sql.
-- Antes: apaga as histórias e perguntas de agendamento e os avisos "story_booking_ask" (tipos que deixam de existir).
begin;
delete from public.profile_notifications where kind = 'story_booking_ask';
delete from public.iuser_stories where kind in ('agendamento_loja', 'agendamento_pessoa');
drop trigger if exists iuser_story_booking_created on public.appointments;
drop trigger if exists iuser_story_booking_cancelled on public.appointments;
drop function if exists public.store_set_bookings_public(uuid, boolean);
drop function if exists public.story_set_booking_mode(text);
drop function if exists public.story_booking_pending();
drop function if exists public.story_booking_decide(uuid, text);
drop function if exists public._story_booking_cancelled();
drop function if exists public._story_booking_created();
drop table if exists public.story_booking_asks;
alter table public.iuser_stories drop constraint if exists iuser_stories_kind_check;
alter table public.iuser_stories add constraint iuser_stories_kind_check check (kind in (
    'pessoa_entrou', 'loja_abriu', 'produto_publicado', 'servico_publicado',
    'publicacao_feita', 'veiculo_cadastrado', 'venda_loja', 'servico_feito'));
alter table public.profiles drop constraint if exists profiles_story_bookings_mode_check;
alter table public.profiles drop column if exists story_bookings_mode;
alter table public.stores drop column if exists story_bookings_public;
do $$
declare
    v_name text;
    v_def text;
begin
    select c.conname, pg_get_constraintdef(c.oid) into v_name, v_def
      from pg_constraint c
     where c.conrelid = 'public.profile_notifications'::regclass and c.contype = 'c'
       and pg_get_constraintdef(c.oid) like '%story_booking_ask%'
     limit 1;
    if v_name is not null then
        execute format('alter table public.profile_notifications drop constraint %I', v_name);
        execute format('alter table public.profile_notifications add constraint %I check (%s)', v_name,
            replace(substring(v_def from 'CHECK \((.*)\)$'), '''story_booking_ask''::text, ', ''));
    end if;
end $$;
commit;
