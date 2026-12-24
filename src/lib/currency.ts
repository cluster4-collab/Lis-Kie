export const CURRENCIES = ['GBP', 'EUR', 'USD', 'ZAR', 'JPY', 'CHF', 'AUD', 'CAD', 'NZD', 'SEK', 'NOK', 'DKK', 'CZK', 'PLN', 'HUF', 'TRY', 'MAD', 'AED', 'THB', 'INR', 'MXN', 'SGD']

/** Converts to pounds at today's rate. */
export async function toGBP(amount: number, currency: string) {
  if (currency === 'GBP') return amount
  const r = await fetch(`https://api.frankfurter.dev/v1/latest?base=${currency}&symbols=GBP`)
  if (!r.ok) throw new Error('Could not fetch the exchange rate. Enter the amount in £ instead.')
  const j = await r.json()
  return Math.round(amount * j.rates.GBP * 100) / 100
}
