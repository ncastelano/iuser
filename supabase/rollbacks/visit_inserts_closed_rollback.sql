-- Desfaz a migration 20261130000178 (volta as inserções abertas). Use só em emergência.
DROP FUNCTION IF EXISTS public.record_site_visit(text, text, text);
CREATE POLICY "Anyone can insert site visits" ON public.site_visits FOR INSERT WITH CHECK (true);
CREATE POLICY "Permitir registrar visitas" ON public.profile_visits FOR INSERT WITH CHECK (true);
CREATE POLICY "allow_insert_store_visits" ON public.store_visits FOR INSERT WITH CHECK (true);
CREATE POLICY "Anyone can insert profile views" ON public.profile_views FOR INSERT WITH CHECK (true);
CREATE POLICY "Permitir inserção para todos" ON public.store_views FOR INSERT WITH CHECK (true);
