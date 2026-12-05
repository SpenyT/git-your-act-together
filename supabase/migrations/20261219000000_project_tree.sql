-- Projects nest: a project may sit inside another, at most 3 levels deep and never in a loop (the
-- same rule as items, kept by the same guard). Branches go: a lane inside a project can't say that
-- one piece of work needs two others in separate sub-projects, and waits between items and projects
-- (a later migration) can. Grouping is the project tree. The databases are wiped at this cutover,
-- so no branch is folded into a sub-project.

alter table projects
  add column parent_id uuid,
  add constraint projects_not_own_parent check (parent_id <> id),
  add constraint projects_parent_id_workspace_id_fkey foreign key (parent_id, workspace_id) references projects (id, workspace_id) on delete cascade;
create index projects_parent on projects (parent_id);

-- A code names a project among its siblings: "labs" can sit in two different projects.
alter table projects drop constraint projects_workspace_id_code_key,
  add constraint projects_workspace_id_parent_id_code_key unique nulls not distinct (workspace_id, parent_id, code);

-- The tree guard (20261218000000_rules.sql) now serves both trees: the table it runs on is the tree.
create or replace function private.tree_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  up uuid := new.parent_id;
  depth int := 0;
  height int := 1;
begin
  if new.parent_id is null then return new; end if;
  while up is not null loop
    if up = new.id then raise exception 'tree_cycle' using errcode = '23514'; end if;
    depth := depth + 1;
    exit when depth > 3;
    execute format('select parent_id from public.%I where id = $1', tg_table_name) into up using up;
  end loop;
  if tg_op = 'UPDATE' then
    execute format($q$
      with recursive below(id, n) as (
        select id, 2 from public.%1$I where parent_id = $1
        union all
        select t.id, b.n + 1 from public.%1$I t join below b on t.parent_id = b.id where b.n < 4
      )
      select coalesce(max(n), 1) from below$q$, tg_table_name) into height using new.id;
  end if;
  if depth + height > 3 then raise exception 'too_deep' using errcode = '23514'; end if;
  return new;
end $$;
create trigger a_tree_guard before insert or update of parent_id on projects
  for each row execute function private.tree_guard();

alter table items drop column branch_id;
drop table branches;
