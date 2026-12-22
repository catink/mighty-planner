import type { ComponentType } from 'react'

// Only build-demo.mjs replaces this module. Normal builds have no demo quota.
export type TrialMode = {
  limit: number
  Bar: ComponentType<{ remaining: number; info: () => void; reset: () => void }>
  Info: ComponentType<{ close: () => void }>
}
export const trial: TrialMode | null = null
