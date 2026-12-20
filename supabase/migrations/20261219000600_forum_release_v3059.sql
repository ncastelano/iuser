-- 20261219000600_forum_release_v3059.sql
-- Novidade no Fórum (/forum → Novidades): ajustes da corrida, do perfil e do aviso de instalação. Só DADOS; reaplicável.
INSERT INTO public.forum_releases (version, title, summary, added, improved, removed, released_at)
SELECT '3.0.59', 'Corrida mais clara, perfil completo e instalação',
       'Ajustes no botão da corrida, na tela de pedir motorista, no perfil e no aviso para instalar o app.',
       ARRAY['Perfil: as conquistas (medalhas, títulos e placas) e os comentários de quem visitou aparecem no seu perfil']::text[],
       ARRAY['O botão da corrida nasce embaixo da tela ao sair da página inicial e voa a partir do card da corrida, na direção do botão',
             'Motorista aceito ganha uma cor própria (rosa), para não se confundir com os ícones laranja',
             'Falar com o motorista e Compartilhar corrida ficam lado a lado, com ícones, ocupando menos espaço',
             'O aviso "Instale o app do iUser" ganhou o botão "Já instalei": depois de tocar nele, não aparece mais'],
       ARRAY['O aviso de instalação aparecia em todas as páginas mesmo para quem já tinha o app']::text[],
       now() + interval '1 second'
WHERE NOT EXISTS (SELECT 1 FROM public.forum_releases WHERE version = '3.0.59');
