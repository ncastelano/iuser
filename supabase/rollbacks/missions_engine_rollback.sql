-- Rollback do motor de missões (20261130000207). Só para o ambiente local ou antes de qualquer publicação.
-- Remove as conquistas de missão, as regras mis_* e as funções; ajusta os totais de XP de trilha que essas conquistas somaram.
-- Não toca no restante do livro de pontos. Rode dentro de uma transação e confira antes de confirmar.
begin;
do $$ begin
  if exists (select 1 from cron.job where jobname = 'missions-evaluate') then
    perform cron.unschedule('missions-evaluate');
  end if;
exception when undefined_table or invalid_schema_name then null;
end $$;

-- ajusta o total de XP de trilha (e o de pessoa, se counts_person) que as missões somaram
update public.profile_track_points t set total = t.total - s.pts
  from (select profile_id, track, sum(points) as pts from public.profile_points_events
         where action like 'mis\_%' and kind = 'award' group by profile_id, track) s
 where t.profile_id = s.profile_id and t.track = s.track;

delete from public.profile_points_events where action like 'mis\_%';
delete from public.point_rules where event like 'mis\_%';
delete from public.point_events where event like 'mis\_%';

drop function if exists public.my_missions();
drop function if exists public.check_my_missions();
drop function if exists public._missions_evaluate_batch(integer);
drop function if exists public._missions_evaluate(uuid);
drop function if exists public._mission_metric(uuid, text, timestamptz, timestamptz);
drop function if exists public._mission_window(text, timestamptz);
drop table if exists public.mission_completions;
drop table if exists public.missions;
commit;
