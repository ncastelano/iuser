-- 20261230000206_forum_release_flash_2.sql
-- Novidade no Fórum (/forum → Novidades): o Flash em ciclo infinito, Conversar e avisos. Só DADOS; reaplicável.
INSERT INTO public.forum_releases (version, title, summary, added, improved, removed, released_at)
SELECT '3.0.66', 'Flash sem fim, com avisos e conversa',
       'O Flash agora não para de rolar: as posições voltam do começo quando acabam. Você vê o que já passou por você, pode conversar com quem aparece e recebe aviso quando sai flash novo.',
       ARRAY['Vistos recentemente: a lista do que você já viu no Flash, com botão para desligar os avisos',
             'Conversar no cartão de pessoa: "O que falam de mim" ou conversa privada (só com o chat aberto)',
             'Avisos no celular quando sai um flash novo (no máximo um por pessoa por hora)',
             'O flash aparece no perfil da pessoa, com botão para postar']::text[],
       ARRAY['O Ver de um flash abre o flash, e o avatar leva ao perfil',
             'Entrar pela v4 mostra os erros de login em português',
             'Foto da loja aparece no menu de modos']::text[],
       ARRAY[]::text[],
       now() + interval '1 second'
WHERE NOT EXISTS (SELECT 1 FROM public.forum_releases WHERE version = '3.0.66');
