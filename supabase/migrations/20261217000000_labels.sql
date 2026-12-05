-- Labels replace an item's kind and its free-text labels: one idea, on items and on projects.
-- Every workspace has five built-in labels (exam, assignment, reading, deliverable, other), which
-- can be recoloured and given a note but not renamed or deleted, and as many of its own as it likes
-- (named, coloured, with a note; the name and note are sealed when encryption is on). A label on an
-- item or project can cascade: it then applies to everything inside too. Only exam has behaviour
-- (exam study ends the day before), and the engine works it out (engine/src/workspace.rs).

create table labels (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null default public.personal_workspace() references workspaces on delete cascade,
  key text check (key in ('exam', 'assignment', 'reading', 'deliverable', 'other')),
  -- a built-in label's name comes from the app, in the reader's language
  name text constraint labels_name_len check (length(name) <= case when name like 'e1.%' then 600 else 100 end),
  color text not null default '#8a8f98' check (color ~ '^#[0-9a-fA-F]{6}$'),
  note text constraint labels_note_len check (length(note) <= case when note like 'e1.%' then 11000 else 2000 end),
  created_at timestamptz not null default now(),
  constraint labels_builtin_or_named check ((key is null) <> (name is null)),
  unique (workspace_id, key),
  unique (id, workspace_id)
);

-- `cascade`: the label also applies to the item's sub-items (or the project's items and sub-projects).
-- ponytail: at most 20 labels on one thing is the app's limit, not the database's.
create table item_labels (
  item_id uuid not null,
  label_id uuid not null,
  workspace_id uuid not null default public.personal_workspace() references workspaces on delete cascade,
  cascade boolean not null default true,
  primary key (item_id, label_id),
  foreign key (item_id, workspace_id) references items (id, workspace_id) on delete cascade,
  foreign key (label_id, workspace_id) references labels (id, workspace_id) on delete cascade
);
create table project_labels (
  project_id uuid not null,
  label_id uuid not null,
  workspace_id uuid not null default public.personal_workspace() references workspaces on delete cascade,
  cascade boolean not null default true,
  primary key (project_id, label_id),
  foreign key (project_id, workspace_id) references projects (id, workspace_id) on delete cascade,
  foreign key (label_id, workspace_id) references labels (id, workspace_id) on delete cascade
);
create index item_labels_label on item_labels (label_id);
create index project_labels_label on project_labels (label_id);
create index labels_workspace on labels (workspace_id);
create index item_labels_workspace on item_labels (workspace_id);
create index project_labels_workspace on project_labels (workspace_id);

alter table labels enable row level security;
alter table item_labels enable row level security;
alter table project_labels enable row level security;
-- Members read every label and add their own; built-in labels are made here, never by the browser,
-- and only a label of one's own can be deleted. An update can't touch the key (see the grants).
create policy member_read on labels for select to authenticated using (workspace_id in (select public.my_workspaces()));
create policy member_add on labels for insert to authenticated with check (workspace_id in (select public.my_workspaces()) and key is null);
create policy member_edit on labels for update to authenticated
  using (workspace_id in (select public.my_workspaces())) with check (workspace_id in (select public.my_workspaces()));
create policy member_delete on labels for delete to authenticated using (workspace_id in (select public.my_workspaces()) and key is null);
revoke update on labels from authenticated;
grant update (name, color, note) on labels to authenticated;
create policy member_all on item_labels for all to authenticated
  using (workspace_id in (select public.my_workspaces())) with check (workspace_id in (select public.my_workspaces()));
create policy member_all on project_labels for all to authenticated
  using (workspace_id in (select public.my_workspaces())) with check (workspace_id in (select public.my_workspaces()));
select private.gate('labels');
select private.gate('item_labels');
select private.gate('project_labels');
alter publication supabase_realtime add table labels, item_labels, project_labels;

-- The built-in labels of a workspace.
create function private.seed_labels(ws uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.labels (workspace_id, key, color)
  values (ws, 'exam', '#ff8a65'), (ws, 'assignment', '#6e8bff'), (ws, 'reading', '#3cc8c8'), (ws, 'deliverable', '#b18cff'), (ws, 'other', '#8a8f98')
  on conflict (workspace_id, key) do nothing;
$$;
revoke all on function private.seed_labels(uuid) from public, anon, authenticated;

create or replace function private.seed_workspace() returns trigger
language plpgsql security definer set search_path = '' as $$
declare ws uuid;
begin
  insert into public.workspaces (owner_id) values (new.id) returning id into ws;
  insert into public.workspace_members (workspace_id, user_id) values (ws, new.id);
  perform private.seed_labels(ws);
  return new;
end $$;
select private.seed_labels(id) from workspaces;

-- An item's kind becomes its built-in label, cascading, so exam study still runs down to sub-items
-- (a sub-item that only repeats its parent's kind gets nothing of its own). "project" is now
-- "deliverable".
insert into item_labels (item_id, label_id, workspace_id, cascade)
select i.id, l.id, i.workspace_id, true
from items i
join labels l on l.workspace_id = i.workspace_id and l.key = case i.kind::text when 'project' then 'deliverable' else i.kind::text end
left join items p on p.id = i.parent_id
where p.id is null or p.kind <> i.kind;

-- Free-text labels become the workspace's own labels (one per distinct name, ignoring case),
-- on that item only. They arrive as plain text; the app seals them when encryption is on.
insert into labels (workspace_id, name)
select distinct on (workspace_id, lower(t)) workspace_id, left(t, 100)
from (select workspace_id, btrim(unnest(labels)) as t from items) x
where t <> '';
insert into item_labels (item_id, label_id, workspace_id, cascade)
select distinct i.id, l.id, i.workspace_id, false
from items i
cross join lateral unnest(i.labels) as t(name)
join labels l on l.workspace_id = i.workspace_id and l.key is null and lower(l.name) = lower(left(btrim(t.name), 100))
on conflict do nothing;

alter table items drop column kind, drop column labels;
drop type item_kind;
