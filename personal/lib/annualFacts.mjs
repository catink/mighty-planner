// This is also bundled into the single-device client. Never include full records.
const trim = (text) => Array.from(text.trim().replace(/\s+/gu, ' ')).slice(0, 24).join('')
function day(time) {
  const value = new Date(time + 28800000)
  return time > 0 && Number.isFinite(+value) ? value.toISOString().slice(0, 10) : ''
}
export function annualFacts(data, year) {
  const prefix = year + '-'
  const live = data.tasks.filter((t) => !t.deleted)
  const parents = new Set(live.map((t) => t.parent))
  const done = live
    .filter((t) => !parents.has(t.id) && day(t.done).startsWith(prefix))
    .sort((a, b) => a.done - b.done)
  const minutes = data.focus
    .filter((f) => day(f.at).startsWith(prefix))
    .reduce((sum, f) => sum + f.minutes, 0)
  const habits = data.habits
    .map((h) => ({ name: h.title, days: new Set(h.days.filter((d) => d.startsWith(prefix))).size }))
    .sort((a, b) => b.days - a.days)
  const checks = habits.reduce((sum, h) => sum + h.days, 0)
  if (!done.length && !minutes && !checks) return null
  const lists = new Map(data.lists.map((l) => [l.id, l.name]))
  const counts = new Map()
  for (const t of done) if (lists.has(t.list)) counts.set(t.list, 1 + (counts.get(t.list) || 0))
  const top = Array.from(counts).sort((a, b) => b[1] - a[1])[0]
  const picks = done.filter((t) => t.starred)
  const titles = [...picks.slice(0, 2), done[0], done[Math.floor(done.length / 2)], done.at(-1)]
  return {
    count: done.length,
    days: new Set(done.map((t) => day(t.done))).size,
    minutes,
    habits: checks,
    topList: top ? trim(lists.get(top[0])) : '',
    topCount: top?.[1] || 0,
    topHabit: habits[0]?.days ? trim(habits[0].name) : '',
    habitDays: habits[0]?.days || 0,
    highlights: [
      ...new Set(
        titles
          .filter(Boolean)
          .map((t) => trim(t.title))
          .filter(Boolean),
      ),
    ].slice(0, 4),
  }
}
