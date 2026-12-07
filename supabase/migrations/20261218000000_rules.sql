-- The ground rules about the shape of the work, kept by the database so that every writer (the app,
-- the assistant, a direct API call) obeys them. The engine (engine/src/workspace.rs) predicts the
-- same rules so the app can refuse a bad change before sending it; these are the authority.
--
-- 1. Items nest at most 3 levels, and never in a loop.
-- 2. A sub-item is in its parent's project; moving an item moves what is inside it.
-- 3. A wait never joins an item to its own parent or sub-item, and never closes a loop.
-- 4. A parent's estimate is the sum of its sub-items'.
-- 5. status and done_at say the same thing.
-- 6. Closing an item closes what is inside it; an open item inside a closed one reopens it.
--
-- A refusal raises check_violation (23514) with the rule's code as its message (tree_cycle,
-- too_deep, own_tree, dep_cycle), the same codes the engine uses. Every function runs with the
-- caller's rights (row-level security still applies) and takes its scope from the rows, never from
-- auth.uid(), so it holds for a workspace with several members. Same-event triggers fire in name
-- order, hence the a_/b_/c_/d_ prefixes.

-- 1. Depth and loops: walk up from the new parent (at most 3 steps), then add the height of what moves.
create function private.tree_guard() returns trigger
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
    select parent_id into up from public.items where id = up;
  end loop;
  if tg_op = 'UPDATE' then
    with recursive below(id, n) as (
      select id, 2 from public.items where parent_id = new.id
      union all
      select i.id, b.n + 1 from public.items i join below b on i.parent_id = b.id where b.n < 4
    )
    select coalesce(max(n), 1) into height from below;
  end if;
  if depth + height > 3 then raise exception 'too_deep' using errcode = '23514'; end if;
  return new;
end $$;
create trigger a_tree_guard before insert or update of parent_id on items
  for each row execute function private.tree_guard();

-- 2. A sub-item takes its parent's project ...
create function private.inherit_project() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.parent_id is not null then
    select project_id into new.project_id from public.items where id = new.parent_id;
  end if;
  return new;
end $$;
create trigger b_inherit_project before insert or update of parent_id, project_id on items
  for each row execute function private.inherit_project();

-- ... and what is inside an item follows it to another project.
create function private.project_down() returns trigger
language plpgsql set search_path = '' as $$
begin
  update public.items set project_id = new.project_id where parent_id = new.id and project_id is distinct from new.project_id;
  return null;
end $$;
create trigger project_down after update of project_id on items
  for each row when (old.project_id is distinct from new.project_id) execute function private.project_down();

-- 5. status and done_at agree: whichever one the change set, the other follows.
create function private.done_sync() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.done_at is not null then new.status := 'done';
    elsif new.status = 'done' then new.done_at := now();
    end if;
  elsif new.status is distinct from old.status then
    new.done_at := case when new.status = 'done' then coalesce(new.done_at, old.done_at, now()) end;
  elsif new.done_at is distinct from old.done_at then
    new.status := case when new.done_at is not null then 'done' when old.status = 'done' then 'todo' else new.status end;
  end if;
  return new;
end $$;
create trigger c_done_sync before insert or update of status, done_at on items
  for each row execute function private.done_sync();

-- 6. Closing an item closes what is inside it; an open item inside a closed one reopens it (and so
-- on up). A reopened parent leaves what is inside it alone, so the two never bounce.
create function private.done_cascade() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.done_at is not null and (tg_op = 'INSERT' or old.done_at is null) then
    update public.items set done_at = new.done_at where parent_id = new.id and done_at is null;
  end if;
  if new.done_at is null and new.parent_id is not null
    and (tg_op = 'INSERT' or old.done_at is not null or old.parent_id is distinct from new.parent_id) then
    update public.items set done_at = null where id = new.parent_id and done_at is not null;
  end if;
  return null;
end $$;
-- (on any update: done_at is often set by c_done_sync, not by the statement, so `update of` would miss it)
create trigger done_cascade after insert or update on items
  for each row execute function private.done_cascade();

-- 4. A parent's estimate is the sum of its sub-items': written to a parent, it is put back ...
create function private.est_self() returns trigger
language plpgsql set search_path = '' as $$
declare total int;
begin
  select sum(est_minutes) into total from public.items where parent_id = new.id;
  if total is not null then new.est_minutes := total; end if;
  return new;
end $$;
create trigger d_est_self before update of est_minutes on items
  for each row execute function private.est_self();

-- ... and a change below adds up the chain (touching the parent runs est_self on it, then this on it).
create function private.est_up() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op <> 'INSERT' and old.parent_id is not null and old.parent_id is distinct from new.parent_id then
    -- the parent it left: a parent with nothing left inside keeps the total it had
    update public.items set est_minutes = est_minutes where id = old.parent_id;
  end if;
  if tg_op <> 'DELETE' and new.parent_id is not null then
    update public.items set est_minutes = est_minutes where id = new.parent_id;
  end if;
  return null;
end $$;
create trigger est_up after insert or update of est_minutes, parent_id or delete on items
  for each row execute function private.est_up();

-- 3. Waits: not on your own parent or sub-item, and never in a loop.
create function private.deps_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- one change to a workspace's waits at a time, so two can't each close half of a loop
  perform pg_advisory_xact_lock(hashtextextended(new.workspace_id::text, 0));
  if exists (
    with recursive up(id) as (
      select new.item_id union all select i.parent_id from public.items i join up on i.id = up.id where i.parent_id is not null
    ) select 1 from up where id = new.depends_on
  ) or exists (
    with recursive up(id) as (
      select new.depends_on union all select i.parent_id from public.items i join up on i.id = up.id where i.parent_id is not null
    ) select 1 from up where id = new.item_id
  ) then
    raise exception 'own_tree' using errcode = '23514';
  end if;
  if exists (
    with recursive reach(id) as (
      select d.depends_on from public.item_deps d where d.item_id = new.depends_on
      union
      select d.depends_on from public.item_deps d join reach r on d.item_id = r.id
    ) select 1 from reach where id = new.item_id
  ) then
    raise exception 'dep_cycle' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger deps_guard before insert or update on item_deps
  for each row execute function private.deps_guard();

-- Parents written before these rules may not add up yet (sub-items were one level deep then).
update items p set est_minutes = p.est_minutes where exists (select 1 from items c where c.parent_id = p.id);
