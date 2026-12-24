import { hosted, personalSite } from './device'
import { AppUpdate } from './AppUpdate'
import { PushSettings } from './PushSettings'
import { useState, useRef } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  Check,
  Plus,
  Pause,
  Play,
  RotateCcw,
  Download,
  Upload,
  FolderOpen,
  CalendarPlus2,
  Timer,
  ArrowUpRight,
  FileJson,
} from 'lucide-react'
import { addDays, addMonths, bounds, inPeriod, iso, periodLabel, today } from './model'
import { bridge, native, download, decode, calendar } from './io'
import type { Data, Habit, Span } from './types'
import { range, dayOf, timeText, levels, spans, short } from './format'
import { Dialog } from './Editor'
import { YearFeature } from './YearFilm'

export type Commit = (data: Data, msg?: string) => void
export function Habits({
  data,
  commit,
  edit,
}: {
  data: Data
  commit: Commit
  edit: (h?: Habit) => void
}) {
  const [end, change] = useState(today())
  const dates = range(7).map((i) => addDays(end, i - 6))
  return (
    <section className="habits">
      <div className="line">
        <h3>每日打卡</h3>
        <span className="fill" />
        <button className="icon" onClick={() => change(addDays(end, -7))}>
          <ChevronLeft />
        </button>
        <button onClick={() => change(today())}>最近一周</button>
        <button className="icon" disabled={end >= today()} onClick={() => change(addDays(end, 7))}>
          <ChevronRight />
        </button>
      </div>
      <div className="habitRow">
        <span>习惯</span>
        {dates.map((d) => (
          <small key={d}>
            周{dayOf(d)}
            <br />
            {short(d)}
          </small>
        ))}
        <span>连续</span>
      </div>
      {data.habits.map((h) => {
        let streak = 0,
          from = h.days.includes(today()) ? today() : addDays(today(), -1)
        const set = new Set(h.days)
        while (set.has(addDays(from, -streak))) streak++
        return (
          <div className="habitRow" key={h.id}>
            <button onClick={() => edit(h)}>
              <i style={{ background: h.color }} />
              {h.title}
            </button>
            {dates.map((d) => (
              <button
                aria-label={h.title + d}
                className="habitDay"
                key={d}
                onClick={() => {
                  const days = set.has(d) ? h.days.filter((x) => x !== d) : [...h.days, d]
                  commit({ ...data, habits: data.habits.map((x) => (x === h ? { ...h, days } : x)) })
                }}
                style={{ background: set.has(d) ? h.color : '' }}
              >
                {set.has(d) && <Check />}
              </button>
            ))}
            <b>{streak} 天</b>
          </div>
        )
      })}
      <button className="blank" onClick={() => edit()}>
        <Plus />
        添加习惯
      </button>
    </section>
  )
}
export type Session = { task: string; minutes: number; left: number; until: number }
export const initTimer: Session = { task: '', minutes: 25, left: 1500, until: 0 }
export function clock(s: number) {
  return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0')
}
export function FocusPanel({
  data,
  state,
  set,
  remaining,
}: {
  data: Data
  state: Session
  set: (s: Session) => void
  remaining: number
}) {
  const paused = state.left !== state.minutes * 60,
    running = !!state.until
  return (
    <section className="focusPanel">
      <div
        className="dial"
        style={{
          background:
            'conic-gradient(var(--blue) ' +
            100 * (1 - remaining / state.minutes / 60) +
            '%, var(--soft) 0%)',
        }}
      >
        <div>
          <Timer />
          <b>{clock(remaining)}</b>
          <span>{running ? '正在专注' : paused ? '已暂停' : '准备开始'}</span>
        </div>
      </div>
      <select
        aria-label="专注计划"
        value={state.task}
        disabled={running || paused}
        onChange={(e) => set({ ...state, task: e.target.value })}
      >
        <option value="">自由专注</option>
        {data.tasks
          .filter((t) => !t.deleted && (!t.done || t.id === state.task))
          .map((t) => (
            <option value={t.id} key={t.id}>
              {t.title}
            </option>
          ))}
      </select>
      <div className="line">
        {[5, 15, 25, 45, 60].map((m) => (
          <button
            key={m}
            disabled={running || paused}
            className={state.minutes === m ? 'link' : ''}
            onClick={() => set({ ...state, minutes: m, left: m * 60 })}
          >
            {m} 分钟
          </button>
        ))}
      </div>
      <div className="line">
        <button
          className="primary"
          onClick={() =>
            set({ ...state, until: running ? 0 : Date.now() + remaining * 1000, left: remaining })
          }
        >
          {running ? (
            <>
              <Pause />
              暂停
            </>
          ) : (
            <>
              <Play />
              {paused ? '继续' : '开始专注'}
            </>
          )}
        </button>
        <button onClick={() => set({ ...state, until: 0, left: state.minutes * 60 })}>
          <RotateCcw />
          重置
        </button>
      </div>
      <p>倒计时结束自动记录时长，请保持应用运行。</p>
      <div className="history">
        {data.focus
          .slice()
          .reverse()
          .slice(0, 10)
          .map((f, i) => (
            <div key={i}>
              <span>{short(iso(new Date(f.at)))}</span>
              <b>{f.title}</b>
              <span>{f.minutes} 分钟</span>
            </div>
          ))}
      </div>
    </section>
  )
}
export function Review({
  data,
  initialPeriod,
  commit,
  demo,
  cloud,
}: {
  data: Data
  commit: Commit
  demo: boolean
  cloud: boolean
  initialPeriod?: { span: 'year'; date: string }
}) {
  const [span, scope] = useState<Span>(initialPeriod?.span ?? 'week'),
    [date, set] = useState(initialPeriod?.date ?? today())
  const [a, b] = bounds(span, date),
    key = span + '-' + a
  const inside = (n: number) => {
    const d = iso(new Date(n))
    return !!n && d >= a && d <= b
  }
  const tasks = data.tasks.filter((t) => !t.deleted),
    planned = tasks.filter((t) => inPeriod(t, span, date)),
    done = planned.filter((t) => t.done)
  const parents = new Set(tasks.map((t) => t.parent))
  const finished = tasks.filter((t) => inside(t.done) && !parents.has(t.id))
  const minutes = data.focus.filter((x) => inside(x.at)).reduce((n, f) => n + f.minutes, 0)
  const jump = (n: number) =>
    set(
      span === 'day' || span === 'week'
        ? addDays(date, n * (span === 'week' ? 7 : 1))
        : addMonths(a, n * (span === 'year' ? 12 : span === 'quarter' ? 3 : 1)),
    )
  const note = data.reviews[key]
  const latest = useRef({ data, commit })
  latest.current = { data, commit }
  return (
    <div className="review">
      <div className="line">
        <button onClick={() => jump(-1)}>
          <ChevronLeft />
        </button>
        <b>{periodLabel(span, date)}</b>
        <button onClick={() => jump(1)}>
          <ChevronRight />
        </button>
        <span className="fill" />
        <div className="segments">
          {levels.slice(0, 5).map((s) => (
            <button className={span === s ? 'sel' : ''} key={s} onClick={() => scope(s)}>
              {spans[s]}
            </button>
          ))}
        </div>
      </div>
      {span === 'year' && (
        <YearFeature
          key={a}
          data={data}
          year={Number(date.slice(0, 4))}
          cloud={cloud}
          demo={demo}
          onSave={(name, text) => {
            const { data: current, commit: save } = latest.current
            save({ ...current, reviews: { ...current.reviews, [name]: text } })
          }}
        />
      )}
      <div className="stats">
        <div>
          计划达成
          <b>
            {done.length} / {planned.length}
          </b>
        </div>
        <div>
          实际完成的任务<b>{finished.length} 项</b>
        </div>
        <div>
          专注时长<b>{timeText(minutes)}</b>
        </div>
      </div>
      <h3>各清单完成率</h3>
      {[...data.lists, { name: '未分类', id: '', color: '#9ca6bb' }].map((l) => {
        const all = planned.filter((t) => t.list === l.id),
          count = all.filter((t) => t.done).length
        return (
          <div className="line rate" key={l.id}>
            <span>{l.name}</span>
            <div className="meter">
              <div
                style={{
                  width: (all.length ? (count / all.length) * 100 : 0) + '%',
                  background: l.color,
                }}
              />
            </div>
            <small>
              {count} / {all.length}
            </small>
          </div>
        )
      })}
      <p>达成率按安排在本期的计划统计。实际完成数按勾选时间统计，只计算最底层的任务。</p>
      {note?.trim() && (
        <section>
          <h3>历史复盘</h3>
          <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{note}</p>
        </section>
      )}
      {finished.length > 0 && <h3>完成记录</h3>}
      {finished.map((t) => (
        <div className="line rate" key={t.id}>
          <Check />
          {t.title}
          <small>{short(iso(new Date(t.done)))}</small>
        </div>
      ))}
    </div>
  )
}
export function Settings({
  available,
  canRefresh,
  data,
  close,
  restore,
  sample,
  inDemo,
  notify,
}: {
  available: boolean
  canRefresh: boolean
  data: Data
  close: () => void
  restore: (d: Data) => void
  sample: () => void
  inDemo: boolean
  notify: (x: string) => void
}) {
  const file = useRef<HTMLInputElement>(null)
  async function extract(kind: 'json' | 'ics') {
    try {
      if (
        await download(
          '无敌计划大王-' + today() + '.' + kind,
          kind === 'json' ? JSON.stringify(data, null, 2) : calendar(data.tasks),
        )
      )
        notify('已导出文件')
    } catch (e) {
      notify(String(e))
    }
  }
  function read(raw: string) {
    try {
      if (!raw) return
      const d = decode(raw)
      if (
        confirm(
          '用备份中的 ' +
            d.tasks.length +
            ' 条计划替换当前数据？此操作会替换清单、习惯、复盘和专注记录，开启同步后也会影响其他设备。',
        )
      )
        restore(d)
    } catch {
      notify('无法导入，请选择有效的无敌计划大王 JSON 备份')
    }
  }
  return (
    <Dialog close={close} label="设置与备份">
      <div className="settings">
        {hosted && personalSite && !inDemo && (
          <>
            <AppUpdate available={available} safe={canRefresh} />
            <PushSettings />
          </>
        )}
        <h3>本机数据</h3>
        <p>
          {bridge
            ? '本机自动备份最近的版本，顶部的“云同步”可连接手机。首次设置提醒时，请允许系统通知。'
            : hosted
              ? '计划保存在这台设备，并同步到个人云端。首次离线前请先联网打开一次。'
              : '浏览器版保存在当前浏览器，不提供系统提醒。建议定期导出备份。'}
        </p>
        <button onClick={() => extract('json')}>
          <Download />
          导出完整备份 <small>JSON</small>
        </button>
        <button
          disabled={inDemo}
          onClick={async () => {
            try {
              if (bridge) read(await native('import'))
              else file.current?.click()
            } catch (e) {
              notify(String(e))
            }
          }}
        >
          <Upload />
          从备份恢复
        </button>
        <input
          hidden
          ref={file}
          type="file"
          accept=".json"
          onChange={async (e) => {
            const f = e.target.files?.[0]
            if (f) read(await f.text())
            e.target.value = ''
          }}
        />
        <button onClick={() => extract('ics')}>
          <CalendarPlus2 />
          导出未完成日程 <small>ICS</small>
        </button>
        {bridge && (
          <button onClick={() => native('reveal').catch((e) => notify(String(e)))}>
            <FolderOpen />
            打开数据文件夹 <ArrowUpRight />
          </button>
        )}
        <p>
          日历导出包含已排期的未完成计划。未指定时间按全天导出，指定时间但未设时长时按 30
          分钟计算。重复计划只导出已生成的日程。
        </p>
        <h3>使用帮助</h3>
        <p>
          按 ⌘ K 搜索，按 ⌘ N
          新建。点快速添加右侧的「清单」选择归属。粘贴多行可批量添加，单行输入支持“下周五下午三点 开会
          45分钟 #项目 !高”。点击时段标题单独查看。
          <span className="desktopMoveTip">电脑上拖到空白日期格可以改期。</span>
          <span className="phoneMoveTip">长按未完成的日任务标题，拖到底部日期，或松手后点选日期。</span>
        </p>
        <p>打开计划，直接改名称，按回车保存。点日期调整时间，点铃铛设置提醒。在「更多」里可选上级。</p>
        <p>
          切换到周、月、季或年，把小计划拖到上方目标，手机长按标题再拖动。也可点目标旁的「关联」勾选已有计划。关联保留日期和提醒。进度按最下级任务统计，全部完成时上级一起完成。点子计划右侧的断链图标可解除关联。
        </p>
        <button className="link" onClick={sample}>
          <FileJson />
          {inDemo ? '退出示例' : '体验示例计划'} <small>与个人数据隔离</small>
        </button>
      </div>
    </Dialog>
  )
}
