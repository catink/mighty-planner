import type { ComponentType } from 'react'
import type { Task } from './types'

export type TrialBarProps = {
  remaining: number
  reset: () => void
  info: () => void
  tasks: Task[]
  weekId: string
  view: string
  date: string
  overlay: string
  resume: (date: string, linked: boolean) => void
}

// Only build-demo.mjs replaces this module. Normal builds have no demo quota.
export type TrialMode = {
  limit: number
  Bar: ComponentType<TrialBarProps>
  Info: ComponentType<{ close: () => void }>
}
export const trial: TrialMode | null = null
