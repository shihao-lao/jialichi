alter table family_members add constraint one_family_per_user unique (uid);

update join_requests j set status='expired'
where j.status='pending' and exists (select 1 from family_members m where m.uid=j.uid);
