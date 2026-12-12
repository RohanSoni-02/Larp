-- Collections belong to the person who bookmarked the post, not its author.
begin;
  insert into public.sessions (id, user_id, skill_id, started_at, duration_sec, client_uuid)
  values ('ff000000-0000-4000-8000-000000000091', '10000000-0000-4000-8000-000000000002',
    '20000000-0000-4000-8000-000000000001', now(), 900, gen_random_uuid());

  set local role authenticated;
  set local "request.jwt.claims" = '{"sub":"10000000-0000-4000-8000-000000000009","role":"authenticated"}';
  insert into public.saves (user_id, session_id)
    values (auth.uid(), 'ff000000-0000-4000-8000-000000000091');
  update public.saves set collection_name = 'Piano drills'
    where session_id = 'ff000000-0000-4000-8000-000000000091';
  do $$
  begin
    assert exists (select 1 from public.saves where collection_name = 'Piano drills'
      and session_id = 'ff000000-0000-4000-8000-000000000091');
    begin
      update public.saves set collection_name = ' ' where session_id = 'ff000000-0000-4000-8000-000000000091';
      raise exception 'Blank collection names must not be accepted';
    exception when check_violation then null;
    end;
  end $$;

  set local "request.jwt.claims" = '{"sub":"10000000-0000-4000-8000-000000000002","role":"authenticated"}';
  do $$
  begin
    assert not exists (select 1 from public.saves where session_id = 'ff000000-0000-4000-8000-000000000091');
  end $$;
rollback;
