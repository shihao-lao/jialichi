create table users(id uuid primary key default gen_random_uuid(), open_id text unique not null, name text not null);
create table sessions(hash text primary key, uid uuid references users not null, expires timestamptz not null);
create table families(id uuid primary key default gen_random_uuid(),name text not null);
create table family_members(family_id uuid references families,uid uuid references users,role text not null check(role in ('admin','chef','member')),primary key(family_id,uid));
create table requests(uid uuid references users, request_id text, fingerprint text not null,result jsonb not null, created timestamptz default now(),primary key(uid,request_id));