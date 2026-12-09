-- Novidade da versão 3.0.50 (publicada no Fórum): imagens nas novidades e teto mensal de indicação.
-- Publicada por SQL porque é o texto da versão; as imagens que mostram o que mudou o admin envia
-- depois, pelo painel (Admin → Fórum). Idempotente.
INSERT INTO public.forum_releases (version, title, summary, added, improved, removed, released_at)
SELECT '3.0.50',
       'Novidades com imagens e limite de indicação',
       'Cada novidade agora mostra o que mudou em imagens. Os ganhos por indicação têm limite por dia e por mês, e o limite mensal é editável pelo administrador.',
       ARRAY[
         'Imagens nas novidades do Fórum: até 6 por versão, com legenda',
         'Teto mensal de indicação de R$ 300 por pessoa (além do diário de R$ 50), para proteger contra golpes',
         'Teto mensal de indicação editável em Admin → Crédito promocional'
       ],
       ARRAY[
         'Card "Ganhe indicando" mostra os limites de dia e de mês direto do banco',
         'Visitantes do perfil: números abreviados quando o cartão está fechado',
         'Botões "Ver meu Perfil" e "Novo compromisso" no mesmo estilo'
       ],
       ARRAY['Valores de limite escritos à mão no card de indicação'],
       now()
WHERE NOT EXISTS (SELECT 1 FROM public.forum_releases WHERE version = '3.0.50');
