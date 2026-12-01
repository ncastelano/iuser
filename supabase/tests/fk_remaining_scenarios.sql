-- Cenários da migration 20261130000180 (chaves estrangeiras restantes). Transação DESFEITA, só LOCAL/staging:
--   docker exec -i -e PGPASSWORD=<senha-local> supabase_db_iuser-local psql -h 127.0.0.1 -U supabase_admin -d postgres -v ON_ERROR_STOP=1 < supabase/tests/fk_remaining_scenarios.sql
begin;

-- 1) as 17 chaves existem, estão validadas e nenhuma linha está órfã
do $$
declare r record; n int := 0; orphans bigint;
begin
  for r in select * from (values
    ('admin_manual_access_log','profile_id','profiles'),('appointments','store_id','stores'),('carts','product_id','products'),
    ('commissions','plan_id','plans'),('commissions','subscription_id','subscriptions'),('commissions','wallet_transaction_id','wallet_transactions'),
    ('delivery_cycle_events','order_id','orders'),('delivery_cycle_events','store_id','stores'),('order_items','product_id','products'),
    ('outdoor_bought_points','purchase_id','purchases'),('outdoor_multipliers','purchase_id','purchases'),
    ('ride_offers','order_id','orders'),('ride_offers','store_id','stores'),('store_activity_push','store_id','stores'),
    ('store_checkin_log','profile_id','profiles'),('store_checkin_log','store_id','stores'),('store_slot_grants','profile_id','profiles')
  ) as v(t, c, p)
  loop
    if not exists (select 1 from pg_constraint k join pg_class c on c.oid=k.conrelid
                   where k.contype='f' and c.relname=r.t and k.convalidated
                     and k.confrelid = ('public.'||r.p)::regclass
                     and k.conkey = array[(select attnum from pg_attribute where attrelid=c.oid and attname=r.c)]::int2[]) then
      raise exception 'FALHOU 1: falta chave validada em %.%', r.t, r.c;
    end if;
    execute format('select count(*) from public.%I s where s.%I is not null and not exists (select 1 from public.%I q where q.id = s.%I)', r.t, r.c, r.p, r.c) into orphans;
    if orphans <> 0 then raise exception 'FALHOU 1: % linha(s) órfã(s) em %.%', orphans, r.t, r.c; end if;
    n := n + 1;
  end loop;
  if n <> 17 then raise exception 'FALHOU 1: esperava 17 pares, conferi %', n; end if;
  raise notice 'OK 1: 17 chaves validadas e sem órfãos';
end $$;

-- 2) a chave de order_items.product_id está como NO ACTION (apagar produto vendido é recusado)
do $$ begin
  if not exists (select 1 from pg_constraint k join pg_class c on c.oid=k.conrelid
                 where c.relname='order_items' and k.conname='order_items_product_id_fkey' and k.confdeltype='a') then
    raise exception 'FALHOU 2: order_items_product_id_fkey não é NO ACTION';
  end if;
  raise notice 'OK 2: histórico de venda protegido (NO ACTION)';
end $$;

rollback;
