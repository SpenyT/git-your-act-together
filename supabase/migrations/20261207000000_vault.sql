-- Optional extra layer: end-to-end encryption of a user's own text (see web/src/lib/vault.ts).
-- The browser encrypts course names, item titles and notes, branch names, calendar names and
-- commit messages before they get here, as 'e1.<base64>'. This table only holds the data key
-- *wrapped* by the user's passphrase and by their recovery key: the server can't open either.

-- A row means "asked". With the wrapped columns set, encryption is on; with them null, the
-- user chose to skip (or turned it off), and nothing is encrypted.
create table vault (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  asked_at timestamptz not null default now(),
  kdf text check (kdf = 'argon2id'),
  kdf_params jsonb check (length(kdf_params::text) <= 200),
  kdf_salt text check (length(kdf_salt) <= 100),
  wrapped_by_passphrase text check (length(wrapped_by_passphrase) <= 200),
  wrapped_by_recovery text check (length(wrapped_by_recovery) <= 200),
  check (
    (kdf is null and kdf_params is null and kdf_salt is null and wrapped_by_passphrase is null and wrapped_by_recovery is null)
    or (kdf is not null and kdf_params is not null and kdf_salt is not null and wrapped_by_passphrase is not null and wrapped_by_recovery is not null)
  )
);

alter table vault enable row level security;
create policy owner_all on vault for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
revoke all on vault from anon;
grant select, insert, update, delete on vault to authenticated;

-- Encrypted text is longer than the text it hides (about 4/3 of its bytes, plus 31), so the
-- length limits are looser for values that start with 'e1.'. Plain text keeps its old limit.
alter table courses drop constraint courses_code_len, drop constraint courses_name_len;
alter table items drop constraint items_title_len, drop constraint items_notes_len;
alter table calendars drop constraint calendars_name_len;
alter table branches drop constraint branches_name_check;
alter table commits drop constraint commits_message_check;

alter table courses add constraint courses_code_len check (length(code) <= case when code like 'e1.%' then 200 else 40 end) not valid;
alter table courses add constraint courses_name_len check (length(name) <= case when name like 'e1.%' then 1000 else 200 end) not valid;
alter table items add constraint items_title_len check (length(title) <= case when title like 'e1.%' then 2000 else 300 end) not valid;
alter table items add constraint items_notes_len check (length(notes) <= case when notes like 'e1.%' then 60000 else 10000 end) not valid;
alter table calendars add constraint calendars_name_len check (length(name) <= case when name like 'e1.%' then 1000 else 200 end) not valid;
alter table branches add constraint branches_name_check check (length(trim(name)) > 0 and length(name) <= case when name like 'e1.%' then 200 else 40 end);
alter table commits add constraint commits_message_check check (length(message) <= case when message like 'e1.%' then 4000 else 300 end);
