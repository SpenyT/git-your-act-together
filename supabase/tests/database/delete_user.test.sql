-- Deleting an account: the auth server deletes the auth.users row as supabase_auth_admin, and every
-- trigger the cascade fires runs as that role, which may not write to public tables. A trigger that
-- does must be security definer, or the whole delete rolls back (PR #62). This deletes a user who has
-- one of everything, as that role. Needs a superuser connection (see npm run test:db).
begin;
create extension if not exists pgtap with schema extensions;
select plan(3);

insert into auth.users (id, instance_id, aud, role, email)
values ('d0d0d0d0-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'delete-me@example.com');
select set_config('request.jwt.claims', '{"sub":"d0d0d0d0-0000-4000-8000-000000000001","role":"authenticated"}', true);

insert into public.projects (id, code, name) values ('d0d0d0d0-0000-4000-8000-0000000000a1', 'DEL 101', 'Delete me');
insert into public.projects (code, name, parent_id) values ('DEL 102', 'Inside', 'd0d0d0d0-0000-4000-8000-0000000000a1');
insert into public.items (id, project_id, title, est_minutes, difficulty)
values ('d0d0d0d0-0000-4000-8000-0000000000b1', 'd0d0d0d0-0000-4000-8000-0000000000a1', 'Parent', 30, 2);
insert into public.items (parent_id, title, est_minutes, difficulty) values ('d0d0d0d0-0000-4000-8000-0000000000b1', 'Sub-item', 15, 2);
insert into public.logs (item_id, date, minutes) values ('d0d0d0d0-0000-4000-8000-0000000000b1', current_date, 10);
insert into public.vault (kdf, kdf_params, kdf_salt, wrapped_by_passphrase, wrapped_by_recovery)
values ('argon2id', '{"m":1}', 's', 'p', 'r');
insert into public.mcp_grants (client_id, sealed_key) values ('test-client', 'k');

select is((select count(*)::int from public.items where user_id = 'd0d0d0d0-0000-4000-8000-000000000001'), 2, 'the user has an item with a sub-item');

-- That role can't call pgTAP, so the delete keeps its outcome in a setting and is checked after.
set local role supabase_auth_admin;
do $$ begin
  delete from auth.users where id = 'd0d0d0d0-0000-4000-8000-000000000001';
  perform set_config('test.deleted', 'ok', true);
exception when others then
  perform set_config('test.deleted', sqlerrm, true);
end $$;
reset role;
select is(current_setting('test.deleted'), 'ok', 'the auth server can delete a user with one of everything');

select is((select count(*)::int from public.workspaces where owner_id = 'd0d0d0d0-0000-4000-8000-000000000001'), 0, 'their data went with them');

select * from finish();
rollback;
