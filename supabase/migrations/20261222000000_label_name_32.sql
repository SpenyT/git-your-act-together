-- A label name is at most 32 characters: it is a tag on a card, not a sentence.
-- Plain names are cut here; a sealed one (e1.) cannot be, and the app trims it on its next save.
update labels set name = left(name, 32) where name not like 'e1.%' and length(name) > 32;

alter table labels drop constraint labels_name_len;
alter table labels add constraint labels_name_len check (length(name) <= case when name like 'e1.%' then 600 else 32 end);
