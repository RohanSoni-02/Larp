-- 0019: first-run app tour. Null until the member has been shown the tour once,
-- on any device. Existing members start null, so everyone sees it one time.
alter table public.profiles add column toured_at timestamptz;
