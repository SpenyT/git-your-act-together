-- Calendars connected through Google (the google-calendar function) rather than a file or a
-- link. Their url_sealed holds a sealed Google refresh token and calendar id, not an address.
alter table calendars add column provider text check (provider in ('google'));
