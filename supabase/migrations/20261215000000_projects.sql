-- Courses become projects: the same container, named for everyone who plans work, not only students.
-- A rename keeps the rows, policies (owner_all, agent_gate), grants, realtime membership and foreign
-- keys; only the names change. Encrypted text is unaffected: the browser keeps sealing project text
-- under its old label (see vault.ts).
-- Branches fold into sub-projects in a later migration; until then their column follows the rename.

alter table courses rename to projects;
alter table items rename column course_id to project_id;

alter table projects rename constraint courses_pkey to projects_pkey;
alter table projects rename constraint courses_code_check to projects_code_check;
alter table projects rename constraint courses_code_len to projects_code_len;
alter table projects rename constraint courses_color_check to projects_color_check;
alter table projects rename constraint courses_id_user_id_key to projects_id_user_id_key;
alter table projects rename constraint courses_name_len to projects_name_len;
alter table projects rename constraint courses_user_id_code_key to projects_user_id_code_key;
alter table projects rename constraint courses_user_id_fkey to projects_user_id_fkey;
alter table items rename constraint items_course_id_user_id_fkey to items_project_id_user_id_fkey;
alter index items_course rename to items_project;

alter table branches rename column course_id to project_id;
alter table branches rename constraint branches_course_id_name_key to branches_project_id_name_key;
alter table branches rename constraint branches_course_id_user_id_fkey to branches_project_id_user_id_fkey;

-- Saved Today layouts name their cards: the "courses" card is now "projects".
update layouts set
  desktop = (select jsonb_agg(case when c->>'id' = 'courses' then jsonb_set(c, '{id}', '"projects"') else c end order by n) from jsonb_array_elements(desktop) with ordinality as t(c, n))
  where jsonb_typeof(desktop) = 'array' and desktop @> '[{"id": "courses"}]';
update layouts set
  phone = (select jsonb_agg(case when c->>'id' = 'courses' then jsonb_set(c, '{id}', '"projects"') else c end order by n) from jsonb_array_elements(phone) with ordinality as t(c, n))
  where jsonb_typeof(phone) = 'array' and phone @> '[{"id": "courses"}]';

-- What the project is about, in the user's words: a short note, up to 2,000 characters. Sealed
-- (e1.…) when encryption is on: 2,000 characters are at most 8,000 bytes, plus nonce and tag, in
-- base64, so a sealed note fits in 11,000.
alter table projects
  add column note text,
  add constraint projects_note_len check (length(note) <= case when note like 'e1.%' then 11000 else 2000 end);
