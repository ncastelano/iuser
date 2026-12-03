-- Desfaz a 20261130000218: remove a preferência da janela "Pedidos agora".
ALTER TABLE public.driver_pricing DROP COLUMN IF EXISTS alert_window_enabled;
