import { newTask, today, addDays } from './model'
import type { Data, Task } from './types'

export function empty(): Data {
  return {
    version: 1,
    tasks: [],
    lists: [
      { id: 'work', name: '工作', color: '#5481f9' },
      { id: 'learn', name: '学习', color: '#a174e8' },
      { id: 'life', name: '生活', color: '#26b49b' },
    ],
    reviews: {},
    habits: [],
    focus: [],
  }
}

export function demo() {
  const d = empty(),
    now = today()
  const make = (title: string, opts: Partial<Task> = {}) => {
    const t = newTask({ title, date: now, list: 'work', ...opts })
    d.tasks.push(t)
    return t.id
  }
  const y = make('发布我的第一个 LLM 项目', { span: 'year', starred: true })
  const q = make('做出论文问答助手原型', { span: 'quarter', parent: y })
  const m = make('让回答标出原文页码', { span: 'month', parent: q })
  const w = make('跑通单篇论文检索', { span: 'week', parent: m })
  make('按页提取一篇 PDF 的文本', {
    slot: 'morning',
    time: '09:30',
    duration: 30,
    parent: w,
    priority: 3,
    starred: true,
    tags: ['检索'],
  })
  make('选好测试论文', { slot: 'morning', time: '10:30', duration: 20, done: Date.now() })
  make('整理模型调用笔记', {
    list: 'learn',
    slot: 'afternoon',
    time: '14:00',
    duration: 60,
    deadline: now,
    tags: ['学习'],
  })
  make('检索最相关的 3 段原文', { slot: 'afternoon', duration: 30, parent: w })
  make('记录检索失败的例子', { slot: 'evening', time: '18:30', duration: 40 })
  make('复习向量检索原理', { list: 'learn', repeat: 'daily', duration: 30 })
  make('用 5 个问题核对结果', { date: addDays(now, 1), parent: w })
  make('和同学试用问答原型', { date: addDays(now, 4) })
  make('整理多篇论文的测试集', { date: '', span: 'inbox' })
  make('让模型根据原文回答并引用页码', { date: '', span: 'inbox', parent: m })
  make('做出上传 PDF 和提问的界面', { date: '', span: 'inbox', parent: q })
  make('完成用户测试并发布项目', { date: '', span: 'inbox', parent: y })
  d.habits = [
    {
      id: 'exercise',
      title: '写项目日志',
      color: '#26b49b',
      days: [-3, -2, -1].map((n) => addDays(now, n)),
    },
  ]
  return d
}
