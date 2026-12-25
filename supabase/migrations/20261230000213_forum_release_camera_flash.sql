-- 20261230000213_forum_release_camera_flash.sql
-- Novidade no Fórum (/forum → Novidades): postar flash abre a câmera direto (foto, vídeo, galeria e só texto).
-- Só DADOS; reaplicável.
INSERT INTO public.forum_releases (version, title, summary, added, improved, removed, released_at)
SELECT '3.0.72', 'Postar flash pela câmera',
       'Ao tocar no + do Flash, a câmera abre na hora, como no WhatsApp: foto com um toque, vídeo segurando o botão, galeria ou só texto.',
       ARRAY['Câmera direto no postar: tirar foto, gravar vídeo (até 1 minuto), escolher da galeria ou postar só texto',
             'Figurinhas, local e legenda na mesma tela, antes de postar']::text[],
       ARRAY['Postar flash ficou mais rápido: não tem mais a janela de texto e arquivo no meio do caminho']::text[],
       ARRAY[]::text[],
       now() + interval '1 second'
WHERE NOT EXISTS (SELECT 1 FROM public.forum_releases WHERE version = '3.0.72');
