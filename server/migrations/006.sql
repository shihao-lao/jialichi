-- Existing meals become round one. Keep their ids, orders and final menus.
alter table meals add column round_no integer not null default 1 check(round_no > 0);
alter table meals drop constraint meals_family_id_meal_date_slot_key;
alter table meals add constraint meal_round_unique unique(family_id,meal_date,slot,round_no);
