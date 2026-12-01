-- Cenários da migration 20261130000175 (confirm_appointment só pelo convidado). Roda numa transação DESFEITA, só LOCAL/staging:
--   docker exec -i -e PGPASSWORD=<senha-local> supabase_db_iuser-local psql -h 127.0.0.1 -U supabase_admin -d postgres -v ON_ERROR_STOP=1 < supabase/tests/confirm_appointment_scenarios.sql
-- Cada cenário imprime OK; qualquer falha interrompe com erro.
begin;

-- três pessoas reais do banco: quem convida (a), o convidado (b) e um estranho (c)
create temp table t_p as
select id, "profileSlug" as slug, row_number() over (order by id) as n
from public.profiles where "profileSlug" is not null order by id limit 3;

-- convite pessoal (sem loja) num horário que ninguém usa, com as duas cópias: a de quem convidou (outgoing) e a do convidado (incoming)
create temp table t_ap (kind text, id uuid);
with a as (select id, slug from t_p where n = 1), b as (select id, slug from t_p where n = 2),
ins_in as (
  insert into public.appointments (customer_id, customer_slug, owner_id, owner_slug, date, time, service_name, status, direction)
  select b.id, b.slug, a.id, a.slug, date '2099-01-02', time '03:17', 'Teste convite', 'pending', 'incoming' from a, b
  returning id
), ins_out as (
  insert into public.appointments (customer_id, customer_slug, owner_id, owner_slug, date, time, service_name, status, direction)
  select a.id, a.slug, a.id, a.slug, date '2099-01-02', time '03:17', 'Teste convite', 'pending', 'outgoing' from a
  returning id
)
insert into t_ap select 'in', id from ins_in union all select 'out', id from ins_out;

grant select on t_ap, t_p to anon, authenticated;

-- 1) visitante sem login não executa a função
do $$ begin
  if has_function_privilege('anon', 'public.confirm_appointment(uuid)', 'EXECUTE') then
    raise exception 'FALHOU 1: anon ainda executa confirm_appointment';
  end if;
  raise notice 'OK 1: visitante sem login não executa';
end $$;

-- 2) um estranho (c) não confirma o convite de b
select set_config('request.jwt.claims', json_build_object('sub', (select id from t_p where n = 3), 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ begin
  begin
    perform public.confirm_appointment((select id from t_ap where kind = 'in'));
    raise exception 'FALHOU 2: estranho confirmou o convite';
  exception when insufficient_privilege then
    raise notice 'OK 2: estranho é recusado';
  end;
end $$;

-- 3) quem convidou (a) também não confirma no lugar do convidado
select set_config('request.jwt.claims', json_build_object('sub', (select id from t_p where n = 1), 'role', 'authenticated')::text, true);
do $$ begin
  begin
    perform public.confirm_appointment((select id from t_ap where kind = 'in'));
    raise exception 'FALHOU 3: quem convidou confirmou pelo convidado';
  exception when insufficient_privilege then
    raise notice 'OK 3: quem convidou não confirma pelo convidado';
  end;
end $$;

-- 4) o convidado (b) confirma, e a cópia de quem convidou (sem loja) também fica confirmada
select set_config('request.jwt.claims', json_build_object('sub', (select id from t_p where n = 2), 'role', 'authenticated')::text, true);
select public.confirm_appointment((select id from t_ap where kind = 'in'));
reset role;
do $$
declare v_in text; v_out text;
begin
  select status::text into v_in from public.appointments where id = (select id from t_ap where kind = 'in');
  select status::text into v_out from public.appointments where id = (select id from t_ap where kind = 'out');
  if v_in <> 'confirmed' then raise exception 'FALHOU 4: convite não confirmado (%)', v_in; end if;
  if v_out <> 'confirmed' then raise exception 'FALHOU 4: cópia de quem convidou ficou %', v_out; end if;
  raise notice 'OK 4: convidado confirma e a cópia sem loja acompanha';
end $$;

rollback;
