-- Temasya leaderboard. Run once in the Supabase SQL editor.
-- Everything lives in its own schema, and only the website's server can reach it.

create schema if not exists temasya;

create table if not exists temasya.marks (
  id         bigint generated always as identity primary key,
  event      text not null check (event in ('sprint', 'hurdles', 'longjump', 'highjump', 'javelin', 'archery')),
  build      text not null check (build in ('men', 'women')),
  name       text not null check (char_length(name) between 2 and 16),
  country    text not null check (country ~ '^[A-Z]{3}$'),
  mark       numeric(6, 2) not null check (mark > 0),
  device     uuid not null,
  sent_from  text not null,
  created_at timestamptz not null default now(),
  -- One row for each player in each event: their best
  unique (event, build, device)
);
create index if not exists marks_by_event on temasya.marks (event, build, mark);

-- Counts recent posts, so nobody can flood the board
create table if not exists temasya.posts (
  sent_from  text not null,
  created_at timestamptz not null default now()
);
create index if not exists posts_recent on temasya.posts (sent_from, created_at);

alter table temasya.marks enable row level security;
alter table temasya.posts enable row level security;

-- Saves a mark if it beats the player's best. Returns their place, or null if they post too often.
create or replace function temasya.submit_mark(
  p_event text, p_build text, p_name text, p_country text, p_mark numeric, p_device uuid, p_from text
) returns bigint language plpgsql set search_path = '' as $$
declare
  fast boolean := p_event in ('sprint', 'hurdles');
  best numeric;
begin
  delete from temasya.posts where created_at < now() - interval '1 hour';
  if (select count(*) from temasya.posts where sent_from = p_from) >= 60 then return null; end if;
  insert into temasya.posts (sent_from) values (p_from);

  insert into temasya.marks as m (event, build, name, country, mark, device, sent_from)
  values (p_event, p_build, p_name, p_country, p_mark, p_device, p_from)
  on conflict (event, build, device) do update
    set mark = excluded.mark, name = excluded.name, country = excluded.country, sent_from = excluded.sent_from, created_at = now()
    where case when fast then excluded.mark < m.mark else excluded.mark > m.mark end;

  select mark into best from temasya.marks where event = p_event and build = p_build and device = p_device;
  return 1 + (select count(*) from temasya.marks
    where event = p_event and build = p_build and case when fast then mark < best else mark > best end);
end $$;

-- The top 25, and the asking player's own row if it is lower down
create or replace function temasya.top_marks(p_event text, p_build text, p_device uuid default null)
returns table (place bigint, name text, country text, mark numeric, mine boolean)
language sql stable set search_path = '' as $$
  with ranked as (
    select rank() over (order by case when p_event in ('sprint', 'hurdles') then m.mark else -m.mark end) as place,
           m.name, m.country, m.mark, coalesce(m.device = p_device, false) as mine, m.created_at
    from temasya.marks m where m.event = p_event and m.build = p_build
  ), numbered as (select *, row_number() over (order by ranked.place, ranked.created_at) as n from ranked)
  select numbered.place, numbered.name, numbered.country, numbered.mark, numbered.mine
  from numbered where n <= 25 or numbered.mine order by n;
$$;

-- Visitors get nothing. Only the server's secret key may use this schema.
revoke all on schema temasya from public, anon, authenticated;
revoke all on all tables in schema temasya from public, anon, authenticated;
revoke all on all functions in schema temasya from public, anon, authenticated;
grant usage on schema temasya to service_role;
grant select, insert, update, delete on all tables in schema temasya to service_role;
grant execute on all functions in schema temasya to service_role;
