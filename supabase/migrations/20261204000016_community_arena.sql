-- 0016: community-made Arena — members open co-op rooms, start guilds and
-- schedule meetups, set weekly quests and standards, and post attempts.
--
-- Production starts with none of these (seed.sql is local-only), and until now
-- nothing in the app could create them, so every Arena tab was a dead end.
-- Each kind of content gets one security-definer function that validates it,
-- and direct client inserts are closed so that function is the only way in.
-- Community content must point at an approved skill: pending custom skills are
-- invisible to everyone but their creator, so nobody else could tell what a
-- room or quest for one was about.

-- ─── creators can still delete their accounts ───────────────────────────────
-- These had no ON DELETE action, so creating any of them blocked delete_account.
alter table public.quests
  drop constraint quests_created_by_fkey,
  add constraint quests_created_by_fkey
    foreign key (created_by) references public.profiles (id) on delete set null;

alter table public.coop_rooms
  drop constraint coop_rooms_created_by_fkey,
  add constraint coop_rooms_created_by_fkey
    foreign key (created_by) references public.profiles (id) on delete set null;

alter table public.guilds
  drop constraint guilds_created_by_fkey,
  add constraint guilds_created_by_fkey
    foreign key (created_by) references public.profiles (id) on delete set null;

alter table public.standards
  add column created_by uuid references public.profiles (id) on delete set null;

-- ─── shared guard ────────────────────────────────────────────────────────────
create or replace function public.assert_community_skill(p_skill_id uuid)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if p_skill_id is null or not exists (
    select 1 from public.skills s where s.id = p_skill_id and s.status = 'approved'
  ) then
    raise exception 'Pick a skill from the catalogue.';
  end if;
end;
$$;

-- ─── co-op rooms ─────────────────────────────────────────────────────────────
-- One live room per host. Close any older duplicates before enforcing it.
update public.coop_rooms r
set ended_at = now()
where r.ended_at is null
  and r.created_by is not null
  and exists (
    select 1 from public.coop_rooms newer
    where newer.created_by = r.created_by
      and newer.ended_at is null
      and (newer.started_at, newer.id) > (r.started_at, r.id)
  );

create unique index coop_rooms_one_live_per_host
  on public.coop_rooms (created_by)
  where ended_at is null;

drop policy "users open rooms" on public.coop_rooms;
revoke insert on public.coop_rooms from authenticated, anon;

-- Hosts may only end their room (the existing policy limits it to their own).
revoke update on public.coop_rooms from authenticated, anon;
grant update (ended_at) on public.coop_rooms to authenticated;

create or replace function public.open_room(p_skill_id uuid, p_title text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_title text := btrim(coalesce(p_title, ''));
  v_id uuid;
begin
  if v_user is null then raise exception 'not authenticated'; end if;
  if char_length(v_title) not between 3 and 60 then
    raise exception 'Give your room a name of 3 to 60 characters.';
  end if;
  perform public.assert_community_skill(p_skill_id);

  -- Opening a new room closes the host's previous one.
  update public.coop_rooms set ended_at = now()
  where created_by = v_user and ended_at is null;

  insert into public.coop_rooms (skill_id, title, created_by)
  values (p_skill_id, v_title, v_user)
  returning id into v_id;
  return v_id;
end;
$$;

-- ─── guilds + meetups ────────────────────────────────────────────────────────
-- Founders can still edit their guild directly, so the limits live on the table.
alter table public.guilds
  add constraint guilds_field_lengths check (
    char_length(name) between 3 and 60
    and coalesce(char_length(city), 0) <= 60
    and coalesce(char_length(place), 0) <= 120
    and coalesce(char_length(description), 0) <= 300
  ) not valid;

drop policy "users create guilds" on public.guilds;
revoke insert on public.guilds from authenticated, anon;

drop policy "guild creators add events" on public.events;
revoke insert on public.events from authenticated, anon;

create or replace function public.create_guild(
  p_name text,
  p_skill_id uuid,
  p_city text default null,
  p_place text default null,
  p_description text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_name text := btrim(coalesce(p_name, ''));
  v_id uuid;
begin
  if v_user is null then raise exception 'not authenticated'; end if;
  if char_length(v_name) not between 3 and 60 then
    raise exception 'Give your guild a name of 3 to 60 characters.';
  end if;
  perform public.assert_community_skill(p_skill_id);
  if (select count(*) from public.guilds g
      where g.created_by = v_user and g.created_at > now() - interval '1 day') >= 3 then
    raise exception 'You can start up to 3 guilds a day.';
  end if;

  insert into public.guilds (name, skill_id, city, place, description, created_by)
  values (
    v_name,
    p_skill_id,
    nullif(btrim(coalesce(p_city, '')), ''),
    nullif(btrim(coalesce(p_place, '')), ''),
    nullif(btrim(coalesce(p_description, '')), ''),
    v_user
  )
  returning id into v_id;

  insert into public.guild_members (guild_id, user_id) values (v_id, v_user);
  return v_id;
end;
$$;

create or replace function public.schedule_meetup(
  p_guild_id uuid,
  p_starts_at timestamptz,
  p_place text default null,
  p_title text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_guild public.guilds;
  v_place text := nullif(btrim(coalesce(p_place, '')), '');
  v_title text := nullif(btrim(coalesce(p_title, '')), '');
  v_id uuid;
begin
  if v_user is null then raise exception 'not authenticated'; end if;
  select * into v_guild from public.guilds g where g.id = p_guild_id;
  if v_guild.id is null or v_guild.created_by is distinct from v_user then
    raise exception 'Only the guild''s founder can schedule meetups.';
  end if;
  if p_starts_at is null or p_starts_at <= now() then
    raise exception 'Pick a time that hasn''t happened yet.';
  end if;
  if p_starts_at > now() + interval '1 year' then
    raise exception 'Meetups can be planned up to a year ahead.';
  end if;
  if char_length(coalesce(v_place, '')) > 120 or char_length(coalesce(v_title, '')) > 80 then
    raise exception 'Keep the place under 120 characters and the title under 80.';
  end if;
  if (select count(*) from public.events e
      where e.guild_id = p_guild_id and e.starts_at > now()) >= 10 then
    raise exception 'This guild already has 10 upcoming meetups.';
  end if;

  insert into public.events (guild_id, title, place, starts_at)
  values (p_guild_id, coalesce(v_title, v_guild.name), coalesce(v_place, v_guild.place), p_starts_at)
  returning id into v_id;

  insert into public.rsvps (event_id, user_id, status) values (v_id, v_user, 'going');
  return v_id;
end;
$$;

-- ─── weekly quests ───────────────────────────────────────────────────────────
-- A community quest runs for seven days from the creator's today. No skill =
-- any skill counts.
create or replace function public.create_quest(
  p_title text,
  p_description text,
  p_goal_days int,
  p_skill_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_title text := btrim(coalesce(p_title, ''));
  v_desc text := btrim(coalesce(p_description, ''));
  v_tz text;
  v_today date;
  v_id uuid;
begin
  if v_user is null then raise exception 'not authenticated'; end if;
  if char_length(v_title) not between 3 and 60 then
    raise exception 'Give your quest a title of 3 to 60 characters.';
  end if;
  if char_length(v_desc) not between 1 and 240 then
    raise exception 'Say what counts, in up to 240 characters.';
  end if;
  if p_goal_days is null or p_goal_days not between 1 and 7 then
    raise exception 'A quest asks for 1 to 7 days of practice.';
  end if;
  if p_skill_id is not null then
    perform public.assert_community_skill(p_skill_id);
  end if;

  select coalesce(p.timezone, 'UTC') into v_tz from public.profiles p where p.id = v_user;
  v_today := (now() at time zone v_tz)::date;

  if (select count(*) from public.quests q
      where q.created_by = v_user and q.ends_on >= v_today) >= 3 then
    raise exception 'You have 3 quests running. Let one finish first.';
  end if;

  insert into public.quests (skill_id, title, description, goal_days, starts_on, ends_on, created_by)
  values (p_skill_id, v_title, v_desc, p_goal_days, v_today, v_today + 6, v_user)
  returning id into v_id;

  -- The creator is in from the start, with today's practice already counted.
  insert into public.quest_participants (quest_id, user_id, progress_days)
  select v_id, v_user, count(distinct (s.started_at at time zone v_tz)::date)
  from public.sessions s
  where s.user_id = v_user
    and (p_skill_id is null or s.skill_id = p_skill_id)
    and (s.started_at at time zone v_tz)::date = v_today;
  return v_id;
end;
$$;

-- ─── standards + attempts ────────────────────────────────────────────────────
create or replace function public.create_standard(
  p_skill_id uuid,
  p_title text,
  p_description text,
  p_ladder text[]
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_title text := btrim(coalesce(p_title, ''));
  v_desc text := btrim(coalesce(p_description, ''));
  v_ladder jsonb;
  v_id uuid;
begin
  if v_user is null then raise exception 'not authenticated'; end if;
  perform public.assert_community_skill(p_skill_id);
  if char_length(v_title) not between 3 and 60 then
    raise exception 'Give your standard a title of 3 to 60 characters.';
  end if;
  if char_length(v_desc) not between 1 and 240 then
    raise exception 'Say how to attempt it, in up to 240 characters.';
  end if;

  select coalesce(jsonb_agg(btrim(r.rung) order by r.ord), '[]'::jsonb)
  into v_ladder
  from unnest(coalesce(p_ladder, '{}'::text[])) with ordinality as r(rung, ord)
  where btrim(r.rung) <> '';
  if jsonb_array_length(v_ladder) not between 1 and 4 then
    raise exception 'Add 1 to 4 rungs, easiest first.';
  end if;
  if exists (select 1 from jsonb_array_elements_text(v_ladder) as e(rung) where char_length(e.rung) > 40) then
    raise exception 'Keep each rung to 40 characters.';
  end if;

  if exists (select 1 from public.standards st
             where st.skill_id = p_skill_id and lower(st.title) = lower(v_title)) then
    raise exception 'This skill already has a standard called that.';
  end if;
  if (select count(*) from public.standards st
      where st.created_by = v_user and st.created_at > now() - interval '1 day') >= 5 then
    raise exception 'You can set up to 5 standards a day.';
  end if;

  insert into public.standards (skill_id, title, description, result_ladder, created_by)
  values (p_skill_id, v_title, v_desc, v_ladder, v_user)
  returning id into v_id;
  return v_id;
end;
$$;

-- Attempts were client-inserted with a self-reported tier. The tier now comes
-- from the portfolio, and a session can count once per standard.
create unique index standard_attempts_once_per_session
  on public.standard_attempts (standard_id, session_id);

drop policy "users log their own attempts" on public.standard_attempts;
revoke insert on public.standard_attempts from authenticated, anon;

create or replace function public.log_standard_attempt(
  p_standard_id uuid,
  p_session_id uuid,
  p_result_index int
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_standard public.standards;
begin
  if v_user is null then raise exception 'not authenticated'; end if;
  select * into v_standard from public.standards st where st.id = p_standard_id;
  if v_standard.id is null then raise exception 'That standard no longer exists.'; end if;

  -- Attempts are public, so a private session can't be the proof.
  if not exists (
    select 1 from public.sessions s
    where s.id = p_session_id
      and s.user_id = v_user
      and s.skill_id = v_standard.skill_id
      and s.visibility <> 'private'
  ) then
    raise exception 'Attempts need one of your own non-private sessions in this skill.';
  end if;
  if p_result_index is null
     or p_result_index < 0
     or p_result_index >= jsonb_array_length(v_standard.result_ladder) then
    raise exception 'Pick the rung you reached.';
  end if;

  insert into public.standard_attempts (standard_id, user_id, session_id, result_index, tier_at_attempt)
  values (
    p_standard_id, v_user, p_session_id, p_result_index,
    coalesce((select us.tier from public.user_skills us
              where us.user_id = v_user and us.skill_id = v_standard.skill_id), 0)
  )
  on conflict (standard_id, session_id) do nothing;
end;
$$;

-- ─── grants ──────────────────────────────────────────────────────────────────
revoke execute on function public.assert_community_skill(uuid) from public, anon, authenticated;

revoke execute on function public.open_room(uuid, text) from public, anon;
revoke execute on function public.create_guild(text, uuid, text, text, text) from public, anon;
revoke execute on function public.schedule_meetup(uuid, timestamptz, text, text) from public, anon;
revoke execute on function public.create_quest(text, text, int, uuid) from public, anon;
revoke execute on function public.create_standard(uuid, text, text, text[]) from public, anon;
revoke execute on function public.log_standard_attempt(uuid, uuid, int) from public, anon;

grant execute on function public.open_room(uuid, text) to authenticated;
grant execute on function public.create_guild(text, uuid, text, text, text) to authenticated;
grant execute on function public.schedule_meetup(uuid, timestamptz, text, text) to authenticated;
grant execute on function public.create_quest(text, text, int, uuid) to authenticated;
grant execute on function public.create_standard(uuid, text, text, text[]) to authenticated;
grant execute on function public.log_standard_attempt(uuid, uuid, int) to authenticated;
