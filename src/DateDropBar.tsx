import { X } from 'lucide-react'
import { addDays, today } from './model'
import { dayOf } from './format'

export type DateTray = { id: string; date: string; title: string; picking?: boolean }

export function DateDropBar({
  tray,
  choose,
  close,
}: {
  tray: DateTray
  choose: (date: string) => void
  close: () => void
}) {
  const now = today()
  const names = new Map(['昨天', '今天', '明天', '后天'].map((name, i) => [addDays(now, i - 1), name]))
  return (
    <section className="dateDropBar" aria-label="快捷改期">
      {tray.picking && (
        <div className="dateDropCaption">
          <strong>移到哪一天？</strong>
          <span>{tray.title}</span>
        </div>
      )}
      <div className="dateDropDays">
        {[-1, 0, 1, 2, 3].map((offset) => {
          const date = addDays(tray.date, offset)
          const name = names.get(date) || '周' + dayOf(date)
          return (
            <button
              key={date}
              data-drop-date={date}
              disabled={offset === 0}
              aria-label={offset === 0 ? '原日期 ' + date : '移到' + name + ' ' + date}
              onClick={() => choose(date)}
            >
              <b>{name}</b>
              <span>
                {Number(date.slice(5, 7))}/{Number(date.slice(8))}
              </span>
            </button>
          )
        })}
        <button aria-label="取消改期" onClick={close}>
          <X />
        </button>
      </div>
    </section>
  )
}
