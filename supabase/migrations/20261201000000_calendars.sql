-- Busy time from the student's own calendars (classes, shifts, events). The planner subtracts it
-- from each day's study time. Only per-day busy minutes are stored, never event titles or details.
create table calendars (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check (length(trim(name)) > 0),
  -- null for an uploaded file; the calendar's .ics address for a subscription
  url text check (url is null or url ~ '^https://'),
  enabled boolean not null default true,
  synced_at timestamptz,
  created_at timestamptz not null default now(),
  unique (id, user_id)
);

create table busy_blocks (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  calendar_id uuid not null,
  date date not null,
  minutes int not null check (minutes > 0 and minutes <= 1440),
  primary key (user_id, calendar_id, date),
  foreign key (calendar_id, user_id) references calendars (id, user_id) on delete cascade
);
create index busy_blocks_calendar on busy_blocks (calendar_id, user_id);

do $$
declare t text;
begin
  foreach t in array array['calendars', 'busy_blocks'] loop
    execute format('alter table %I enable row level security', t);
    execute format(
      'create policy owner_all on %I for all to authenticated
         using (user_id = (select auth.uid()))
         with check (user_id = (select auth.uid()))', t);
    execute format('revoke all on %I from anon', t);
    execute format('grant select, insert, update, delete on %I to authenticated', t);
  end loop;
end $$;

alter publication supabase_realtime add table calendars, busy_blocks;
