#!/bin/sh
# Run inside a disposable PostgreSQL 16 container, never against an existing cluster.
set -eu
test "${JLC_REHEARSAL:-}" = 1
cd /tmp
export PGHOST=/var/run/postgresql PGUSER=postgres
for i in $(seq 1 30); do
  pg_isready -q && break
  sleep 1
done
createdb from_006
sql() { psql -X -qAt -v ON_ERROR_STOP=1 -d "$1"; }
apply_migration() {
  file=$1
  {
    echo 'begin;'
    cat "/migrations/$file.sql"
    echo
    echo "insert into migrations values ('$file.sql'); commit;"
  } | sql from_006
}
echo 'create table migrations(name text primary key);' | sql from_006
for n in 001 002 003 004 005 006; do apply_migration "$n"; done
sql from_006 <<'SQL'
insert into users(open_id,name) values('fixture','cook');
insert into families(name) values('home');
insert into family_members select f.id,u.id,'admin' from families f, users u;
insert into assets(family_id,image) select id,decode('ff00aa','hex') from families;
insert into dishes(family_id,name,c,description,asset) select family_id,'soup',3,'',id from assets;
insert into meals(family_id,meal_date,slot) select id,current_date,2 from families;
insert into orders(family_id,meal_id,uid,note) select m.family_id,m.id,u.id,'less salt' from meals m,users u;
insert into order_items select o.family_id,o.id,d.id,d.name from orders o,dishes d;
SQL
snapshot() {
  sql "$1" <<'SQL'
select m.role,d.name,encode(a.image,'hex'),o.note,i.name,r.round_no
from family_members m join orders o using(family_id,uid)
join order_items i on i.family_id=o.family_id and i.order_id=o.id
join dishes d on d.family_id=i.family_id and d.id=i.dish_id
join assets a on a.family_id=d.family_id and a.id=d.asset
join meals r on r.family_id=o.family_id and r.id=o.meal_id;
SQL
}
verify() {
  test "$(snapshot "$1")" = 'admin|soup|ff00aa|less salt|soup|1'
  test "$(echo 'select count(*) from migrations;' | sql "$1")" = "$2"
  test "$(echo "select count(*) from pg_constraint where conname='one_family_per_user';" | sql "$1")" = "$3"
  echo "$1: $2 migrations, membership, image bytes and order snapshot PASS"
}
verify from_006 6 0
pg_dump -Fc -f before.dump from_006
# Verify that a legacy multi-family account blocks 007 without losing data.
createdb conflicting
pg_restore --exit-on-error -d conflicting before.dump
sql conflicting <<'SQL'
insert into families(name) values('other');
insert into family_members select f.id,u.id,'member' from families f,users u where f.name='other';
SQL
if psql -X -v ON_ERROR_STOP=1 -1 -d conflicting -f /migrations/007.sql 2>conflict.log; then
  echo 'Unexpected success migrating duplicate memberships' >&2
  exit 1
fi
grep -q 'one_family_per_user' conflict.log
test "$(echo 'select count(*) from family_members;' | sql conflicting)" = 2
verify conflicting 6 0
apply_migration 007
verify from_006 7 1
apply_migration 008
verify from_006 8 1
pg_dump -Fc -f after.dump from_006
createdb restored
pg_restore --exit-on-error -d restored after.dump
verify restored 8 1
createdb rollback
pg_restore --exit-on-error -d rollback before.dump
verify rollback 6 0
