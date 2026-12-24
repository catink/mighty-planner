// Trial-only replacements for persistence, accounts and notifications.
// The planner itself is mounted by src/main.tsx, just like the installed app.
import { useState } from 'react'
import { ArrowLeft, ArrowUpRight, Copy } from 'lucide-react'
import { TrialBar, lessonId } from './Guide'
import { Dialog } from '../src/Editor'
import { demo } from '../src/examples'
import { newTask, today } from '../src/model'
import { TeamBoard } from '../src/TeamBoard'
import type { Team, TeamTask } from '../src/team'
import type { TrialMode } from '../src/trialMode'
import logo from '../src/logo.svg'
import '../src/teams.css'
export { demo, empty } from '../src/examples'
export const load = async () => {
  const sample = demo()
  sample.tasks.push(
    newTask({
      id: lessonId,
      title: '核对引用页码',
      time: '09:00',
      duration: 15,
      slot: 'morning',
      list: 'work',
    }),
  )
  return sample
}
export const hosted = false,
  personalSite = true,
  bridge = undefined
export const readInvite = () => ''
export const useNewVersion = () => false
const disabled = () => {
  throw new Error('体验版不连接设备或读写文件')
}
export const native = disabled,
  save = disabled,
  download = disabled,
  decode = disabled,
  calendar = disabled,
  reminders = disabled,
  permitted = disabled
export class PlanSync {
  constructor() {
    disabled()
  }
}
export const PairScreen = () => null,
  CloudPanel = PairScreen,
  CloudBadge = PairScreen,
  DueAlerts = PairScreen,
  AppUpdate = PairScreen,
  PushSettings = PairScreen

const repo = 'https://github.com/catink/mighty-planner'
const prompt =
  '请帮我安装「无敌计划大王」用于个人非商业用途。先阅读 ' +
  repo +
  '/blob/main/AI-SETUP.md ，先确认我的设备和需求。只在电脑上使用时，按本机安装步骤验证保存与备份。如需跨设备同步、团队或手机后台推送，再按指南部署。使用我自己的账号，先限免费方案。登录、授权、对外发布或产生费用前请先让我确认。'
export const trial: TrialMode = {
  limit: 5,
  Bar: TrialBar,
  Info({ close }) {
    const [copy, setCopy] = useState('')
    async function copyPrompt() {
      try {
        await navigator.clipboard.writeText(prompt)
        setCopy('已复制，粘贴给你的 AI 即可')
      } catch {
        setCopy('请选中下方文字复制')
      }
    }
    return (
      <Dialog close={close} label="使用完整版">
        <div className="trialInfo">
          <h2>把自己的项目放进来</h2>
          <p>
            个人计划可以保存在自己的电脑上。需要手机和电脑自动同步时，再配置服务器。部署后也能接收手机后台提醒、邀请同伴协作。
          </p>
          <p>你可以自己安装，也可以把安装说明交给能操作电脑的 AI。</p>
          <div>
            <button className="primary" onClick={copyPrompt}>
              <Copy />
              复制给 AI
            </button>
            <a href={repo + '/blob/main/AI-SETUP.md'} target="_blank" rel="noreferrer">
              查看部署指南 <ArrowUpRight />
            </a>
          </div>
          {copy && <p role="status">{copy}</p>}
          {copy.startsWith('请') && (
            <textarea readOnly rows={5} onFocus={(e) => e.target.select()} value={prompt} />
          )}
          <small>
            仅限非商业用途。体验版最多新增 5 项，修改只在本页有效，刷新后无法找回。请勿填写私人信息。
          </small>
        </div>
      </Dialog>
    )
  },
}

function exampleTeam(): Team {
  function task(title: string, assignee: string, slot: TeamTask['slot'], done = 0): TeamTask {
    return {
      ...newTask({ title, date: today(), slot, done }),
      assignee,
      createdBy: 'owner',
      updatedBy: assignee,
      doneBy: done ? assignee : '',
      updated: Date.now(),
      version: 1,
    }
  }
  return {
    id: 'papers',
    name: '论文问答助手',
    rev: 1,
    invites: [],
    members: [
      { id: 'owner', name: '小林', role: 'owner' },
      { id: 'editor', name: '阿哲', role: 'editor' },
      { id: 'guest', name: '小夏', role: 'viewer' },
    ],
    tasks: [
      task('选好测试论文', 'owner', 'morning', Date.now()),
      task('按页提取一篇 PDF 的文本', 'editor', 'morning'),
      task('检索最相关的 3 段原文', 'editor', 'afternoon'),
      task('核对答案中的原文页码', 'owner', 'evening'),
    ],
  }
}
export function Teams({ back }: { back: () => void }) {
  const [team] = useState(exampleTeam)
  return (
    <div className="teamWorkspace">
      <div className="tm-top">
        <div>
          <button className="tm-back" onClick={back}>
            <ArrowLeft />
            个人计划
          </button>
          <div className="tm-brand">
            <img src={logo} alt="" />
            无敌计划大王
          </div>
          <div className="tm-tools">团队示例 · 只读</div>
        </div>
      </div>
      <div className="tm-shell">
        <div className="tm-hero">
          <div className="tm-title">
            <strong>{team.name}</strong>
            <div className="tm-by">团队计划 / 小夏 · 只读成员</div>
          </div>
        </div>
        <TeamBoard team={team} me="guest" busy={false} run={async () => false} />
      </div>
    </div>
  )
}

export const registerUpdates = () => {}

export const fetchAnnual = disabled
