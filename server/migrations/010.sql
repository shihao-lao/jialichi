-- Private records follow the account, independent of family membership.
create table diary_entries (
  uid uuid not null references users,
  entry_date date not null,
  slot smallint not null check (slot between 0 and 2),
  version integer not null default 1 check (version > 0),
  foods text[],
  feeling text,
  updated_at timestamptz default clock_timestamp(),
  primary key (uid, entry_date, slot),
  constraint diary_content check (
    (foods is null and feeling is null and updated_at is null)
    or (foods is not null and cardinality(foods) between 1 and 20
        and feeling is not null and length(feeling) <= 200 and updated_at is not null)
  )
);
