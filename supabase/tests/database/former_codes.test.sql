-- former_codes: a renamed project keeps its old codes (newest last, no repeats, at most 20) so old links
-- still find it, and sealing the code (the vault turned on) clears them. Needs a superuser connection.
begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

insert into auth.users (id, instance_id, aud, role, email) values
  ('b2b2b2b2-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'renamer@example.com');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b2b2b2b2-0000-4000-8000-000000000001","role":"authenticated"}', true);

insert into public.projects (id, code, name) values ('b2b2b2b2-0000-4000-8000-0000000000a1', 'MATH 221', 'Linear Algebra');
update public.projects set code = 'MATH 222' where id = 'b2b2b2b2-0000-4000-8000-0000000000a1';
update public.projects set name = 'Linear Algebra II' where id = 'b2b2b2b2-0000-4000-8000-0000000000a1';
select is((select former_codes from public.projects where id = 'b2b2b2b2-0000-4000-8000-0000000000a1'), '{MATH 221}', 'a rename keeps the old code, a name change keeps nothing');

update public.projects set code = 'MATH 223' where id = 'b2b2b2b2-0000-4000-8000-0000000000a1';
update public.projects set code = 'MATH 221' where id = 'b2b2b2b2-0000-4000-8000-0000000000a1';
select is((select former_codes from public.projects where id = 'b2b2b2b2-0000-4000-8000-0000000000a1'), '{MATH 222,MATH 223}', 'renaming back drops it from the old ones');

update public.projects set code = 'MATH 222' where id = 'b2b2b2b2-0000-4000-8000-0000000000a1';
select is((select former_codes from public.projects where id = 'b2b2b2b2-0000-4000-8000-0000000000a1'), '{MATH 223,MATH 221}', 'each old code once, newest last');

do $$ begin for i in 1..25 loop update public.projects set code = 'C' || i where id = 'b2b2b2b2-0000-4000-8000-0000000000a1'; end loop; end $$;
select is((select cardinality(former_codes) from public.projects where id = 'b2b2b2b2-0000-4000-8000-0000000000a1'), 20, 'at most 20 are kept');

update public.projects set code = 'e1.sealed' where id = 'b2b2b2b2-0000-4000-8000-0000000000a1';
select is((select former_codes from public.projects where id = 'b2b2b2b2-0000-4000-8000-0000000000a1'), '{}', 'sealing the code clears the plain old ones');

select * from finish();
rollback;
