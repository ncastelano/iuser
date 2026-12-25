-- 20261230000209_flash_insert_stickers_grant.sql
-- Postar um flash falhava com "permission denied for table flashes" (403): o INSERT do app
-- manda a coluna stickers, e o GRANT de INSERT em flashes nunca a incluiu (só author_id, content,
-- media_url, media_type e place_*). Aqui a coluna entra no GRANT. Não abre nada além disso.
-- Também publica a novidade no Fórum. Reaplicável.

GRANT INSERT (stickers) ON public.flashes TO authenticated;

-- o gatilho que confere as figurinhas (stickers_check_refs) roda como quem envia, e a função que ele chama
-- (stickers_refs_exist) está fechada para o app de propósito (é um teste de existência). Faz o gatilho rodar
-- com o privilégio do dono da função: ele só confere e lança erro, não devolve dado nenhum.
ALTER FUNCTION public.stickers_check_refs() SECURITY DEFINER SET search_path = public;

INSERT INTO public.forum_releases (version, title, summary, added, improved, removed, released_at)
SELECT '3.0.68', 'Postar flash volta a funcionar',
       'Corrigido o erro ao publicar um flash. Os seus flashes também aparecem no painel do perfil.',
       ARRAY['No painel do perfil, a seção Flashes mostra os flashes que você postou']::text[],
       ARRAY['Publicar um flash com figurinhas funciona de novo']::text[],
       ARRAY[]::text[],
       now() + interval '1 second'
WHERE NOT EXISTS (SELECT 1 FROM public.forum_releases WHERE version = '3.0.68');
