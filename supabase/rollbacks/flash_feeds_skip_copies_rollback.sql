-- Rollback de 20261230000229_flash_feeds_skip_copies.sql: os feeds do flash voltam a incluir as cópias de publicações como flash.
-- Só tira o filtro que a migração acrescentou; não mexe em dados.
do $$
declare
  f record;
  v_def text;
  v_novo text;
begin
  for f in
    select * from (values
      ('get_flash_feed',          'FROM public.flashes f JOIN (SELECT 1) AS _sem_copia ON f.origin_publication_id IS NULL', 'FROM public.flashes f'),
      ('get_flash_filtered',      'FROM public.flashes f JOIN (SELECT 1) AS _sem_copia ON f.origin_publication_id IS NULL', 'FROM public.flashes f'),
      ('_flash_cycle_candidates', 'join (select 1) as _sem_copia on f.origin_publication_id is null', '')
    ) as t(nome, trecho, antigo)
  loop
    select pg_get_functiondef(p.oid) into v_def
      from pg_proc p where p.proname = f.nome and p.pronamespace = 'public'::regnamespace
     order by p.oid limit 1;
    if v_def is null then
      raise exception 'funcao % nao encontrada', f.nome;
    end if;
    if v_def not like ('%' || f.trecho || '%') then
      continue;  -- já sem o filtro
    end if;
    v_novo := replace(v_def, f.trecho, f.antigo);
    execute v_novo;
  end loop;
end $$;
