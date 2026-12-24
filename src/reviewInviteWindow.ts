import { addDays, bounds } from './model'
import type { Data } from './types'

// A single non-date key follows the same backup and sync path as review notes.
// WKWebView runs with a nonpersistent website data store on Mac.
const key = '@review-invite'

export function reviewInviteWindow(today: string, reviews: Data['reviews']) {
  const [, end] = bounds('year', addDays(today, -7))
  const year = end.slice(0, 4)
  if (end > today || reviews[key] >= today || reviews['@year-film-' + year]?.trim()) return null
  return { year, end, lastDay: addDays(end, 7) }
}

export function muteReviewInvite(data: Data, through: string): Data {
  return { ...data, reviews: { ...data.reviews, [key]: through } }
}
