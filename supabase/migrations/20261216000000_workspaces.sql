-- The work (projects, items, their waits, logs, pins, skips and change log) belongs to a workspace,
-- and people reach a workspace through workspace_members. Everyone gets one personal workspace with
-- themselves as its only member, so nothing changes for them today; sharing later means adding a
-- member, not re-keying tables. Personal settings (hours, day overrides, calendars, study timer,
-- layouts, vault, assistant grants) stay per user. user_id stays on the work rows as their author.
-- ponytail: one role ('owner') and no invites yet; per-workspace encryption keys come with sharing.

create table workspaces (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users on delete cascade,
  name text not null default 'Personal' constraint workspaces_name_len check (length(name) <= 200),
  personal boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index workspaces_one_personal on workspaces (owner_id) where personal;

create table workspace_members (
  workspace_id uuid not null references workspaces on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  role text not null default 'owner' check (role in ('owner')),
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);
create index workspace_members_user on workspace_members (user_id);

-- Every user's workspaces, read once per statement by the policies below (`in (select ...)` makes it
-- an initplan). Definer rights, so reading the members table doesn't recurse into its own policy.
create function public.my_workspaces() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select workspace_id from public.workspace_members where user_id = (select auth.uid());
$$;
-- Where a new row goes when its writer doesn't say: their personal workspace.
create function public.personal_workspace() returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.workspaces where owner_id = (select auth.uid()) and personal;
$$;
revoke all on function public.my_workspaces() from public, anon;
revoke all on function public.personal_workspace() from public, anon;
grant execute on function public.my_workspaces() to authenticated;
grant execute on function public.personal_workspace() to authenticated;

alter table workspaces enable row level security;
alter table workspace_members enable row level security;
-- Read-only to the browser: workspaces and memberships are made by the database (below).
create policy member_read on workspaces for select to authenticated using (id in (select public.my_workspaces()));
create policy member_read on workspace_members for select to authenticated using (workspace_id in (select public.my_workspaces()));
grant select on workspaces, workspace_members to authenticated;
select private.gate('workspaces');
select private.gate('workspace_members');

-- A new account gets its personal workspace.
create function private.seed_workspace() returns trigger
language plpgsql security definer set search_path = '' as $$
declare ws uuid;
begin
  insert into public.workspaces (owner_id) values (new.id) returning id into ws;
  insert into public.workspace_members (workspace_id, user_id) values (ws, new.id);
  return new;
end $$;
create trigger seed_workspace after insert on auth.users for each row execute function private.seed_workspace();

-- Existing accounts get theirs now.
insert into workspaces (owner_id) select id from auth.users;
insert into workspace_members (workspace_id, user_id) select id, owner_id from workspaces;

-- Every work row joins its author's personal workspace.
do $$
declare t text;
begin
  foreach t in array array['projects', 'items', 'item_deps', 'logs', 'pins', 'skips', 'commits'] loop
    execute format('alter table %I add column workspace_id uuid references workspaces on delete cascade', t);
    execute format('update %I x set workspace_id = w.id from workspaces w where w.owner_id = x.user_id and w.personal', t);
    execute format('alter table %I alter column workspace_id set not null, alter column workspace_id set default public.personal_workspace()', t);
    execute format('create index %I on %I (workspace_id)', t || '_workspace', t);
  end loop;
end $$;

-- Links join rows of the same workspace (they joined rows of the same user).
alter table projects add constraint projects_id_workspace_id_key unique (id, workspace_id);
alter table items add constraint items_id_workspace_id_key unique (id, workspace_id);
alter table projects drop constraint projects_user_id_code_key,
  add constraint projects_workspace_id_code_key unique (workspace_id, code);

alter table items drop constraint items_project_id_user_id_fkey,
  add constraint items_project_id_workspace_id_fkey foreign key (project_id, workspace_id) references projects (id, workspace_id) on delete cascade;
alter table items drop constraint items_parent_id_user_id_fkey,
  add constraint items_parent_id_workspace_id_fkey foreign key (parent_id, workspace_id) references items (id, workspace_id) on delete cascade;
alter table item_deps drop constraint item_deps_item_id_user_id_fkey,
  add constraint item_deps_item_id_workspace_id_fkey foreign key (item_id, workspace_id) references items (id, workspace_id) on delete cascade;
alter table item_deps drop constraint item_deps_depends_on_user_id_fkey,
  add constraint item_deps_depends_on_workspace_id_fkey foreign key (depends_on, workspace_id) references items (id, workspace_id) on delete cascade;
alter table logs drop constraint logs_item_id_user_id_fkey,
  add constraint logs_item_id_workspace_id_fkey foreign key (item_id, workspace_id) references items (id, workspace_id) on delete cascade;
alter table pins drop constraint pins_item_id_user_id_fkey,
  add constraint pins_item_id_workspace_id_fkey foreign key (item_id, workspace_id) references items (id, workspace_id) on delete cascade;
alter table skips drop constraint skips_item_id_user_id_fkey,
  add constraint skips_item_id_workspace_id_fkey foreign key (item_id, workspace_id) references items (id, workspace_id) on delete cascade;
alter table commits drop constraint commits_item_id_user_id_fkey,
  add constraint commits_item_id_workspace_id_fkey foreign key (item_id, workspace_id) references items (id, workspace_id) on delete set null (item_id);
-- Left as they were: branches fold into sub-projects later, and the study timer is one person's.

-- Shared work: every member reads and writes it; a new row is written as yourself.
do $$
declare t text;
begin
  foreach t in array array['projects', 'items', 'item_deps'] loop
    execute format('drop policy owner_all on %I', t);
    execute format('create policy member_all on %I for all to authenticated
      using (workspace_id in (select public.my_workspaces())) with check (workspace_id in (select public.my_workspaces()))', t);
    execute format('create policy author on %I as restrictive for insert to authenticated with check (user_id = (select auth.uid()))', t);
  end loop;
end $$;

-- One person's own rows in a workspace: logs and the change log are read by every member (they add
-- up to everyone's progress), but changed only by their author; pins and skips are the author's alone.
do $$
declare t text;
begin
  foreach t in array array['logs', 'commits', 'pins', 'skips'] loop
    execute format('drop policy owner_all on %I', t);
    execute format('create policy owner_all on %I for all to authenticated
      using (user_id = (select auth.uid()) and workspace_id in (select public.my_workspaces()))
      with check (user_id = (select auth.uid()) and workspace_id in (select public.my_workspaces()))', t);
  end loop;
  foreach t in array array['logs', 'commits'] loop
    execute format('create policy member_read on %I for select to authenticated using (workspace_id in (select public.my_workspaces()))', t);
  end loop;
end $$;
