-- Joining is a direct insert, so progress is counted here rather than taken
-- from the client. Uses the same window save_session recounts on each save.
create or replace function public.prepare_quest_participant()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_quest public.quests;
  v_tz text;
begin
  if auth.role() is distinct from 'authenticated' then
    return new;
  end if;

  select * into v_quest from public.quests q where q.id = new.quest_id;
  select coalesce(p.timezone, 'UTC') into v_tz from public.profiles p where p.id = new.user_id;

  if v_quest.ends_on < (now() at time zone v_tz)::date then
    raise exception 'This quest has ended.';
  end if;

  new.joined_at := now();
  select count(distinct (s.started_at at time zone v_tz)::date)
  into new.progress_days
  from public.sessions s
  where s.user_id = new.user_id
    and (v_quest.skill_id is null or s.skill_id = v_quest.skill_id)
    and (s.started_at at time zone v_tz)::date between v_quest.starts_on and v_quest.ends_on;
  return new;
end;
$$;

create trigger quest_participants_prepare
  before insert on public.quest_participants
  for each row execute function public.prepare_quest_participant();
