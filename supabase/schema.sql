-- Family Hub's server side, in Supabase. Run it in the project's SQL editor. It's safe to run
-- again: it replaces what it made. Based on Loop Workouts' sync, but records belong to a
-- household (everyone in it reads and writes the same recipes, plan and shopping list) rather
-- than to one account.

-- Households ------------------------------------------------------------------------------

create table if not exists public.households (
    id uuid primary key default gen_random_uuid(),
    name text not null check (length(name) between 1 and 60),
    -- What another person types to join, e.g. K7PM3QXR (shown as K7PM-3QXR)
    join_code text not null unique,
    created_at timestamptz not null default now()
);

-- Each account is in at most one household
create table if not exists public.household_members (
    user_id uuid primary key references auth.users (id) on delete cascade,
    household_id uuid not null references public.households (id) on delete cascade,
    joined_at timestamptz not null default now(),
    -- Adults see the household's bills; children don't. Whoever makes the household is an
    -- adult, and adults decide who else is.
    adult boolean not null default false
);

create index if not exists household_members_household on public.household_members (household_id);

-- Households made before there were adults: the first to join (who made it) becomes one
alter table public.household_members add column if not exists adult boolean not null default false;
update public.household_members m set adult = true
where m.joined_at = (
        select min(o.joined_at) from public.household_members o where o.household_id = m.household_id
    )
    and not exists (
        select from public.household_members a where a.household_id = m.household_id and a.adult
    );

-- The signed-in account's household, or null
create or replace function public.my_household_id() returns uuid
language sql stable security definer set search_path = '' as $$
    select household_id from public.household_members where user_id = auth.uid();
$$;

revoke execute on function public.my_household_id() from public, anon;
grant execute on function public.my_household_id() to authenticated;

-- Whether the signed-in account is one of its household's adults
create or replace function public.i_am_adult() returns boolean
language sql stable security definer set search_path = '' as $$
    select coalesce((select adult from public.household_members where user_id = auth.uid()), false);
$$;

revoke execute on function public.i_am_adult() from public, anon;
grant execute on function public.i_am_adult() to authenticated;

-- The kinds of record only adults see (the same list as ADULT_KINDS in the app)
create or replace function public.adult_kinds() returns text[]
language sql immutable set search_path = '' as $$
    select array['bill', 'bill-payment', 'bill-setting'];
$$;

alter table public.households enable row level security;
alter table public.household_members enable row level security;

-- Read-only from the app: changes go through the functions below
drop policy if exists "Read my household" on public.households;
create policy "Read my household" on public.households
    for select to authenticated
    using (id = (select public.my_household_id()));

drop policy if exists "Read my household's members" on public.household_members;
create policy "Read my household's members" on public.household_members
    for select to authenticated
    using (household_id = (select public.my_household_id()));

-- The household, with who's in it and which of them are adults, or null when not in one
create or replace function public.my_household() returns jsonb
language sql stable security definer set search_path = '' as $$
    select jsonb_build_object(
        'id', h.id,
        'name', h.name,
        'join_code', h.join_code,
        'members', (
            select coalesce(jsonb_agg(u.email order by m.joined_at), '[]'::jsonb)
            from public.household_members m
            join auth.users u on u.id = m.user_id
            where m.household_id = h.id
        ),
        'adults', (
            select coalesce(jsonb_agg(u.email order by m.joined_at), '[]'::jsonb)
            from public.household_members m
            join auth.users u on u.id = m.user_id
            where m.household_id = h.id and m.adult
        )
    )
    from public.households h
    where h.id = (select household_id from public.household_members where user_id = auth.uid());
$$;

revoke execute on function public.my_household() from public, anon;
grant execute on function public.my_household() to authenticated;

-- 8 characters without look-alikes (no 0/O, 1/I/L), from a secure random source
create or replace function public.new_join_code() returns text
language sql volatile set search_path = '' as $$
    select string_agg(
        substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + get_byte(bytes, i) % 31, 1), ''
    )
    from (select extensions.gen_random_bytes(8) as bytes) as r, generate_series(0, 7) as i;
$$;

revoke execute on function public.new_join_code() from public, anon, authenticated;

create or replace function public.create_household(household_name text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    me uuid := auth.uid();
    new_id uuid;
begin
    if me is null then
        raise exception 'Not signed in';
    end if;
    if exists (select from public.household_members where user_id = me) then
        raise exception 'Already in a household';
    end if;
    loop
        begin
            insert into public.households (name, join_code)
            values (left(trim(household_name), 60), public.new_join_code())
            returning id into new_id;
            exit;
        exception when unique_violation then
            -- The code was taken: try another
        end;
    end loop;
    insert into public.household_members (user_id, household_id, adult) values (me, new_id, true);
    return public.my_household();
end;
$$;

revoke execute on function public.create_household(text) from public, anon;
grant execute on function public.create_household(text) to authenticated;

-- Join with a code. Spaces, dashes and case don't matter. At most 10 people a household.
create or replace function public.join_household(code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    me uuid := auth.uid();
    target uuid;
begin
    if me is null then
        raise exception 'Not signed in';
    end if;
    select id into target from public.households
        where join_code = upper(regexp_replace(code, '[^A-Za-z0-9]', '', 'g'));
    if target is null then
        raise exception 'No household has that code';
    end if;
    if exists (select from public.household_members where user_id = me and household_id <> target) then
        raise exception 'Already in a household';
    end if;
    if (select count(*) from public.household_members where household_id = target) >= 10 then
        raise exception 'That household is full';
    end if;
    insert into public.household_members (user_id, household_id) values (me, target)
        on conflict (user_id) do nothing;
    return public.my_household();
end;
$$;

revoke execute on function public.join_household(text) from public, anon;
grant execute on function public.join_household(text) to authenticated;

-- An adult makes someone in the household an adult, or not. There's always at least one.
create or replace function public.set_member_adult(member_email text, make_adult boolean)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    household uuid := public.my_household_id();
    target uuid;
begin
    -- One change of who's an adult at a time per household (as leave_household() takes too), and
    -- before checking, so two adults can't each make the other a child
    perform pg_advisory_xact_lock(hashtextextended(household::text, 1));
    if not public.i_am_adult() then
        raise exception 'Only adults can change this';
    end if;
    select m.user_id into target
        from public.household_members m
        join auth.users u on u.id = m.user_id
        where m.household_id = household and lower(u.email) = lower(member_email);
    if target is null then
        raise exception 'They are not in this household';
    end if;
    if not make_adult and not exists (
        select from public.household_members
        where household_id = household and adult and user_id <> target
    ) then
        raise exception 'A household needs an adult';
    end if;
    update public.household_members set adult = make_adult where user_id = target;
    return public.my_household();
end;
$$;

revoke execute on function public.set_member_adult(text, boolean) from public, anon;
grant execute on function public.set_member_adult(text, boolean) to authenticated;

-- Leave. The last one out deletes the household and everything in it; the last adult out
-- makes whoever has been in it longest an adult. (An account deleted in Supabase leaves without
-- this: if it was the last adult, running this file again makes the first member one.)
create or replace function public.leave_household() returns void
language plpgsql security definer set search_path = '' as $$
declare
    me uuid := auth.uid();
    left_household uuid;
begin
    -- Not at the same time as a change of who's an adult (set_member_adult())
    perform pg_advisory_xact_lock(hashtextextended(public.my_household_id()::text, 1));
    delete from public.household_members where user_id = me
        returning household_id into left_household;
    if left_household is not null
        and not exists (select from public.household_members where household_id = left_household) then
        delete from public.households where id = left_household;
    elsif left_household is not null
        and not exists (
            select from public.household_members where household_id = left_household and adult
        ) then
        update public.household_members set adult = true
        where user_id = (
            select user_id from public.household_members
            where household_id = left_household order by joined_at limit 1
        );
    end if;
end;
$$;

revoke execute on function public.leave_household() from public, anon;
grant execute on function public.leave_household() to authenticated;

-- Records ---------------------------------------------------------------------------------

-- Everything a household syncs, of every kind, in one table. A deletion is a record with
-- deleted_at set, kept for good. seq goes up on every write, so a device can fetch everything
-- written since the last seq it saw.
create sequence if not exists public.records_seq;

create table if not exists public.records (
    household_id uuid not null references public.households (id) on delete cascade,
    -- 'recipe', 'meal' (a meal's first planned recipe, id date|meal), 'dish' (another
    -- recipe in the same meal, id date|meal|<random>), 'tick' (a ticked shopping list item,
    -- id week|item), 'extra' (an item added to the list by hand), 'aisle' (the aisle an
    -- ingredient is in, as someone set it; id the ingredient's normalised name), 'note' (a
    -- day's note, id the date), 'todo' (a todo), 'category' (a todo category) or 'person' (a
    -- family member todos can be given to), and for adults only (adult_kinds()): 'bill',
    -- 'bill-payment' (a time a bill was due, id bill|date) or 'bill-setting' (e.g. the payday)
    kind text not null,
    id text not null,
    -- When it last changed, and was deleted, in ms since the epoch
    updated_at bigint not null,
    deleted_at bigint,
    -- The record itself; null for a deletion
    data jsonb,
    seq bigint not null default nextval('public.records_seq'),
    primary key (household_id, kind, id)
);

create index if not exists records_household_seq on public.records (household_id, seq);

-- A write moves the record to the end of the queue of changes
create or replace function public.records_next_seq() returns trigger
language plpgsql set search_path = '' as $$
begin
    new.seq := nextval('public.records_seq');
    return new;
end;
$$;

drop trigger if exists records_next_seq on public.records;
create trigger records_next_seq before update on public.records
    for each row execute function public.records_next_seq();

alter table public.records enable row level security;

-- Read by everyone in the household (and so sent to them live, below), bills by its adults
-- only; written only through push_records()
drop policy if exists "Read my household's records" on public.records;
create policy "Read my household's records" on public.records
    for select to authenticated
    using (
        household_id = (select public.my_household_id())
        and (kind <> all (public.adult_kinds()) or (select public.i_am_adult()))
    );

-- Newer Supabase projects don't grant table access to signed-in users by default. Reading is
-- granted here (the policies above limit it to the household's rows): pull_records() runs as the
-- caller and Realtime checks it. Writing stays with the functions, which run as the owner.
grant select on public.households, public.household_members, public.records to authenticated;
revoke insert, update, delete, truncate
    on public.households, public.household_members, public.records from anon, authenticated;
revoke all on public.households, public.household_members, public.records from anon;

-- Now by the server's clock, in ms since the epoch, as records are dated
create or replace function public.now_ms() returns bigint
language sql volatile set search_path = '' as $$
    select (extract(epoch from clock_timestamp()) * 1000)::bigint;
$$;

-- Sync sends changes: a list of {kind, id, updated_at, deleted_at, data}, a deletion having
-- deleted_at. A kind of record not listed below is refused. Each is kept only if it's newer
-- than the copy here, a deletion winning a tie, as the app merges. Bills from anyone but an
-- adult are dropped. A date more than a minute
-- ahead of the server's clock is taken as now.
-- Gives the server's time, so the device can date its changes by it.
--
-- Limits, so one account can't fill the database (anyone can make one): at most 500 changes a
-- call (the app sends 200), an id of at most 200 characters, a record of at most 64 kB, and a
-- household of at most 50,000 records and 50 MB. Over any of them, nothing is written.
create or replace function public.push_records(changes jsonb) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
    household uuid := public.my_household_id();
    server_now bigint := public.now_ms();
    is_adult boolean := public.i_am_adult();
    record_count bigint;
    total_bytes bigint;
begin
    if household is null then
        raise exception 'Not in a household';
    end if;
    if jsonb_typeof(changes) <> 'array' or jsonb_array_length(changes) > 500 then
        raise exception 'Too many changes at once';
    end if;
    if exists (
        select from jsonb_array_elements(changes) as c
        where length(c ->> 'id') > 200 or pg_column_size(c -> 'data') > 65536
    ) then
        raise exception 'Record too large';
    end if;
    -- Refused rather than dropped, so a device keeps a newer kind of record to send again once
    -- this list has it (the same list as RECORD_KINDS in the app)
    if exists (
        select from jsonb_array_elements(changes) as c
        where c ->> 'kind' is null
            or c ->> 'kind' not in (
                'recipe', 'meal', 'tick', 'extra', 'aisle', 'note', 'dish', 'todo', 'category',
                'person', 'bill', 'bill-payment', 'bill-setting'
            )
    ) then
        raise exception 'Unknown kind of record';
    end if;
    -- One write at a time for each household, so its rows' seq goes up in the order they're
    -- written, and a device that's fetched up to a seq can't miss one below it
    perform pg_advisory_xact_lock(hashtextextended(household::text, 0));
    insert into public.records as r (household_id, kind, id, updated_at, deleted_at, data)
    select distinct on (c.kind, c.id)
        household,
        c.kind,
        c.id,
        case when c.updated_at > server_now + 60000 then server_now else c.updated_at end,
        case when c.deleted_at > server_now + 60000 then server_now else c.deleted_at end,
        case when c.deleted_at is null then c.data end
    from jsonb_to_recordset(changes) as c(
        kind text, id text, updated_at bigint, deleted_at bigint, data jsonb
    )
    where c.id <> ''
        and (is_adult or c.kind <> all (public.adult_kinds()))
        and c.updated_at > 0
        and (c.deleted_at is not null or c.data is not null)
    order by c.kind, c.id, c.updated_at desc
    on conflict (household_id, kind, id) do update
        set updated_at = excluded.updated_at,
            deleted_at = excluded.deleted_at,
            data = excluded.data
        where excluded.updated_at > r.updated_at
            or (excluded.updated_at = r.updated_at
                and excluded.deleted_at is not null and r.deleted_at is null);
    -- Raising undoes the write above
    select count(*), coalesce(sum(pg_column_size(data)), 0)
        into record_count, total_bytes
        from public.records
        where household_id = household;
    if record_count > 50000 or total_bytes > 50 * 1024 * 1024 then
        raise exception 'Household storage full';
    end if;
    return server_now;
end;
$$;

revoke execute on function public.push_records(jsonb) from public, anon;
grant execute on function public.push_records(jsonb) to authenticated;

-- Sync fetches changes: the household's records written since seq `after`, oldest first, up
-- to `page_size` of them, with the server's time and whether the caller is an adult (so a
-- device learns when that changes, and fetches again).
create or replace function public.pull_records(after bigint, page_size integer default 500)
returns jsonb
language sql stable set search_path = '' as $$
    select jsonb_build_object(
        'now', public.now_ms(),
        'adult', public.i_am_adult(),
        'records', coalesce(jsonb_agg(to_jsonb(page) order by page.seq), '[]'::jsonb)
    )
    from (
        select kind, id, updated_at, deleted_at, data, seq
        from public.records
        where household_id = (select public.my_household_id()) and seq > after
        order by seq
        limit least(greatest(page_size, 1), 1000)
    ) as page;
$$;

revoke execute on function public.pull_records(bigint, integer) from public, anon;
grant execute on function public.pull_records(bigint, integer) to authenticated;

-- Live updates: Supabase Realtime tells each signed-in device in the household when one of its
-- records changes (row-level security above decides who hears about what), and the device
-- then fetches the changes with pull_records().
do $$
begin
    alter publication supabase_realtime add table public.records;
exception when duplicate_object then
    null;
end;
$$;
