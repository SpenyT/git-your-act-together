-- Pins: study time the student placed on a specific day by hand (drag on the calendar).
-- The planner places pins first and re-plans everything else around them.
create table pins (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  item_id uuid not null,
  date date not null,
  minutes int not null check (minutes > 0 and minutes <= 1440),
  created_at timestamptz not null default now(),
  primary key (user_id, item_id, date),
  foreign key (item_id, user_id) references items (id, user_id) on delete cascade
);
create index pins_item on pins (item_id, user_id);

alter table pins enable row level security;
create policy owner_all on pins for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
revoke all on pins from anon;
grant select, insert, update, delete on pins to authenticated;
