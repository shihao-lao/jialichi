-- A bounded, unique slot makes the limit hold for concurrent SQL writers too.
-- Backfill in place. An oversized legacy family fails the check and rolls back.
alter table family_members add column member_slot smallint;
with numbered as (
  select uid, row_number() over (partition by family_id order by uid) as slot
  from family_members
)
update family_members m set member_slot = n.slot
from numbered n where n.uid = m.uid;

alter table family_members
  alter column member_slot set not null,
  add constraint family_member_limit check (member_slot between 1 and 10),
  add constraint family_slot_unique unique (family_id, member_slot);

create function assign_family_slot() returns trigger language plpgsql as $$
begin
  perform 1 from families where id = new.family_id for no key update;
  select min(slot) into new.member_slot
  from generate_series(1, 10) as slots(slot)
  where not exists (
    select 1 from family_members m
    where m.family_id = new.family_id and m.member_slot = slots.slot
  );
  if new.member_slot is null then
    raise check_violation using constraint = 'family_member_limit',
      message = 'Family already has 10 members';
  end if;
  return new;
end;
$$;

create trigger family_member_insert before insert on family_members
  for each row execute function assign_family_slot();
create trigger family_member_move before update of family_id on family_members
  for each row when (old.family_id is distinct from new.family_id)
  execute function assign_family_slot();
