# Lis & Kie 2027

Travel and expenses app for Lis and Kie: calendar, trips and stays (flights, Airbnb, Booking.com, house swaps), day-to-day spending with 50/50 settle up, and a budget planner that prices eating out, coffee, groceries, car and petrol for wherever you are.

- React + Vite + Tailwind, hosted on Vercel
- Supabase (Postgres, auth, realtime). Only emails in the `members` table can see data (row-level security).
- `src/lib/prices.ts` holds typical local prices per country; edits made in the app are saved in `price_cache`.
- Flight suggestions on each trip come from Google Flights through SerpApi. `src/lib/flights.ts` picks the route and ranks options; the `flight-suggestions` edge function does the searches (secret `SERPAPI_KEY`). A daily database job refreshes trips whose results are a week old, and stops when fewer than 60 searches are left for the month.

- Booking import (`/import`) reads Airbnb and Booking.com bookings from screenshots, PDFs and pasted text, all in the browser (screenshots with Tesseract). `src/lib/readConfirmation.ts` gets the text, `src/lib/parseBooking.ts` finds the details. `public/sw.js` only receives what Android's Share menu sends.

- Hotels are looked up by the `hotel-details` edge function (Google Hotels through SerpApi, up to two searches a booking). `src/components/HotelInfo.tsx` shows the match and lets you change it.

## Run locally

```
npm install
npm run dev
```
