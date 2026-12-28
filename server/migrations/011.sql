-- Avatar ownership follows the account, independent of family membership.
alter table users
  add column avatar bytea,
  add column avatar_key uuid,
  add constraint avatar_pair check ((avatar is null) = (avatar_key is null));
