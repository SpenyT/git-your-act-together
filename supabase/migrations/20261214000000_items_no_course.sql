-- A ticket can belong to no course. The foreign key (course_id, user_id) is MATCH SIMPLE, so a null
-- course_id skips the check; deleting a course still deletes its tickets.
alter table items alter column course_id drop not null;
