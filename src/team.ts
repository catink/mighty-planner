import { bridge, native } from './io'
import { hosted, siteURL } from './device'
import type { Span, Slot } from './types'
export type Role = 'owner' | 'admin' | 'editor' | 'viewer'
export const labels: Record<Role, string> = {
  owner: '创建者',
  admin: '管理员',
  editor: '协作者',
  viewer: '只读成员',
}
export type TeamTask = {
  id: string
  title: string
  notes: string
  span: Span
  date: string
  end: string
  slot: Slot
  assignee: string
  priority: 0 | 1 | 2 | 3
  done: number
  doneBy: string
  createdBy: string
  updatedBy: string
  updated: number
  version: number
}
export type Team = {
  id: string
  name: string
  rev: number
  members: { id: string; name: string; role: Role }[]
  tasks: TeamTask[]
  invites: { id: string; role: Role; expires: number; remaining: number }[]
}
export type Summary = Pick<Team, 'id' | 'name' | 'rev'> & { role: Role }
export type TeamReply = {
  devices?: number
  me: string
  teams: Summary[]
  team?: Team
  code?: string
  error?: string
}
const messages: Record<string, string> = {
  AUTH_REQUIRED: '此设备尚未连接，或登录已过期。请重新打开应用并连接自己的设备。',
  FORBIDDEN: '当前身份没有这项权限，请联系团队管理员。',
  NOT_FOUND: '该团队或事项已不存在，或你已被移出团队。',
  INVALID: '请检查名称、日期和负责人等信息后重试。',
  CONFLICT: '其他成员已经更新了这条事项，请关闭编辑窗口，查看最新内容后再修改。',
  RETRY: '团队刚有其他更新，请再试一次。',
  ACCOUNT_CHANGED: '设备上的登录身份已更改，请重新打开应用。',
  TOO_LARGE: '已达到当前空间的容量上限。',
  LIMIT: '已达到当前空间的容量上限。请清理不需要的事项或邀请。',
  INVITE_INVALID: '邀请码无效、已过期或已用完，请向邀请人索取新码。',
  DUPLICATE: '名称已被使用，请换一个名称。',
  ALREADY_MEMBER: '你已经是该团队的成员，请从团队列表进入。',
  OFFLINE: '未能连接团队服务，请检查网络。未提交的修改尚未同步。',
  UNAVAILABLE: '团队服务暂时不可用，请稍后再试。',
}
export function describe(e: unknown) {
  return messages[(e as Error)?.message] || messages.OFFLINE
}
export function prettyCode(code: string) {
  return code.match(/.{1,4}/g)?.join(' ') || ''
}
export function inviteUrl(code: string) {
  return (hosted ? location.origin + '/' : siteURL) + '#join=' + encodeURIComponent(code)
}
export function cleaned(s: string) {
  const token =
    s
      .trim()
      .split(/#join=/i)
      .pop() || ''
  return token.toUpperCase().replace(/[\s-]/g, '')
}
export function readInvite() {
  if (!hosted || !location.hash.startsWith('#join=')) return ''
  const value = cleaned(location.hash)
  history.replaceState(null, '', location.pathname)
  return /^[A-Z0-9]{20}$/.test(value) ? value : ''
}
export async function requestTeam(input: Record<string, unknown>): Promise<TeamReply> {
  const body = JSON.stringify({ team: input })
  let result: TeamReply
  if (bridge) {
    await native('cloudCheck')
    result = JSON.parse(await native('cloudFetch', body))
  } else {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 15000)
    try {
      const res = await fetch('/api/plan', {
        method: 'POST',
        credentials: 'same-origin',
        referrerPolicy: 'same-origin',
        mode: 'same-origin',
        cache: 'no-store',
        redirect: 'error',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json', 'X-Shixu-Client': 'planner' },
        body,
      })
      result = await res.json()
    } finally {
      clearTimeout(timer)
    }
  }
  if (result.error) throw Error(result.error)
  if (!result.me || !Array.isArray(result.teams)) throw Error('UNAVAILABLE')
  return result
}
