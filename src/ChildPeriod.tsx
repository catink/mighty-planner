import { useState } from 'react'
import { addDays, bounds, periodLabel } from './model'
import './child-period.css'

export type ChildPeriod = { span: 'day' | 'week'; date: string }
export function ChildPicker({
  date,
  value,
  choose,
}: {
  date: string
  value?: ChildPeriod
  choose: (choice: ChildPeriod) => void
}) {
  const [start] = bounds('week', date)
  return (
    <div className="childPeriod" role="group" aria-label="子任务安排">
      <div>子任务安排 · {periodLabel('week', date)}</div>
      <div className="childTypes">
        <button
          type="button"
          aria-pressed={value?.span === 'week'}
          onClick={() => choose({ span: 'week', date })}
        >
          周任务<small>不指定日期</small>
        </button>
        <button
          type="button"
          aria-pressed={value?.span === 'day'}
          onClick={() => choose({ span: 'day', date: value?.span === 'day' ? value.date : '' })}
        >
          日任务<small>指定某一天</small>
        </button>
      </div>
      {value?.span === 'day' && (
        <div className="childDays" role="group" aria-label="选择子任务日期">
          {Array.from('一二三四五六日', (label, i) => {
            const day = addDays(start, i)
            return (
              <button
                key={day}
                type="button"
                aria-label={'周' + label + ' ' + day}
                aria-pressed={value.date === day}
                onClick={() => choose({ span: 'day', date: day })}
              >
                周{label}
                <small>
                  {Number(day.slice(5, 7))}/{Number(day.slice(8))}
                </small>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
export function ChildStart({ date, create }: { date: string; create: (choice: ChildPeriod) => void }) {
  const [value, setValue] = useState<ChildPeriod>()
  return (
    <ChildPicker
      date={date}
      value={value}
      choose={(choice) => (choice.date ? create(choice) : setValue(choice))}
    />
  )
}
