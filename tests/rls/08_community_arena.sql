-- 08: Members create Arena content (rooms, guilds, meetups, quests, standards,
-- attempts) only through the validating functions from migration 0016.
-- User 1 = maya (calisthenics), user 2 = jonah. Skill 1 = calisthenics.
-- Seed guild 1 belongs to user 3; seed standard 3 is a calisthenics standard.

-- ── as user 1: direct writes are closed, the functions work ──────────────────
begin;
  insert into public.skills (id, slug, name, lower_name, category, is_custom, status, created_by)
  values ('20000000-0000-4000-8000-0000000000ff', 'rls08-pending', 'Rls08 pending', 'rls08 pending',
          'crafts', true, 'pending', '10000000-0000-4000-8000-000000000001');

  set local role authenticated;
  set local "request.jwt.claims" = '{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}';

  do $$
  declare
    v_me uuid := '10000000-0000-4000-8000-000000000001';
    v_skill uuid := '20000000-0000-4000-8000-000000000001';
    v_room uuid;
    v_room2 uuid;
    v_guild uuid;
    v_event uuid;
    v_quest uuid;
    v_standard uuid;
    v_session uuid;
  begin
    begin
      insert into public.coop_rooms (skill_id, title, created_by) values (v_skill, 'Sneaky room', v_me);
      raise exception 'direct room insert should be denied';
    exception when insufficient_privilege then null;
    end;
    begin
      insert into public.guilds (name, skill_id, created_by) values ('Sneaky guild', v_skill, v_me);
      raise exception 'direct guild insert should be denied';
    exception when insufficient_privilege then null;
    end;
    begin
      insert into public.quests (title, description, goal_days, starts_on, ends_on, created_by)
      values ('Sneaky', 'x', 3, current_date, current_date + 6, v_me);
      raise exception 'direct quest insert should be denied';
    exception when insufficient_privilege then null;
    end;
    begin
      insert into public.standards (skill_id, title, description) values (v_skill, 'Sneaky', 'x');
      raise exception 'direct standard insert should be denied';
    exception when insufficient_privilege then null;
    end;

    -- Rooms: one live room per host, approved skills only, hosts can only end them.
    v_room := public.open_room(v_skill, 'Morning pull-ups');
    v_room2 := public.open_room(v_skill, 'Evening pull-ups');
    assert (select ended_at from public.coop_rooms where id = v_room) is not null,
      'opening a room closes the host''s previous one';
    begin
      perform public.open_room('20000000-0000-4000-8000-0000000000ff', 'Hidden skill room');
      raise exception 'rooms for a pending skill should be rejected';
    exception when raise_exception then
      if sqlerrm not like 'Pick a skill%' then raise; end if;
    end;
    begin
      update public.coop_rooms set title = 'Renamed' where id = v_room2;
      raise exception 'hosts should not be able to rewrite a room';
    exception when insufficient_privilege then null;
    end;
    update public.coop_rooms set ended_at = now() where id = v_room2;
    assert (select ended_at from public.coop_rooms where id = v_room2) is not null, 'hosts can end their room';

    -- Guilds: the founder joins, meetups default to the guild's spot and RSVP them.
    v_guild := public.create_guild('Bellwoods Bar Crew', v_skill, 'Toronto', 'Trinity Bellwoods', null);
    assert exists (select 1 from public.guild_members where guild_id = v_guild and user_id = v_me),
      'founders join their own guild';
    v_event := public.schedule_meetup(v_guild, now() + interval '2 days');
    assert (select place from public.events where id = v_event) = 'Trinity Bellwoods',
      'meetups default to the guild''s usual spot';
    assert exists (select 1 from public.rsvps where event_id = v_event and user_id = v_me and status = 'going'),
      'the founder is going to their own meetup';
    begin
      perform public.schedule_meetup(v_guild, now() - interval '1 hour');
      raise exception 'meetups in the past should be rejected';
    exception when raise_exception then
      if sqlerrm not like 'Pick a time%' then raise; end if;
    end;

    -- Quests: seven days from today, creator already in.
    v_quest := public.create_quest('Show up 3 days', 'Any skill, any length.', 3);
    assert (select ends_on - starts_on from public.quests where id = v_quest) = 6, 'quests run for a week';
    assert exists (select 1 from public.quest_participants where quest_id = v_quest and user_id = v_me),
      'the creator joins their own quest';
    begin
      perform public.create_quest('Nine days', 'Too many.', 9);
      raise exception 'quests over 7 days should be rejected';
    exception when raise_exception then
      if sqlerrm not like 'A quest asks%' then raise; end if;
    end;

    -- Standards: blank rungs are dropped; at least one is needed.
    v_standard := public.create_standard(v_skill, 'Ten strict pull-ups', 'Dead hang, chin over the bar.',
                                         array['3 reps', '', '6 reps', '10 reps']);
    assert (select jsonb_array_length(result_ladder) from public.standards where id = v_standard) = 3,
      'blank rungs are dropped';
    begin
      perform public.create_standard(v_skill, 'No rungs', 'Nothing to reach.', array['', ' ']);
      raise exception 'a standard with no rungs should be rejected';
    exception when raise_exception then
      if sqlerrm not like 'Add 1 to 4%' then raise; end if;
    end;

    -- Attempts: tier comes from the portfolio; a session counts once.
    begin
      insert into public.standard_attempts (standard_id, user_id, session_id, tier_at_attempt)
      values (v_standard, v_me, gen_random_uuid(), 3);
      raise exception 'direct attempt insert should be denied';
    exception when insufficient_privilege then null;
    end;
    select id into v_session from public.sessions
    where user_id = v_me and skill_id = v_skill and visibility <> 'private'
    limit 1;
    assert v_session is not null, 'seed should give maya a calisthenics session';
    perform public.log_standard_attempt(v_standard, v_session, 1);
    perform public.log_standard_attempt(v_standard, v_session, 2);
    assert (select count(*) from public.standard_attempts where standard_id = v_standard) = 1,
      'a session counts once per standard';
    assert (select tier_at_attempt from public.standard_attempts where standard_id = v_standard)
         = coalesce((select tier from public.user_skills where user_id = v_me and skill_id = v_skill), 0),
      'the attempt tier comes from the portfolio';
    begin
      perform public.log_standard_attempt(v_standard, v_session, 3);
      raise exception 'a rung outside the ladder should be rejected';
    exception when raise_exception then
      if sqlerrm not like 'Pick the rung%' then raise; end if;
    end;
  end $$;
rollback;

-- ── as user 2: can't schedule for someone else's guild or borrow a session ───
begin;
  set local role authenticated;
  set local "request.jwt.claims" = '{"sub":"10000000-0000-4000-8000-000000000002","role":"authenticated"}';
  do $$
  declare
    v_their_session uuid;
  begin
    begin
      perform public.schedule_meetup('80000000-0000-4000-8000-000000000001', now() + interval '1 day');
      raise exception 'only founders should schedule meetups';
    exception when raise_exception then
      if sqlerrm not like 'Only the guild%' then raise; end if;
    end;
    select id into v_their_session from public.sessions
    where user_id = '10000000-0000-4000-8000-000000000001' and visibility = 'public'
      and skill_id = '20000000-0000-4000-8000-000000000001'
    limit 1;
    begin
      perform public.log_standard_attempt('60000000-0000-4000-8000-000000000003', v_their_session, 0);
      raise exception 'attempts with someone else''s session should be rejected';
    exception when raise_exception then
      if sqlerrm not like 'Attempts need%' then raise; end if;
    end;
  end $$;
rollback;

-- ── creators can still delete their account ──────────────────────────────────
begin;
  set local "request.jwt.claims" = '{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}';
  do $$
  begin
    perform public.open_room('20000000-0000-4000-8000-000000000001', 'Before I go');
    perform public.create_guild('Farewell Crew', '20000000-0000-4000-8000-000000000001');
    perform public.create_quest('Last quest', 'One day.', 1, '20000000-0000-4000-8000-000000000001');
    perform public.create_standard('20000000-0000-4000-8000-000000000001', 'Last bar', 'One rep.', array['1 rep']);
    delete from auth.users where id = '10000000-0000-4000-8000-000000000001';
    assert not exists (select 1 from public.profiles where id = '10000000-0000-4000-8000-000000000001'),
      'account deletion must not be blocked by Arena content';
    assert exists (select 1 from public.guilds where name = 'Farewell Crew' and created_by is null),
      'a deleted founder''s guild stays for its members';
  end $$;
rollback;
