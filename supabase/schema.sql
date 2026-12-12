-- Apply to a Supabase Postgres project. Currency amounts are integer paise.
-- The local simulator uses SQLite and does not require a Supabase account.
begin;

create table public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  created_at timestamptz not null default now()
);

create table public.movies (
  id text primary key,
  title text not null,
  language text not null,
  duration_minutes smallint check (duration_minutes > 0),
  metadata jsonb not null default '{}'::jsonb
);

create table public.cinemas (
  id text primary key,
  name text not null,
  address text,
  verification_status text not null check (verification_status in ('approximate', 'verified'))
);

create table public.auditoriums (
  id text primary key,
  cinema_id text not null references public.cinemas(id),
  screen_id text not null,
  screening_format text not null,
  capacity integer not null check (capacity > 0),
  verification_status text not null check (verification_status in ('approximate', 'verified')),
  configuration jsonb not null,
  unique (cinema_id, screen_id)
);

create table public.seats (
  auditorium_id text references public.auditoriums(id),
  id text,
  row_label text not null,
  seat_number integer not null check (seat_number > 0),
  category text not null,
  position jsonb not null,
  primary key (auditorium_id, id),
  unique (auditorium_id, row_label, seat_number)
);

create table public.showtimes (
  id text primary key,
  auditorium_id text not null references public.auditoriums(id),
  movie_id text not null references public.movies(id),
  starts_at timestamptz not null,
  inventory_mode text not null check (inventory_mode in ('demo', 'partner')),
  unique (id, auditorium_id),
  unique (auditorium_id, starts_at)
);

create table public.seat_holds (
  id uuid primary key default gen_random_uuid(),
  showtime_id text not null references public.showtimes(id),
  user_id uuid not null references public.users(id),
  expires_at timestamptz not null,
  unique (showtime_id, id)
);
create index seat_holds_expiration on public.seat_holds(expires_at);

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique default ('PT-' || upper(replace(gen_random_uuid()::text, '-', ''))),
  source_hold_id uuid not null unique,
  showtime_id text not null references public.showtimes(id),
  user_id uuid not null references public.users(id),
  total_paise integer not null check (total_paise >= 0),
  is_demo boolean not null,
  created_at timestamptz not null default now(),
  unique (showtime_id, id)
);
create index bookings_user on public.bookings(user_id, created_at desc);

create table public.seat_inventory (
  showtime_id text,
  auditorium_id text not null,
  seat_id text,
  price_paise integer not null check (price_paise >= 0),
  blocked boolean not null default false,
  hold_id uuid,
  booking_id uuid,
  primary key (showtime_id, seat_id),
  foreign key (showtime_id, auditorium_id) references public.showtimes(id, auditorium_id),
  foreign key (auditorium_id, seat_id) references public.seats(auditorium_id, id),
  foreign key (showtime_id, hold_id) references public.seat_holds(showtime_id, id)
    on delete set null (hold_id),
  foreign key (showtime_id, booking_id) references public.bookings(showtime_id, id),
  check (num_nonnulls(hold_id, booking_id) <= 1)
);
create index seat_inventory_hold on public.seat_inventory(hold_id);

create table public.concessions (
  id text primary key,
  name text not null,
  price_paise integer not null check (price_paise >= 0),
  active boolean not null default true
);

create table public.booking_items (
  booking_id uuid references public.bookings(id) on delete cascade,
  item_type text check (item_type in ('seat', 'food')),
  item_id text,
  quantity integer not null check (quantity > 0),
  unit_price_paise integer not null check (unit_price_paise >= 0),
  primary key (booking_id, item_type, item_id)
);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id),
  provider text not null check (provider in ('demo', 'razorpay')),
  provider_order_id text unique,
  provider_payment_id text unique,
  amount_paise integer not null check (amount_paise >= 0),
  currency text not null default 'INR',
  status text not null check (status in ('pending', 'captured', 'failed', 'simulated')),
  created_at timestamptz not null default now()
);

create table public.payment_events (
  provider text not null,
  event_id text not null,
  processed_at timestamptz not null default now(),
  primary key (provider, event_id)
);

alter table public.users enable row level security;
alter table public.movies enable row level security;
alter table public.cinemas enable row level security;
alter table public.auditoriums enable row level security;
alter table public.seats enable row level security;
alter table public.showtimes enable row level security;
alter table public.seat_holds enable row level security;
alter table public.bookings enable row level security;
alter table public.seat_inventory enable row level security;
alter table public.concessions enable row level security;
alter table public.booking_items enable row level security;
alter table public.payments enable row level security;
alter table public.payment_events enable row level security;

create policy read_own_profile on public.users for select to authenticated using (id = (select auth.uid()));
create policy read_own_bookings on public.bookings for select to authenticated using (user_id = (select auth.uid()));
create policy read_own_booking_items on public.booking_items for select to authenticated using (
  exists (select 1 from public.bookings b where b.id = booking_id and b.user_id = (select auth.uid()))
);
grant select on public.users, public.bookings, public.booking_items to authenticated;
grant select, insert, update, delete on public.users, public.movies, public.cinemas,
  public.auditoriums, public.seats, public.showtimes, public.seat_holds, public.bookings,
  public.seat_inventory, public.concessions, public.booking_items, public.payments,
  public.payment_events to service_role;

-- Provision the public profile from the authenticated identity on first use.
-- Direct inventory mutations are reserved for the backend role.
create function public.reserve_seats(p_user uuid, p_showtime text, p_seats text[], p_replace uuid default null)
returns public.seat_holds
language plpgsql
set search_path = ''
as $$
declare
  v_hold public.seat_holds;
  v_count integer;
begin
  if coalesce(cardinality(p_seats), 0) not between 1 and 8 then
    raise exception 'Choose between 1 and 8 seats';
  end if;
  perform 1 from public.showtimes
    where id = p_showtime and starts_at > now() and inventory_mode = 'demo' for update;
  if not found then
    raise exception 'Showtime is unavailable';
  end if;

  delete from public.seat_holds where showtime_id = p_showtime and expires_at <= clock_timestamp();
  if p_replace is not null then
    delete from public.seat_holds where showtime_id = p_showtime and id = p_replace and user_id = p_user;
  end if;
  select count(*) into v_count from public.seat_inventory
    where showtime_id = p_showtime and seat_id = any(p_seats)
      and hold_id is null and booking_id is null and not blocked;
  if v_count <> cardinality(p_seats) then
    raise exception 'A selected seat is unavailable';
  end if;

  insert into public.users(id) values (p_user) on conflict do nothing;
  insert into public.seat_holds(showtime_id, user_id, expires_at)
    values (p_showtime, p_user, clock_timestamp() + interval '5 minutes') returning * into v_hold;
  update public.seat_inventory set hold_id = v_hold.id
    where showtime_id = p_showtime and seat_id = any(p_seats);
  return v_hold;
end;
$$;

create function public.release_seat_hold(p_user uuid, p_showtime text, p_hold uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform 1 from public.showtimes where id = p_showtime for update;
  delete from public.seat_holds where id = p_hold and showtime_id = p_showtime and user_id = p_user;
end;
$$;

create function public.confirm_demo_booking(p_user uuid, p_showtime text, p_hold uuid, p_food jsonb default '{}'::jsonb)
returns public.bookings
language plpgsql
set search_path = ''
as $$
declare
  v_booking public.bookings;
  v_hold public.seat_holds;
  v_food record;
  v_food_price integer;
  v_food_total integer := 0;
  v_seats_total integer;
begin
  perform 1 from public.showtimes
    where id = p_showtime and inventory_mode = 'demo' for update;
  if not found then
    raise exception 'Demo showtime is unavailable';
  end if;

  select * into v_booking from public.bookings
    where source_hold_id = p_hold and user_id = p_user and showtime_id = p_showtime;
  if found then
    return v_booking;
  end if;

  select * into v_hold from public.seat_holds
    where id = p_hold and showtime_id = p_showtime and user_id = p_user
      and expires_at > clock_timestamp() for update;
  if not found then
    raise exception 'Seat hold expired';
  end if;

  select sum(price_paise) into v_seats_total from public.seat_inventory
    where hold_id = p_hold and showtime_id = p_showtime and not blocked;
  if v_seats_total is null or exists (
    select 1 from public.seat_inventory where hold_id = p_hold and blocked
  ) then
    raise exception 'A selected seat is unavailable';
  end if;

  if p_food is null or jsonb_typeof(p_food) <> 'object' then
    raise exception 'Invalid concessions order';
  end if;
  for v_food in select key, value from jsonb_each_text(p_food) order by key loop
    if v_food.value is null or v_food.value !~ '^[1-8]$' then
      raise exception 'Invalid concession quantity';
    end if;
    select price_paise into v_food_price from public.concessions
      where id = v_food.key and active for share;
    if not found then
      raise exception 'A concession is unavailable';
    end if;
    v_food_total := v_food_total + v_food_price * v_food.value::integer;
  end loop;

  insert into public.bookings(source_hold_id, showtime_id, user_id, total_paise, is_demo)
    values (p_hold, p_showtime, p_user, v_seats_total + v_food_total, true) returning * into v_booking;
  insert into public.booking_items
    select v_booking.id, 'seat', seat_id, 1, price_paise
      from public.seat_inventory where hold_id = p_hold and showtime_id = p_showtime;
  insert into public.booking_items
    select v_booking.id, 'food', c.id, f.value::integer, c.price_paise
      from jsonb_each_text(p_food) f join public.concessions c on c.id = f.key;
  update public.seat_inventory set booking_id = v_booking.id, hold_id = null
    where hold_id = p_hold and showtime_id = p_showtime;
  delete from public.seat_holds where id = p_hold;
  insert into public.payments(booking_id, provider, amount_paise, status)
    values (v_booking.id, 'demo', v_booking.total_paise, 'simulated');
  return v_booking;
end;
$$;

revoke execute on function public.reserve_seats(uuid, text, text[], uuid) from public, anon, authenticated;
revoke execute on function public.release_seat_hold(uuid, text, uuid) from public, anon, authenticated;
revoke execute on function public.confirm_demo_booking(uuid, text, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.reserve_seats(uuid, text, text[], uuid) to service_role;
grant execute on function public.release_seat_hold(uuid, text, uuid) to service_role;
grant execute on function public.confirm_demo_booking(uuid, text, uuid, jsonb) to service_role;

commit;
