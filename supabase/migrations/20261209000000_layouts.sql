-- How each person arranged their Today page: an ordered list of cards with a width and height, one
-- list for desktop and one for phone (null = the default arrangement). It holds no text of the
-- user's own, so it is not encrypted. The checks keep a bad write from storing something huge.
create table layouts (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  desktop jsonb check (desktop is null or (jsonb_typeof(desktop) = 'array' and jsonb_array_length(desktop) <= 32 and length(desktop::text) <= 4000)),
  phone jsonb check (phone is null or (jsonb_typeof(phone) = 'array' and jsonb_array_length(phone) <= 32 and length(phone::text) <= 4000))
);

alter table layouts enable row level security;
create policy owner_all on layouts for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
revoke all on layouts from anon;
grant select, insert, update, delete on layouts to authenticated;

alter publication supabase_realtime add table layouts;
