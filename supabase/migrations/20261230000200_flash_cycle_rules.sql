-- Regras do ciclo do Flash no banco (ordem das posições, o que cada uma mostra e as regras de não repetir).
-- O app só LÊ (get_flash_cycle_config). Quem muda a ordem ou liga/desliga uma posição é o admin, por SQL,
-- para ajustar o visual sem publicar código. Doc: docs/estudos/2026-12-23-flash-ciclo-regras.md

create table if not exists public.flash_cycle_slots (
    position integer primary key check (position between 1 and 99),
    slot_key text not null unique,
    title text not null,
    reason text not null,
    kind text not null check (kind in (
        'followed_store_news', 'followed_person_news', 'promotion', 'joined',
        'store_last_item', 'product_other_store', 'person_post', 'store_post',
        'new_store_first_product', 'desapegando', 'digital',
        'near_person', 'near_store', 'near_service', 'near_product')),
    enabled boolean not null default true,
    updated_at timestamptz not null default now()
);

create table if not exists public.flash_cycle_settings (
    id integer primary key default 1 check (id = 1),
    author_window integer not null default 5 check (author_window between 0 and 50),
    item_window integer not null default 10 check (item_window between 0 and 100),
    no_same_kind_in_row boolean not null default true,
    -- posição sem item agora: pula em silêncio (sem aviso no feed)
    skip_empty_silently boolean not null default true,
    updated_at timestamptz not null default now()
);

insert into public.flash_cycle_settings (id) values (1) on conflict (id) do nothing;

insert into public.flash_cycle_slots (position, slot_key, title, reason, kind) values
    (1,  'followed_store_news',    'Novidades da loja que segui',        'Última novidade de uma loja que você segue', 'followed_store_news'),
    (2,  'followed_person_news',   'Novidades do perfil que segui',      'Última novidade de uma pessoa que você segue', 'followed_person_news'),
    (3,  'promotion',              'Promoção',                           'Promoção de uma loja', 'promotion'),
    (4,  'joined',                 'Chegou agora',                       'Quem acabou de entrar no iUser', 'joined'),
    (5,  'store_last_item',        'Loja que adicionou seu último item', 'A loja que acabou de adicionar um item', 'store_last_item'),
    (6,  'product_other_store',    'Último produto de outra loja',       'Último produto adicionado que não é da loja da posição 5', 'product_other_store'),
    (7,  'person_post',            'Publicação de pessoa',               'Publicação de um perfil', 'person_post'),
    (8,  'store_post',             'Publicação de loja',                 'Publicação de uma loja', 'store_post'),
    (9,  'new_store_first_product','Nova loja com primeiro produto',     'Loja que entrou e adicionou o primeiro produto', 'new_store_first_product'),
    (10, 'desapegando',            'Desapegando',                        'Itens do Desapegando', 'desapegando'),
    (11, 'digital',                'Conteúdo digital',                   'Produto digital da vitrine', 'digital'),
    (12, 'near_person',            'Pessoa mais próxima',                'Pessoa mais perto de você', 'near_person'),
    (13, 'near_store',             'Loja mais próxima',                  'Loja mais perto de você', 'near_store'),
    (14, 'near_service',           'Serviço mais próximo',               'Serviço mais perto de você', 'near_service'),
    (15, 'near_product',           'Produto mais próximo',               'Produto mais perto de você', 'near_product')
on conflict (position) do nothing;

alter table public.flash_cycle_slots enable row level security;
alter table public.flash_cycle_settings enable row level security;
revoke all on public.flash_cycle_slots from public, anon, authenticated;
revoke all on public.flash_cycle_settings from public, anon, authenticated;
create policy flash_cycle_slots_read on public.flash_cycle_slots for select to anon, authenticated using (true);
create policy flash_cycle_settings_read on public.flash_cycle_settings for select to anon, authenticated using (true);
grant select on public.flash_cycle_slots to anon, authenticated;
grant select on public.flash_cycle_settings to anon, authenticated;

-- leitura pública: o app monta o ciclo com isso; só posições ligadas, na ordem
create or replace function public.get_flash_cycle_config()
returns jsonb
language sql
stable
set search_path to 'public'
as $$
    select jsonb_build_object(
        'slots', coalesce((
            select jsonb_agg(jsonb_build_object(
                'position', s.position, 'key', s.slot_key, 'title', s.title,
                'reason', s.reason, 'kind', s.kind) order by s.position)
            from public.flash_cycle_slots s where s.enabled), '[]'::jsonb),
        'settings', (select jsonb_build_object(
                'author_window', c.author_window, 'item_window', c.item_window,
                'no_same_kind_in_row', c.no_same_kind_in_row,
                'skip_empty_silently', c.skip_empty_silently)
            from public.flash_cycle_settings c where c.id = 1)
    );
$$;
revoke all on function public.get_flash_cycle_config() from public, anon, authenticated;
grant execute on function public.get_flash_cycle_config() to anon, authenticated;
