-- Archive: put work away without finishing or deleting it. An archived item or project leaves the plan
-- and every view, and everything inside it goes with it; restoring brings back exactly what wasn't
-- archived on its own. Only the flag is stored: what's inside is worked out by the engine
-- (engine/src/workspace.rs), so there are no cascading writes to undo. projects.archived already exists.
alter table items add column archived boolean not null default false;

-- Workspaces can be archived too (docs/adr/0001-orgs-and-workspaces.md), never the personal one. Nothing
-- in the app makes a second workspace yet, so this has no button; the browser may not write workspaces,
-- so the owner goes through set_workspace_archived.
-- ponytail: an archived workspace isn't read-only yet; that comes with switching between workspaces.
alter table workspaces add column archived boolean not null default false,
  add constraint workspaces_personal_stays check (not (personal and archived));

create function public.set_workspace_archived(ws uuid, value boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.workspace_members where workspace_id = ws and user_id = (select auth.uid()) and role = 'owner') then
    raise exception 'not the owner of this workspace' using errcode = '42501';
  end if;
  update public.workspaces set archived = value where id = ws;
end $$;
revoke all on function public.set_workspace_archived(uuid, boolean) from public, anon;
grant execute on function public.set_workspace_archived(uuid, boolean) to authenticated;
