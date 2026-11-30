-- Git-shaped planning: branches (lanes of work inside a course), subtasks, dependencies
-- (a dependency across branches is drawn as a merge), "skip for now" days, and a commit log.
-- One-level subtasks and acyclic dependencies are enforced by the client and tolerated by
-- the engine. ponytail: no DB trigger for either; add one if another writer appears.

create table branches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  course_id uuid not null,
  name text not null check (length(trim(name)) > 0 and length(name) <= 40),
  created_at timestamptz not null default now(),
  unique (course_id, name),
  unique (id, user_id),
  foreign key (course_id, user_id) references courses (id, user_id) on delete cascade
);

alter table items
  add column parent_id uuid check (parent_id <> id),
  add column branch_id uuid,
  add column unblocked boolean not null default false,
  add foreign key (parent_id, user_id) references items (id, user_id) on delete cascade,
  add foreign key (branch_id, user_id) references branches (id, user_id) on delete set null (branch_id);
create index items_parent on items (parent_id, user_id);
create index items_branch on items (branch_id, user_id);

-- item_id waits on depends_on.
create table item_deps (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  item_id uuid not null,
  depends_on uuid not null check (depends_on <> item_id),
  created_at timestamptz not null default now(),
  primary key (item_id, depends_on),
  foreign key (item_id, user_id) references items (id, user_id) on delete cascade,
  foreign key (depends_on, user_id) references items (id, user_id) on delete cascade
);
create index item_deps_on on item_deps (depends_on, user_id);
create index item_deps_user on item_deps (user_id);

-- "Skip for now": the planner never puts this item on this date.
create table skips (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  item_id uuid not null,
  date date not null,
  primary key (item_id, date),
  foreign key (item_id, user_id) references items (id, user_id) on delete cascade
);
create index skips_user on skips (user_id);

-- Every change, with a git-style chained SHA-1 (hash of parent hash + message + time).
create table commits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  hash text not null check (hash ~ '^[0-9a-f]{40}$'),
  parent_hash text check (parent_hash is null or parent_hash ~ '^[0-9a-f]{40}$'),
  message text not null check (length(message) <= 300),
  item_id uuid,
  at timestamptz not null default now(),
  foreign key (item_id, user_id) references items (id, user_id) on delete set null (item_id)
);
create index commits_user_at on commits (user_id, at desc);
create index commits_item on commits (item_id, user_id);

do $$
declare t text;
begin
  foreach t in array array['branches', 'item_deps', 'skips', 'commits'] loop
    execute format('alter table %I enable row level security', t);
    execute format(
      'create policy owner_all on %I for all to authenticated
         using (user_id = (select auth.uid()))
         with check (user_id = (select auth.uid()))', t);
    execute format('revoke all on %I from anon', t);
    execute format('grant select, insert, update, delete on %I to authenticated', t);
  end loop;
end $$;

alter publication supabase_realtime add table branches, item_deps, skips, commits;
