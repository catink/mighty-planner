export type Span = 'inbox' | 'day' | 'week' | 'month' | 'quarter' | 'year' | 'range'
export type Slot = 'any' | 'morning' | 'afternoon' | 'evening'
export type Repeat =
  'none' | 'daily' | 'weekdays' | 'weekly' | 'biweekly' | 'monthly' | 'quarterly' | 'yearly'
export type Task = {
  id: string
  title: string
  notes: string
  list: string
  tags: string[]
  priority: 0 | 1 | 2 | 3
  starred: boolean
  span: Span
  date: string
  end: string
  slot: Slot
  time: string
  duration: number
  deadline: string
  remind: string
  repeat: Repeat
  parent: string
  order: number
  created: number
  done: number
  deleted: number
  nextId: string
  anchor: string
}
export type List = { id: string; name: string; color: string }
export type Habit = { id: string; title: string; color: string; days: string[] }
export type Focus = { task: string; title: string; minutes: number; at: number }
export type Data = {
  version: 1
  tasks: Task[]
  lists: List[]
  habits: Habit[]
  focus: Focus[]
  reviews: Record<string, string>
}
