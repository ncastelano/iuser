-- Os feeds do flash deixam de mostrar a CÓPIA de uma publicação como flash: a publicação já aparece pelo ramo
-- de publicações (products), então sem isso cada publicação apareceria duas vezes. O resultado do feed não muda.
-- Trocar o ramo de publicações pelas cópias é a próxima etapa (ver a migração 20261230000228).
-- Cada troca confere antes que o trecho existe exatamente uma vez; se não existir, a migração para sem alterar nada.
-- Rollback: supabase/rollbacks/flash_feeds_skip_copies_rollback.sql

do $$
declare
  f record;
  v_def text;
  v_novo text;
  v_n int;
begin
  for f in
    select * from (values
      ('get_flash_feed',           'FROM public.flashes f',  'FROM public.flashes f JOIN (SELECT 1) AS _sem_copia ON f.origin_publication_id IS NULL'),
      ('get_flash_filtered',       'FROM public.flashes f',  'FROM public.flashes f JOIN (SELECT 1) AS _sem_copia ON f.origin_publication_id IS NULL'),
      ('_flash_cycle_candidates',  'from flashes f join profiles pr on pr.id = f.author_id', 'from flashes f join profiles pr on pr.id = f.author_id join (select 1) as _sem_copia on f.origin_publication_id is null')
    ) as t(nome, trecho, novo)
  loop
    select pg_get_functiondef(p.oid) into v_def
      from pg_proc p where p.proname = f.nome and p.pronamespace = 'public'::regnamespace
     order by p.oid limit 1;
    if v_def is null then
      raise exception 'funcao % nao encontrada', f.nome;
    end if;
    if v_def like ('%' || '_sem_copia' || '%') then
      continue;  -- já aplicada
    end if;
    v_n := (length(v_def) - length(replace(v_def, f.trecho, ''))) / length(f.trecho);
    if v_n <> 1 then
      raise exception 'trecho de % aparece % vezes (esperado 1): migracao parada sem alterar nada', f.nome, v_n;
    end if;
    v_novo := replace(v_def, f.trecho, f.novo);
    execute v_novo;
  end loop;
end $$;
