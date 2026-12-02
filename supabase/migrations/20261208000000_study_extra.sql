-- Time added to the current phase of the study timer (+5, +10, +30 minutes). It resets when the phase ends.
alter table study
  add column extra_ms bigint not null default 0 check (extra_ms >= 0 and extra_ms <= 14400000);
