-- What the hotel search found for a booking: the matched hotel, other possible hotels, and the
-- coordinates read from the confirmation. Null until someone looks. Written by the hotel-details function.
alter table public.bookings add column listing jsonb;
