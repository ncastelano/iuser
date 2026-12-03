-- Preferência do motorista: receber o aviso "Pedidos agora" na tela (a janela de corridas que aparece por cima do app).
-- Padrão ligado. Desligada, nenhum pedido aparece na tela; ele segue em "Corridas e entregas" e na barra (pedido privado).
ALTER TABLE public.driver_pricing ADD COLUMN IF NOT EXISTS alert_window_enabled boolean NOT NULL DEFAULT true;
