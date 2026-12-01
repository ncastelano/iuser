-- Auditoria A3 (30/11/2026): o Sentry (registro de erros) passa a ser um serviço pago/externo do iUser.
-- Regra do projeto: todo serviço externo entra na aba Financeiro (service_expenses). Plano gratuito no começo: custo 0.
insert into public.service_expenses (service_name, category, monthly_cost, billing_cycle, notes)
select 'Sentry', 'monitoramento', 0, 'monthly',
  'Registro de erros do app (navegador e servidor). Plano gratuito no começo; projeto iuser na organização iuser. Usado em src/instrumentation.ts, src/instrumentation-client.ts e src/app/error.tsx (chave pública NEXT_PUBLIC_SENTRY_DSN).'
where not exists (select 1 from public.service_expenses where service_name = 'Sentry');
