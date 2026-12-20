# Lis & Kie 2027

Travel and expenses app for Lis and Kie: calendar, trips and stays (flights, Airbnb, Booking.com, house swaps), day-to-day spending with 50/50 settle up, and a budget planner that prices eating out, coffee, groceries, car and petrol for wherever you are.

- React + Vite + Tailwind, hosted on Vercel
- Supabase (Postgres, auth, realtime). Only emails in the `members` table can see data (row-level security).
- `src/lib/prices.ts` holds typical local prices per country; edits made in the app are saved in `price_cache`.

## Run locally

```
npm install
npm run dev
```
