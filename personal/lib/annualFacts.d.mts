import type { Data } from '../../src/types'
export type Facts = {
  count: number
  days: number
  minutes: number
  habits: number
  topList: string
  topCount: number
  topHabit: string
  habitDays: number
  highlights: string[]
}
export function annualFacts(data: Data, year: number): Facts | null
