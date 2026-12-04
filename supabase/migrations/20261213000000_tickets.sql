-- Tickets: every item is a ticket on the board. An item with a due date is also in the planner;
-- one without is board-only (a backlog ticket).
alter table items alter column due_at drop not null;

create type ticket_status as enum ('todo', 'doing', 'review', 'done');

alter table items
  add column status ticket_status not null default 'todo',
  add column priority smallint not null default 3 check (priority between 1 and 4),
  add column labels text[] not null default '{}' check (cardinality(labels) <= 20);

-- items already ticked off land in the Done column
update items set status = 'done' where done_at is not null;
