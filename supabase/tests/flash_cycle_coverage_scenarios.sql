-- Cenário (somente local/staging): cada posição do Flash devolve TODOS os itens, sem repetir e sem parar cedo.
-- Módulo testado: get_flash_cycle_items (migração 20261230000218). Não há outro teste de banco para o ciclo;
-- o de TypeScript (npm run test:flash-cycle) cobre só a regra no app.
-- Rodar: docker exec -i supabase_db_iuser-local psql -U postgres -d postgres < supabase/tests/flash_cycle_coverage_scenarios.sql
-- Falha com "não alcança todos" se alguma posição deixar de alcançar itens (defeito de 20/12: corte antes de tirar os vistos).
do $$
declare k text; ex text[]; r jsonb; got int; total int; passos int; vistos text[];
begin
  foreach k in array array['followed_store_news','followed_person_news','promotion','joined','flash','store_last_item','product_other_store','person_post','store_post','new_store_first_product','desapegando','digital','new_store','new_product','new_agenda'] loop
    ex := '{}'; passos := 0; got := 0;
    loop
      r := public.get_flash_cycle_items(k, 6, ex, null);
      exit when jsonb_array_length(r) = 0 or passos > 1000;
      passos := passos + 1;
      select array_agg(x->>'key') into vistos from jsonb_array_elements(r) x;
      ex := ex || vistos; got := got + jsonb_array_length(r);
    end loop;
    select jsonb_array_length(public.get_flash_cycle_items(k, 100000, '{}', null)) into total;
    raise notice '% : visto=% total=%', rpad(k,26), got, total;
    if got <> total then raise exception 'Flash: a posição % não alcança todos os itens (% de %)', k, got, total; end if;
  end loop;
end $$;
