-- 20261230000248_forum_release_flash_loop.sql
-- Novidade no Fórum (3.0.80): o Flash não acaba mais; quando uma categoria esgota, recomeça. Só DADOS; reaplicável.
INSERT INTO public.forum_releases (version, title, summary, added, improved, removed, released_at)
SELECT '3.0.80', 'Flash sem fim',
       'O Flash não termina mais. Quando você passa por tudo de uma categoria, ela recomeça do começo, com as pessoas mais novas primeiro.',
       ARRAY['O Flash recomeça a categoria quando não há nada novo, em vez de parar']::text[],
       ARRAY['Chegou agora mostra as pessoas que entraram recentemente, de novo, quando a volta recomeça']::text[],
       ARRAY['"Você viu tudo do iUser" saiu do Flash']::text[],
       now() + interval '1 second'
WHERE NOT EXISTS (SELECT 1 FROM public.forum_releases WHERE version = '3.0.80');
