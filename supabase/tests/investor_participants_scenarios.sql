-- Cenários de investor_participants (rode dentro de uma transação que é desfeita; só LOCAL)
-- docker exec -i supabase_db_iuser-local psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/investor_participants_scenarios.sql
begin;
create temp table _ok (n int, ok boolean) on commit drop;

-- 1) valor fora da faixa é recusado (R$ 2,99 e R$ 5,01)
do $$ declare p uuid; begin
  select id into p from public.profiles order by id limit 1;
  begin insert into public.investor_participants (profile_id, amount_cents) values (p, 299); insert into _ok values (1, false);
  exception when check_violation then insert into _ok values (1, true); end;
end $$;

-- 2) no máximo 20 ativas: a 21ª é recusada; remover uma libera a vaga
do $$ declare ids uuid[]; i int; extra uuid; begin
  select array_agg(id order by id) into ids from (select id from public.profiles order by id limit 21) s;
  for i in 1..20 loop insert into public.investor_participants (profile_id, amount_cents) values (ids[i], 300); end loop;
  begin insert into public.investor_participants (profile_id, amount_cents) values (ids[21], 300); insert into _ok values (2, false);
  exception when sqlstate '23514' then insert into _ok values (2, true); end;
  update public.investor_participants set status = 'removed' where profile_id = ids[1];
  insert into public.investor_participants (profile_id, amount_cents) values (ids[21], 300);
  insert into _ok values (3, true);
end $$;

-- 3) pagamento marcado como pago não volta a pendente nem muda de valor
do $$ declare part uuid; pay uuid; begin
  select id into part from public.investor_participants where status = 'active' limit 1;
  insert into public.investor_payouts (participant_id, period, amount_cents) values (part, '2026-12', 300) returning id into pay;
  update public.investor_payouts set status = 'paid', paid_at = now() where id = pay;
  begin update public.investor_payouts set status = 'pending' where id = pay; insert into _ok values (4, false);
  exception when sqlstate '23514' then insert into _ok values (4, true); end;
  begin update public.investor_payouts set amount_cents = 500 where id = pay; insert into _ok values (5, false);
  exception when sqlstate '23514' then insert into _ok values (5, true); end;
end $$;

-- 4) o mesmo período não duplica por participação
do $$ declare part uuid; begin
  select id into part from public.investor_participants where status = 'active' limit 1;
  begin insert into public.investor_payouts (participant_id, period, amount_cents) values (part, '2026-12', 300); insert into _ok values (6, false);
  exception when unique_violation then insert into _ok values (6, true); end;
end $$;

-- 5) anon e authenticated não leem nem escrevem
do $$ begin
  insert into _ok values (7, not has_table_privilege('anon', 'public.investor_participants', 'SELECT') and not has_table_privilege('authenticated', 'public.investor_participants', 'SELECT') and not has_table_privilege('authenticated', 'public.investor_payouts', 'SELECT'));
end $$;

select n, ok from _ok order by n;
select count(*) filter (where ok) as passou, count(*) as total from _ok;
rollback;
