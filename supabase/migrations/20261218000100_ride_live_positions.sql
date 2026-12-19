-- Posição ao vivo na corrida (passageiro e motorista), como na v3.
-- A posição do PASSAGEIRO só é gravada por ele (função) e só é entregue ao MOTORISTA da corrida
-- quando ele está a até 500 m. A posição do MOTORISTA vai ao passageiro da corrida (driver_pricing).
-- A tabela não tem acesso direto do app: tudo passa por estas funções.

create table if not exists public.ride_live_positions (
    ride_id uuid primary key references public.ride_requests(id) on delete cascade,
    lat double precision not null check (lat between -90 and 90),
    lng double precision not null check (lng between -180 and 180),
    updated_at timestamptz not null default now()
);
alter table public.ride_live_positions enable row level security;
revoke all on public.ride_live_positions from public, anon, authenticated;

create or replace function public._ride_dist_m(a_lat double precision, a_lng double precision, b_lat double precision, b_lng double precision)
returns double precision language sql immutable as $$
    select 2 * 6371000 * asin(sqrt(
        power(sin(radians(b_lat - a_lat) / 2), 2)
        + cos(radians(a_lat)) * cos(radians(b_lat)) * power(sin(radians(b_lng - a_lng) / 2), 2)))
$$;

-- o passageiro grava a própria posição (só na corrida dele, aceita e com motorista)
create or replace function public.publish_my_ride_position(p_ride uuid, p_lat double precision, p_lng double precision)
returns void language plpgsql security definer set search_path = public as $$
declare
    uid uuid := auth.uid();
    r record;
begin
    if uid is null then raise exception 'Entre na sua conta' using errcode = '42501'; end if;
    select * into r from ride_requests where id = p_ride;
    if not found or r.requester_id <> uid then raise exception 'Sem permissão para esta corrida' using errcode = '42501'; end if;
    if r.status <> 'accepted' or r.driver_id is null then return; end if;
    insert into ride_live_positions (ride_id, lat, lng, updated_at) values (p_ride, p_lat, p_lng, now())
    on conflict (ride_id) do update set lat = excluded.lat, lng = excluded.lng, updated_at = now();
end $$;

-- o motorista vê a posição do passageiro SÓ quando ele está a até 500 m (e a posição é recente)
create or replace function public.get_ride_passenger_position(p_ride uuid)
returns table (lat double precision, lng double precision, distance_m integer, updated_at timestamptz)
language plpgsql security definer set search_path = public as $$
declare
    uid uuid := auth.uid();
    r record;
    dp record;
    pos record;
    d double precision;
begin
    if uid is null then return; end if;
    select * into r from ride_requests where id = p_ride;
    if not found or r.driver_id is distinct from uid or r.status <> 'accepted' then return; end if;
    select live_lat, live_lng into dp from driver_pricing where driver_id = uid;
    if not found or dp.live_lat is null or dp.live_lng is null then return; end if;
    select * into pos from ride_live_positions where ride_id = p_ride;
    if not found then return; end if;
    if pos.updated_at < now() - interval '2 minutes' then return; end if;
    d := public._ride_dist_m(dp.live_lat, dp.live_lng, pos.lat, pos.lng);
    if d > 500 then return; end if;
    return query select pos.lat, pos.lng, round(d)::integer, pos.updated_at;
end $$;

-- o passageiro vê a posição do motorista (a mesma que a v3 mostra)
create or replace function public.get_ride_driver_position(p_ride uuid)
returns table (lat double precision, lng double precision, updated_at timestamptz)
language plpgsql security definer set search_path = public as $$
declare
    uid uuid := auth.uid();
    r record;
    dp record;
begin
    if uid is null then return; end if;
    select * into r from ride_requests where id = p_ride;
    if not found or r.requester_id <> uid or r.status <> 'accepted' or r.driver_id is null then return; end if;
    select live_lat, live_lng, live_updated_at into dp from driver_pricing where driver_id = r.driver_id;
    if not found or dp.live_lat is null or dp.live_lng is null then return; end if;
    return query select dp.live_lat, dp.live_lng, dp.live_updated_at;
end $$;

revoke all on function public.publish_my_ride_position(uuid, double precision, double precision) from public, anon;
revoke all on function public.get_ride_passenger_position(uuid) from public, anon;
revoke all on function public.get_ride_driver_position(uuid) from public, anon;
grant execute on function public.publish_my_ride_position(uuid, double precision, double precision) to authenticated;
grant execute on function public.get_ride_passenger_position(uuid) to authenticated;
grant execute on function public.get_ride_driver_position(uuid) to authenticated;
