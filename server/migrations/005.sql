create table wishes(
 id uuid primary key default gen_random_uuid(),
 family_id uuid not null references families,
 uid uuid not null references users,
 name text not null, note text not null,
 created timestamptz not null default now(),
 state text not null default 'pending' check(state in ('pending','published','declined')),
 dish_id uuid,
 foreign key(family_id,dish_id) references dishes(family_id,id),
 check ((state='published')=(dish_id is not null))
);
create unique index pending_wish on wishes(family_id,uid,name) where state='pending';