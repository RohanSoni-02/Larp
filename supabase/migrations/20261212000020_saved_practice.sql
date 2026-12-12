-- A bookmark can belong to one optional collection. The existing saves policy
-- keeps collection names private and removes the assignment on unsave.
alter table public.saves
  add column collection_name text
  check (collection_name = btrim(collection_name) and char_length(collection_name) between 1 and 40);

create index saves_library_order on public.saves
  (user_id, created_at desc, session_id, larp_check_id);
