-- A project opens at a path made of its codes (/organize/projects/math-221/labs). When a code changes, the
-- old one is kept here so a saved link still finds the project. The database keeps the list, so a rename
-- from the assistant counts too. Sealed codes (the vault is on, values start with 'e1.') are never kept:
-- those accounts open projects by id, and sealing a code clears the plain ones kept before.
alter table projects add column former_codes text[] not null default '{}';

create function private.keep_former_code() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.code like 'e1.%' then
    new.former_codes := '{}'; -- turning the vault on takes the plain old codes with it
  elsif new.code is distinct from old.code and old.code not like 'e1.%' then
    -- the newest last, at most 20, and never the code it has now (renaming back is not a former code)
    new.former_codes := (
      select coalesce(array_agg(c order by n), '{}') from (
        select c, n from unnest(array_remove(array_remove(old.former_codes, old.code), new.code) || old.code) with ordinality as f(c, n)
        order by n desc limit 20
      ) last
    );
  end if;
  return new;
end $$;

create trigger projects_former_code before update of code on projects
  for each row execute function private.keep_former_code();
