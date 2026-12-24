-- Flight suggestions: where each trip is flown from and to, the latest search results per
-- departure date, and a daily job that refreshes whatever is a week old.

create table public.flight_plans (
  trip_id uuid primary key references public.trips(id) on delete cascade,
  from_codes text[] not null default '{}',
  to_codes text[] not null default '{}',
  from_custom boolean not null default false,
  to_custom boolean not null default false,
  depart_date date not null,
  adults integer not null default 2 check (adults between 1 and 9),
  -- false when it's a drive or no flight is needed, so the weekly update leaves it alone
  auto boolean not null default true,
  updated_at timestamptz not null default now()
);

create table public.flight_searches (
  trip_id uuid not null references public.trips(id) on delete cascade,
  depart_date date not null,
  from_codes text[] not null,
  to_codes text[] not null,
  adults integer not null,
  results jsonb not null,
  searched_at timestamptz not null default now(),
  primary key (trip_id, depart_date)
);

alter table public.flight_plans enable row level security;
alter table public.flight_searches enable row level security;

create policy "members read" on public.flight_plans for select to authenticated using (is_member());
create policy "members insert" on public.flight_plans for insert to authenticated with check (is_member());
create policy "members update" on public.flight_plans for update to authenticated using (is_member()) with check (is_member());
-- Results are only written by the flight-suggestions function.
create policy "members read" on public.flight_searches for select to authenticated using (is_member());

alter table public.settings add column flight_prefs jsonb not null default '{}'::jsonb;
-- Marks the planned flight that came from a suggestion, so picking another one swaps it.
alter table public.bookings add column suggested boolean not null default false;

-- Weekly update. The job proves itself to the function with a random secret kept in the vault.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'flight_cron_secret');

-- $1 rather than the name: the vault view has its own "secret" column, which would win.
create function public.check_flight_cron(secret text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from vault.decrypted_secrets v where v.name = 'flight_cron_secret' and v.decrypted_secret = $1);
$$;
revoke execute on function public.check_flight_cron(text) from public, anon, authenticated;
grant execute on function public.check_flight_cron(text) to service_role;

-- Runs daily, but each trip is only refreshed once its results are a week old.
select cron.schedule('flight-suggestions-refresh', '20 4 * * *', $$
  select net.http_post(
    url := 'https://yryqsqjyhxrhwacsczph.supabase.co/functions/v1/flight-suggestions',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'flight_cron_secret')),
    body := '{"action":"weekly"}'::jsonb,
    timeout_milliseconds := 140000);
$$);
