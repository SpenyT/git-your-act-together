-- Waits between items and projects: an item or a project waits on any number of items and
-- projects (none: it can start; one: a line; several: a merge). Waiting on a project means waiting
-- on every unfinished item in it, its sub-projects included (an empty project never holds anything
-- back), and a project's waits hold back every item inside it. The engine works this out
-- (engine/src/workspace.rs, `graph`); the guard below refuses what it refuses, so every writer
-- keeps the same rules. item_deps (item on item) is folded in and dropped.

create table deps (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null default public.personal_workspace() references workspaces on delete cascade,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  -- what waits: one of the two
  item_id uuid,
  project_id uuid,
  -- what it waits on: one of the two
  on_item uuid,
  on_project uuid,
  created_at timestamptz not null default now(),
  constraint deps_one_waiter check (num_nonnulls(item_id, project_id) = 1),
  constraint deps_one_target check (num_nonnulls(on_item, on_project) = 1),
  constraint deps_not_self check (coalesce(item_id, project_id) <> coalesce(on_item, on_project)),
  constraint deps_once unique nulls not distinct (item_id, project_id, on_item, on_project),
  foreign key (item_id, workspace_id) references items (id, workspace_id) on delete cascade,
  foreign key (project_id, workspace_id) references projects (id, workspace_id) on delete cascade,
  foreign key (on_item, workspace_id) references items (id, workspace_id) on delete cascade,
  foreign key (on_project, workspace_id) references projects (id, workspace_id) on delete cascade
);
create index deps_project on deps (project_id);
create index deps_on_item on deps (on_item);
create index deps_on_project on deps (on_project);
create index deps_workspace on deps (workspace_id);
create index deps_user on deps (user_id);

alter table deps enable row level security;
create policy member_all on deps for all to authenticated
  using (workspace_id in (select public.my_workspaces())) with check (workspace_id in (select public.my_workspaces()));
create policy author on deps as restrictive for insert to authenticated with check (user_id = (select auth.uid()));
revoke all on deps from anon;
select private.gate('deps');
alter publication supabase_realtime add table deps;

insert into deps (workspace_id, user_id, item_id, on_item, created_at)
  select workspace_id, user_id, item_id, depends_on, created_at from item_deps;
drop table item_deps;
drop function private.deps_guard();

-- Refused: waiting on yourself (self_ref), on what you sit in or what sits in you (own_tree), and a
-- loop (dep_cycle). Loops are looked for between leaf items, as the engine does: from the leaves of
-- what is waited on, follow every wait that holds a reached leaf back (its own, or one of anything
-- it sits in), and fail on reaching a leaf inside the waiter.
-- ponytail: moving an item or project elsewhere in the tree can still close a loop through the
-- waits it inherits there; moves aren't checked, and the planner drops such a loop (`cyclic`).
-- Check moves too if that ever shows up.
create function private.deps_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  waiter uuid := coalesce(new.item_id, new.project_id);
  target uuid := coalesce(new.on_item, new.on_project);
begin
  if waiter = target then raise exception 'self_ref' using errcode = '23514'; end if;
  -- one change to a workspace's waits at a time, so two can't each close half of a loop
  perform pg_advisory_xact_lock(hashtextextended(new.workspace_id::text, 0));
  if exists (
    with recursive
      node(id, up) as (
        select id, coalesce(parent_id, project_id) from public.items where workspace_id = new.workspace_id
        union all select id, parent_id from public.projects where workspace_id = new.workspace_id
      ),
      -- (x, a): x sits in a (or is a)
      anc(id, a) as (select id, id from node union all select anc.id, n.up from anc join node n on n.id = anc.a where n.up is not null)
    select 1 from anc where (id = target and a = waiter) or (id = waiter and a = target)
  ) then
    raise exception 'own_tree' using errcode = '23514';
  end if;
  if exists (
    with recursive
      node(id, up) as (
        select id, coalesce(parent_id, project_id) from public.items where workspace_id = new.workspace_id
        union all select id, parent_id from public.projects where workspace_id = new.workspace_id
      ),
      anc(id, a) as (select id, id from node union all select anc.id, n.up from anc join node n on n.id = anc.a where n.up is not null),
      leaf(id) as (
        select i.id from public.items i
        where i.workspace_id = new.workspace_id and not exists (select 1 from public.items k where k.parent_id = i.id)
      ),
      -- (leaf, what it is in): leaves only
      inside(id, a) as (select anc.id, anc.a from anc join leaf using (id)),
      reach(id) as (
        select id from inside where a = target
        union
        select l.id from reach r
          join anc up on up.id = r.id
          join public.deps d on coalesce(d.item_id, d.project_id) = up.a
          join inside l on l.a = coalesce(d.on_item, d.on_project)
      )
    select 1 from reach r join inside i on i.id = r.id where i.a = waiter
  ) then
    raise exception 'dep_cycle' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger deps_guard before insert or update on deps
  for each row execute function private.deps_guard();
