-- Member uploads go live on insert. Nothing in the stack moves media out of
-- 'pending' yet, so until a moderation job exists a pending row means a photo
-- that only its owner can ever see.
create or replace function public.force_media_defaults()
returns trigger
language plpgsql
as $$
begin
  if auth.role() = 'authenticated' then
    new.status := 'approved';
    new.moderation := null;
    new.public_path := null;
  end if;
  return new;
end;
$$;

update public.media set status = 'approved' where status = 'pending';

-- Re-firing your own window resets its clock, which dodges the late mark.
-- The local seed grants this back for the dev menu.
revoke execute on function public.dev_trigger_larp_check(text) from public, anon, authenticated;
