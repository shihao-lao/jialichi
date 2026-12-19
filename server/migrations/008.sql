-- A deployment has one WeChat identity namespace. Preserve legacy open_id values.
create table wechat_binding(singleton boolean primary key default true check(singleton), app_hash text not null);
create index sessions_expiry on sessions(expires);
create index sessions_user on sessions(uid);
