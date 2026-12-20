import type { Trip } from './types'

// Distinct soft colours per trip: tint for day backgrounds, solid for bars/dots, ink for text.
export const TRIP_PALETTE = [
  { tint: '#FDE7EA', solid: '#E0475B', ink: '#A3243A' }, // rose
  { tint: '#E3F1FB', solid: '#3B8FD0', ink: '#1F5C8F' }, // sky
  { tint: '#E5F4EC', solid: '#3FA06B', ink: '#1F6B44' }, // green
  { tint: '#FFF1DA', solid: '#E39B2D', ink: '#8A5300' }, // amber
  { tint: '#EFE8FA', solid: '#8A63C8', ink: '#5B3B93' }, // lavender
  { tint: '#E2F4F3', solid: '#2BA3A0', ink: '#16706E' }, // teal
  { tint: '#FDEBDF', solid: '#E5743A', ink: '#9A4316' }, // coral
  { tint: '#F1F0E6', solid: '#8C8A5A', ink: '#5A5833' }, // olive
]

/** Colour for a trip, by its position in date order so neighbouring trips always differ. */
export function tripColor(trip: Trip | null | undefined, trips: Trip[]) {
  if (!trip) return null
  const i = trips.findIndex((t) => t.id === trip.id)
  return TRIP_PALETTE[(i < 0 ? 0 : i) % TRIP_PALETTE.length]!
}
