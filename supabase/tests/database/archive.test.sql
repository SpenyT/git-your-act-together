-- Archive: an item keeps its flag, and a workspace is archived through set_workspace_archived, by
-- its owner only, never the personal one. Needs a superuser connection (see npm run test:db).
begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

insert into auth.users (id, instance_id, aud, role, email) values
  ('a1a1a1a1-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'owner@example.com'),
  ('a1a1a1a1-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'stranger@example.com');
-- A second, shared workspace for the owner (nothing in the app makes one yet).
insert into public.workspaces (id, owner_id, name, personal) values ('a1a1a1a1-0000-4000-8000-0000000000f1', 'a1a1a1a1-0000-4000-8000-000000000001', 'Team', false);
insert into public.workspace_members (workspace_id, user_id) values ('a1a1a1a1-0000-4000-8000-0000000000f1', 'a1a1a1a1-0000-4000-8000-000000000001');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1a1a1a1-0000-4000-8000-000000000001","role":"authenticated"}', true);

insert into public.items (title, est_minutes, difficulty, archived) values ('Put away', 30, 2, true);
select is((select archived from public.items where title = 'Put away'), true, 'an item can be archived');

select throws_ok(
  $$ select public.set_workspace_archived((select id from public.workspaces where personal), true) $$,
  '23514', null, 'the personal workspace can''t be archived');

select public.set_workspace_archived('a1a1a1a1-0000-4000-8000-0000000000f1', true);
select is((select archived from public.workspaces where id = 'a1a1a1a1-0000-4000-8000-0000000000f1'), true, 'its owner archives a shared workspace');

select set_config('request.jwt.claims', '{"sub":"a1a1a1a1-0000-4000-8000-000000000002","role":"authenticated"}', true);
select throws_ok(
  $$ select public.set_workspace_archived('a1a1a1a1-0000-4000-8000-0000000000f1', false) $$,
  '42501', null, 'a stranger can''t restore it');

reset role;
select is((select archived from public.workspaces where id = 'a1a1a1a1-0000-4000-8000-0000000000f1'), true, 'and it stays archived');

select * from finish();
rollback;
