-- Study planner schema. Every row belongs to one user; RLS enforces it.
-- Composite FKs (id, user_id) stop a user attaching rows to someone else's course/item,
-- since FK checks bypass RLS.

create type item_kind as enum ('exam', 'assignment', 'reading', 'project', 'other');

create table courses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  code text not null check (length(trim(code)) > 0),
  name text not null,
  color text not null default '#6366f1' check (color ~ '^#[0-9a-fA-F]{6}$'),
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  unique (user_id, code),
  unique (id, user_id)
);

create table items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  course_id uuid not null,
  kind item_kind not null,
  title text not null check (length(trim(title)) > 0),
  due_at timestamptz not null,
  est_minutes int not null check (est_minutes > 0),
  difficulty smallint not null check (difficulty between 1 and 5),
  notes text,
  done_at timestamptz,
  created_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (course_id, user_id) references courses (id, user_id) on delete cascade
);
create index items_user_due on items (user_id, due_at);
create index items_course on items (course_id, user_id);

-- Work actually done. The plan is derived: remaining = est_minutes - sum(logs.minutes).
create table logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  item_id uuid not null,
  date date not null,
  minutes int not null check (minutes > 0),
  created_at timestamptz not null default now(),
  foreign key (item_id, user_id) references items (id, user_id) on delete cascade
);
create index logs_item on logs (item_id, user_id);
create index logs_user on logs (user_id);

-- Daily capacity per weekday (0 = Sunday, matching JS getDay()).
create table availability (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  minutes int not null check (minutes between 0 and 1440),
  primary key (user_id, weekday)
);

-- One-off capacity for a specific date ("away Saturday" = 0).
create table day_overrides (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  date date not null,
  minutes int not null check (minutes between 0 and 1440),
  primary key (user_id, date)
);

-- RLS: owner-only, all operations. (select auth.uid()) is evaluated once per query.
do $$
declare t text;
begin
  foreach t in array array['courses', 'items', 'logs', 'availability', 'day_overrides'] loop
    execute format('alter table %I enable row level security', t);
    execute format(
      'create policy owner_all on %I for all to authenticated
         using (user_id = (select auth.uid()))
         with check (user_id = (select auth.uid()))', t);
    execute format('revoke all on %I from anon', t);
    execute format('grant select, insert, update, delete on %I to authenticated', t);
  end loop;
end $$;
