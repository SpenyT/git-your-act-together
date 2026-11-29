-- Security hardening.

-- 1. Calendar addresses are secrets (anyone with one can read the whole calendar), so they're
--    stored sealed by the fetch-ics function (AES-256-GCM, key only the function has).
--    ponytail: the old plaintext `url` column stays so existing subscriptions convert on the
--    user's next open; drop it in a later migration (~30 days), unconverted users re-subscribe.
alter table calendars add column url_sealed text check (url_sealed is null or length(url_sealed) < 4096);

-- 2. A pseudonymous audit log of security events. Lives in a schema the API doesn't expose, so
--    only the dashboard / SQL editor can read it. The actor is an HMAC of the user id under a
--    secret kept here, never the id or email. Rows older than 90 days are dropped as new ones
--    arrive. It survives account deletion, but holds nothing that names the person.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table private.audit_secret (
  only_row boolean primary key default true check (only_row),
  secret bytea not null default extensions.gen_random_bytes(32)
);
insert into private.audit_secret default values;

create table private.audit_log (
  actor text not null,
  event text not null,
  at timestamptz not null default now()
);
create index audit_log_at on private.audit_log (at);

create function private.audit(uid uuid, event text) returns void
language sql security definer set search_path = '' as $$
  delete from private.audit_log where at < now() - interval '90 days';
  insert into private.audit_log (actor, event)
  select encode(extensions.hmac(convert_to(uid::text, 'utf8'), secret, 'sha256'), 'hex'), event from private.audit_secret;
$$;

create function private.audit_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then perform private.audit(new.id, 'account_created');
  else perform private.audit(old.id, 'account_deleted');
  end if;
  return null;
end $$;

create function private.audit_calendar() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then perform private.audit(new.user_id, 'calendar_added');
  else perform private.audit(old.user_id, 'calendar_removed');
  end if;
  return null;
end $$;

create trigger audit_user after insert or delete on auth.users
  for each row execute function private.audit_user();
create trigger audit_calendar after insert or delete on public.calendars
  for each row execute function private.audit_calendar();

revoke all on all tables in schema private from public, anon, authenticated;
revoke all on all functions in schema private from public, anon, authenticated;

-- 3. Length limits on free text, so no one can park megabytes in a title. `not valid` checks
--    every new write without rejecting rows that already exist.
alter table courses add constraint courses_code_len check (length(code) <= 40) not valid;
alter table courses add constraint courses_name_len check (length(name) <= 200) not valid;
alter table items add constraint items_title_len check (length(title) <= 300) not valid;
alter table items add constraint items_notes_len check (length(notes) <= 10000) not valid;
alter table calendars add constraint calendars_name_len check (length(name) <= 200) not valid;
alter table study add constraint study_sound_len check (length(sound) <= 40) not valid;
