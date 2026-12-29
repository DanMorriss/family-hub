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
    select array['bill', 'bill-payment', 'bill-setting', 'bill-email'];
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
    -- 'recipe', 'dish' (a recipe planned for a day, id date|meal|<random>), 'meal' (one
    -- planned when days were split into breakfast, lunch and dinner, id date|meal),
    -- 'tick' (a shopping list item ticked or removed), 'extra' (an item or a whole recipe
    -- added to the list), 'aisle' (the aisle an
    -- ingredient is in, as someone set it; id the ingredient's normalised name), 'note' (a
    -- day's note, id the date), 'place' (somewhere for a day out), 'visit' (a trip to one), 'todo' (a todo), 'category' (a todo category) or 'person' (a
    -- family member todos can be given to), and for adults only (adult_kinds()): 'bill',
    -- 'bill-payment' (a time a bill was due, id bill|date), 'bill-setting' (e.g. the payday) or
    -- 'bill-email' (an email from a provider, written by receive_bill_email() below)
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
                'person', 'bill', 'bill-payment', 'bill-setting', 'bill-email',
                'place', 'visit'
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
            -- What Claude read in an email is added on the server alone (add_bill_email_reading()):
            -- a device's copy without it, sent before the reading reached it, keeps it
            data = case
                when r.kind = 'bill-email' and r.data ? 'reading'
                    and excluded.data is not null and not excluded.data ? 'reading'
                then excluded.data || jsonb_build_object('reading', r.data -> 'reading')
                else excluded.data
            end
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

-- Pictures --------------------------------------------------------------------------------

-- Recipes' and places' pictures, in a private bucket: each household's in a folder named by its
-- id, as <household>/<picture>.jpg. A record says which picture it has; the app sends, fetches
-- and deletes them (src/app/sync/picture-sync.ts). It shrinks each to well under 1 MB first.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('pictures', 'pictures', false, 1048576, array['image/jpeg'])
on conflict (id) do update
    set public = excluded.public,
        file_size_limit = excluded.file_size_limit,
        allowed_mime_types = excluded.allowed_mime_types;

-- Whether the signed-in account can add a picture with this name: in its own household's folder,
-- and at most 2,000 of them, so one household can't fill the project's storage
create or replace function public.can_add_picture(picture_name text) returns boolean
language sql stable security definer set search_path = '' as $$
    select coalesce(
        picture_name ~ ('^' || public.my_household_id()::text || '/[0-9a-f-]{36}\.jpg$')
        and (
            select count(*) < 2000 from storage.objects
            where bucket_id = 'pictures'
                and name like public.my_household_id()::text || '/%'
        ),
        false
    );
$$;

revoke execute on function public.can_add_picture(text) from public, anon;
grant execute on function public.can_add_picture(text) to authenticated;

-- Which of these pictures none of the household's records mentions. The app asks before deleting
-- any, as a device can be missing some of the records.
create or replace function public.unused_pictures(ids text[]) returns text[]
language plpgsql stable security definer set search_path = '' as $$
begin
    if cardinality(ids) > 100 then
        raise exception 'Too many pictures at once';
    end if;
    return (
        select coalesce(array_agg(p.id), '{}')
        from unnest(ids) as p(id)
        where not exists (
            select from public.records r
            where r.household_id = public.my_household_id()
                and r.deleted_at is null
                and strpos(r.data::text, p.id) > 0
        )
    );
end;
$$;

revoke execute on function public.unused_pictures(text[]) from public, anon;
grant execute on function public.unused_pictures(text[]) to authenticated;

-- Seen, added and deleted by everyone in the household, and no one else. Never changed: a new
-- picture has a new name.
drop policy if exists "See my household's pictures" on storage.objects;
create policy "See my household's pictures" on storage.objects
    for select to authenticated
    using (
        bucket_id = 'pictures'
        and (storage.foldername(name))[1] = (select public.my_household_id())::text
    );

drop policy if exists "Add my household's pictures" on storage.objects;
create policy "Add my household's pictures" on storage.objects
    for insert to authenticated
    with check (bucket_id = 'pictures' and public.can_add_picture(name));

drop policy if exists "Delete my household's pictures" on storage.objects;
create policy "Delete my household's pictures" on storage.objects
    for delete to authenticated
    using (
        bucket_id = 'pictures'
        and (storage.foldername(name))[1] = (select public.my_household_id())::text
    );

-- Bill emails ------------------------------------------------------------------------------

-- Providers' emails reach a household at an address with its email token in it, which only its
-- adults see. Postmark receives them and passes each to api/inbound-email.ts, which stores it
-- with receive_bill_email() and add_bill_email_reading() below. Only that server function can
-- call them: it signs in to Supabase with the project's secret key, as service_role.

-- The token for each household's address. No one reads this table directly: an adult gets the
-- token through my_bill_email_token(), and the functions below look it up.
create table if not exists public.household_email_tokens (
    household_id uuid primary key references public.households (id) on delete cascade,
    token text not null unique
);

alter table public.household_email_tokens enable row level security;
revoke all on public.household_email_tokens from anon, authenticated;

-- The household's email token, made the first time an adult asks; with renew, a new one, so
-- the old address stops working (when it's been passed on, or someone has left)
create or replace function public.my_bill_email_token(renew boolean default false) returns text
language plpgsql security definer set search_path = '' as $$
declare
    household uuid := public.my_household_id();
    token text;
begin
    if household is null or not public.i_am_adult() then
        raise exception 'Only adults can see this';
    end if;
    insert into public.household_email_tokens as t (household_id, token)
        values (household, encode(extensions.gen_random_bytes(12), 'hex'))
        on conflict (household_id) do update set token = excluded.token where renew;
    select t.token into token from public.household_email_tokens t where t.household_id = household;
    return token;
end;
$$;

drop function if exists public.my_bill_email_token();
revoke execute on function public.my_bill_email_token(boolean) from public, anon;
grant execute on function public.my_bill_email_token(boolean) to authenticated;

-- The household whose address has this token, or null
create or replace function public.bill_email_household(token text) returns uuid
language sql stable set search_path = '' as $$
    select household_id from public.household_email_tokens t
    where t.token = bill_email_household.token and length(bill_email_household.token) >= 20;
$$;

revoke execute on function public.bill_email_household(text) from public, anon, authenticated;

-- When a bill email was received, in ms since the epoch, or 0 if a device wrote something odd
create or replace function public.bill_email_received(data jsonb) returns bigint
language sql immutable set search_path = '' as $$
    select case
        when jsonb_typeof(data -> 'receivedAt') = 'number'
            and (data ->> 'receivedAt')::numeric between 0 and 9e15
        then (data ->> 'receivedAt')::numeric::bigint
        else 0
    end;
$$;

revoke execute on function public.bill_email_received(jsonb) from public, anon, authenticated;

-- Stores an email for the household with this token, as a 'bill-email' record dated now; one
-- already stored with the same id (Postmark trying again) is left as it is. Gives
-- {household: false} for a token no household has; otherwise whether it was stored, and how many
-- came in the day before it, so the function can stop reading them (with Claude) if something
-- floods the address.
--
-- Emails have a budget of their own, so they can't fill the household's storage or its devices'
-- (each keeps them all): at most 100 a day, 40 kB each, and 1 MB in all, the oldest going to make
-- room. Any over a year old go too, and the deletions of emails are forgotten after 90 days.
create or replace function public.receive_bill_email(token text, email_id text, email jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    household uuid := public.bill_email_household(token);
    server_now bigint := public.now_ms();
    recent integer;
    stored integer;
begin
    if household is null then
        return jsonb_build_object('household', false);
    end if;
    if length(email_id) not between 1 and 200 or jsonb_typeof(email) <> 'object'
        or octet_length(email::text) > 40000 then
        raise exception 'Email too large';
    end if;
    -- As push_records(), one write at a time for each household
    perform pg_advisory_xact_lock(hashtextextended(household::text, 0));
    select count(*) into recent from public.records
        where household_id = household and kind = 'bill-email' and deleted_at is null
            and public.bill_email_received(data) > server_now - 86400000;
    if recent >= 100 or (
        select count(*) >= 49000 or coalesce(sum(pg_column_size(data)), 0) > 49 * 1024 * 1024
        from public.records where household_id = household
    ) then
        return jsonb_build_object('household', true, 'stored', false, 'recent', recent);
    end if;
    insert into public.records (household_id, kind, id, updated_at, deleted_at, data)
    values (
        household, 'bill-email', email_id, server_now, null,
        email || jsonb_build_object('id', email_id, 'receivedAt', server_now)
    )
    on conflict (household_id, kind, id) do nothing;
    get diagnostics stored = row_count;
    -- Over a year old, or past the newest 1 MB: deleted, so devices drop them too
    update public.records r set updated_at = server_now, deleted_at = server_now, data = null
    from (
        select id, public.bill_email_received(data) as received,
            sum(octet_length(data::text)) over (
                order by public.bill_email_received(data) desc, id
            ) as running
        from public.records
        where household_id = household and kind = 'bill-email' and deleted_at is null
    ) as e
    where r.household_id = household and r.kind = 'bill-email' and r.id = e.id
        and (e.received < server_now - 365::bigint * 86400000 or e.running > 1000000);
    delete from public.records
        where household_id = household and kind = 'bill-email'
            and deleted_at < server_now - 90::bigint * 86400000;
    return jsonb_build_object('household', true, 'stored', stored = 1, 'recent', recent);
end;
$$;

revoke execute on function public.receive_bill_email(text, text, jsonb)
    from public, anon, authenticated;
grant execute on function public.receive_bill_email(text, text, jsonb) to service_role;

-- Adds what Claude read in an email stored above, once: the app reads it with
-- core/bill-email.ts readingFrom()
create or replace function public.add_bill_email_reading(token text, email_id text, reading jsonb)
returns void
language plpgsql security definer set search_path = '' as $$
declare
    household uuid := public.bill_email_household(token);
begin
    if household is null or octet_length(reading::text) > 8000 then
        return;
    end if;
    perform pg_advisory_xact_lock(hashtextextended(household::text, 0));
    update public.records r
        set data = r.data || jsonb_build_object('reading', reading),
            updated_at = greatest(public.now_ms(), r.updated_at + 1)
        where r.household_id = household and r.kind = 'bill-email' and r.id = email_id
            and r.deleted_at is null and not r.data ? 'reading';
end;
$$;

revoke execute on function public.add_bill_email_reading(text, text, jsonb)
    from public, anon, authenticated;
grant execute on function public.add_bill_email_reading(text, text, jsonb) to service_role;
