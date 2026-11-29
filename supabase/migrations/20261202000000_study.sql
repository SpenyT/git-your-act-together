-- The study timer: one row per user, holding the chosen method and the running timer, so a
-- session started on one device shows (and keeps running) on the others.
create table study (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  -- method; focus_min = 0 is an open-ended stopwatch with no breaks
  focus_min int not null default 25 check (focus_min between 0 and 600),
  short_min int not null default 5 check (short_min between 1 and 120),
  long_min int not null default 15 check (long_min between 1 and 120),
  long_every int not null default 4 check (long_every between 1 and 12),
  count_up boolean not null default false,
  sound text not null default 'chime',
  -- running state
  item_id uuid,
  phase text not null default 'focus' check (phase in ('focus', 'short', 'long')),
  started_at timestamptz,          -- null while paused or idle
  elapsed_ms bigint not null default 0 check (elapsed_ms >= 0), -- time in this phase before started_at
  round int not null default 0 check (round >= 0), -- focus runs finished since the last long break
  run_id uuid not null default gen_random_uuid(), -- id of the log this focus run will write
  foreign key (item_id, user_id) references items (id, user_id) on delete set null (item_id)
);

alter table study enable row level security;
create policy owner_all on study for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
revoke all on study from anon;
grant select, insert, update, delete on study to authenticated;

alter publication supabase_realtime add table study;
