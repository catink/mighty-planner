import type { Facts } from '../personal/lib/annualFacts.mjs'
import type { FilmScene } from './filmArt'
export type Film = {
  year: number
  facts: Facts
  reflection: string
  encouragement: string
  advice: string
  local?: boolean
}
export function validFilm(value: unknown, year: number): value is Film {
  const v = value as Film
  const f = v?.facts
  return (
    v?.year === year &&
    !!f &&
    [v.reflection, v.encouragement, v.advice].every(
      (s) => typeof s === 'string' && s.trim() && Array.from(s).length <= 52,
    ) &&
    [f.count, f.days, f.minutes, f.habits, f.habitDays, f.topCount].every(
      (n) => Number.isSafeInteger(n) && n >= 0,
    ) &&
    Array.isArray(f.highlights) &&
    [...f.highlights, f.topList, f.topHabit].every(
      (x) => typeof x === 'string' && Array.from(x).length <= 24,
    )
  )
}
export function savedFilm(text: string, year: number) {
  try {
    const v = JSON.parse(text)
    return validFilm(v, year) ? v : null
  } catch {
    return null
  }
}
export function localFilm(year: number, f: Facts): Film {
  return {
    year,
    facts: f,
    local: true,
    reflection:
      f.days > 1
        ? '那些忙到没空回头的日子，原来已经陪你走了这么远。'
        : '谢谢你，给这一年留下了一点可以回看的痕迹。',
    encouragement: '那些没有打勾的日子，也有它们的分量。你可以带着还没完成的心愿，慢慢走进下一年。',
    advice: f.topHabit
      ? '给「' + f.topHabit + '」留一个固定时段。忙的时候，做五分钟也好。'
      : f.topList
        ? '在「' + f.topList + '」里选一件想继续的事，把第一步排进新年的第一周。'
        : '给明年的自己写一件最想做的事，再挑一个上午，试着迈出第一步。',
  }
}
export function scenesFor(film: Film): FilmScene[] {
  const { year, facts: f } = film
  const names = f.highlights.map((x) => '「' + x + '」')
  const memory = names.length
    ? names.length > 1 && names[0].length + names[1].length < 47
      ? names[0] + '\n' + names[1]
      : names[0]
    : ''
  return [
    { label: '我的年度回顾', headline: year + '，一路走来', body: film.reflection },
    {
      label: '做成的事',
      headline: f.count ? '完成了 ' + f.count + ' 件事' : '留给自己的时间',
      body: memory
        ? '还记得吗？\n' + memory
        : '在这一年里，你留下了 ' + f.minutes + ' 分钟专注、' + f.habits + ' 次习惯打卡。',
    },
    {
      label: '这一年的重心',
      headline: f.topList ? '你最常做的事' : f.topHabit ? '日复一日' : '那些投入的时刻',
      body: f.topList
        ? '「' + f.topList + '」\n你在这份清单里完成了 ' + f.topCount + ' 件事。'
        : f.topHabit
          ? '你有 ' + f.habitDays + ' 天坚持了「' + f.topHabit + '」。'
          : f.minutes
            ? '你为自己留下了 ' + f.minutes + ' 分钟的专注。'
            : '有 ' + f.days + ' 天，你给自己的计划画上了完成的记号。',
    },
    {
      label: f.minutes ? '专注时光' : '时间的刻度',
      headline: f.minutes
        ? f.minutes >= 60
          ? Math.floor(f.minutes / 60) + ' 小时' + (f.minutes % 60 ? ' ' + (f.minutes % 60) + ' 分' : '')
          : f.minutes + ' 分钟'
        : f.habits
          ? f.habits + ' 次打卡'
          : f.days + ' 天有收获',
      body: f.topHabit
        ? '「' + f.topHabit + '」陪你走过了 ' + f.habitDays + ' 天。'
        : f.days
          ? '这一年，有 ' + f.days + ' 天，你在计划里留下了完成的印记。'
          : '谢谢你把这些时间留给真正想做的事。',
    },
    { label: '写给你', headline: '辛苦了，这一年的你', body: film.encouragement },
    { label: '下一步', headline: '你好，' + (year + 1), body: film.advice },
  ]
}
