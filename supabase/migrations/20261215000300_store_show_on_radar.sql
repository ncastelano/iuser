-- "Visível no Radar" da LOJA: o dono decide se a loja aparece no mapa do Radar (o padrão é aparecer, como sempre foi).
-- É um interruptor público (a loja some ou volta no mapa de todo mundo), então a coluna entra nas listas públicas:
-- esta migration (GRANT), src/lib/publicColumns.ts e o teste de exposição. Só o dono da loja grava (GRANT UPDATE de coluna).
DO $$
DECLARE
    cols text := 'show_on_radar';
BEGIN
    ALTER TABLE public.stores ADD COLUMN IF NOT EXISTS show_on_radar boolean NOT NULL DEFAULT true;
    EXECUTE format('GRANT SELECT (%s) ON public.stores TO anon, authenticated', cols);
    EXECUTE format('GRANT UPDATE (%s) ON public.stores TO authenticated', cols);
END $$;
