import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowLeft,
  Users,
  UsersRound,
  UserPlus,
  Plus,
  QrCode,
  Link2,
  X,
  Check,
  Smartphone,
  ChevronDown,
  RefreshCw,
  Copy,
  KeyRound,
  Settings2,
  ShieldCheck,
} from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { TeamBoard } from './TeamBoard'
import { JoinFields } from './Pair'
import { bridge, native } from './io'
import { browserUser, record } from './device'
import {
  requestTeam,
  prettyCode,
  inviteUrl,
  labels,
  describe,
  type Team,
  type Summary,
  type TeamReply,
  type Role,
} from './team'
import logo from './logo.svg'
import './teams.css'

type Panel = 'create' | 'join' | 'members' | 'invite' | 'device' | 'switch' | 'options' | ''
const headings = {
  create: '创建团队',
  join: '加入团队',
  members: '团队成员',
  invite: '邀请成员',
  device: '我的其他设备',
  switch: '切换团队',
  options: '团队设置',
}
let lastTeam = ''
function PanelBox({
  title,
  close,
  children,
  busy,
}: {
  title: string
  close: () => void
  children: ReactNode
  busy: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className="tm-modal"
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) close()
      }}
    >
      <div className="tm-modalBody">
        <div className="tm-modalHead">
          <h2>{title}</h2>
          <button type="button" aria-label="关闭窗口" disabled={busy} onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
function CopyButton({ text, label }: { text: string; label: string }) {
  const [result, set] = useState('')
  return (
    <button
      type="button"
      className="tm-light"
      onClick={async () => {
        try {
          if (bridge) await native('copyInvite', text)
          else await navigator.clipboard.writeText(text)
          set('已复制')
        } catch {
          set('请长按上方内容复制')
        }
        setTimeout(() => set(''), 2400)
      }}
    >
      <Copy />
      {result || label}
    </button>
  )
}
function TeamName({ value, set }: { value: string; set: (s: string) => void }) {
  return (
    <label>
      团队名称
      <input
        required
        maxLength={32}
        placeholder="例如，设计工作室"
        value={value}
        onChange={(e) => set(e.target.value)}
      />
    </label>
  )
}
export function Teams({ initial, invite, back }: { initial: string; invite: string; back: () => void }) {
  const [devices, count] = useState(0)
  const [panel, open] = useState<Panel>(invite ? 'join' : '')
  const [team, setTeam] = useState<Team>()
  const [list, setList] = useState<Summary[]>([])
  const [busy, setBusy] = useState(false),
    [ready, setReady] = useState(false)
  const [err, error] = useState(''),
    [status, setStatus] = useState('连接中')
  const me = browserUser.startsWith('member-') ? browserUser.slice(7) : 'owner'
  const [code, setCode] = useState(invite),
    [nickname, nick] = useState(''),
    [name, setName] = useState('')
  const [secret, show] = useState(''),
    [role, grant] = useState<Role>('editor'),
    [uses, quota] = useState(1),
    [days, term] = useState(1)
  const [confirmName, setConfirm] = useState('')
  const [lastInvite, setLast] = useState('')
  const serial = useRef(0),
    writing = useRef(false),
    reading = useRef(false),
    alive = useRef(true)
  const current = useRef<Team | undefined>(undefined)
  const self = team?.members.find((m) => m.id === me)
  const owner = self?.role === 'owner'
  const manages = owner || self?.role === 'admin'
  function display(next?: Team) {
    current.current = next
    lastTeam = next?.id || ''
    setTeam(next)
  }
  function change(next: Panel) {
    open(next)
    error('')
    show('')
    setName(next === 'options' ? team?.name || '' : '')
    setConfirm('')
    setCode('')
    nick(self?.name || '')
    grant('editor')
    term(1)
    quota(1)
  }
  function receive(res: TeamReply) {
    count(res.devices || 0)
    setList(res.teams)
    setReady(true)
    setStatus('已同步')
    error((old) =>
      old === describe(Error('OFFLINE')) || old === describe(Error('UNAVAILABLE')) ? '' : old,
    )
    if (res.team) display(res.team)
    else if (current.current && !res.teams.some((s) => s.id === current.current?.id)) display()
  }
  function handle(e: unknown, passive = false) {
    const kind = (e as Error).message
    if (['AUTH_REQUIRED', 'ACCOUNT_CHANGED'].includes(kind)) {
      display()
      setList([])
      open('')
      show('')
      setReady(false)
      setStatus('未连接')
    } else if (
      ['OFFLINE', 'UNAVAILABLE'].includes(kind) ||
      e instanceof TypeError ||
      kind === 'The operation was aborted.'
    )
      setStatus('连接中断')
    if (!passive || status !== '已同步' || kind === 'AUTH_REQUIRED' || kind === 'ACCOUNT_CHANGED')
      error(describe(e))
  }
  async function refresh(id?: string, passive = false) {
    if (writing.current || (reading.current && passive)) return
    const n = ++serial.current
    reading.current = true
    const previous = current.current
    const target = id ?? previous?.id
    if (!passive) {
      error('')
      setStatus('更新中')
    }
    try {
      let res = await requestTeam({
        me,
        op: 'list',
        teamId: target,
        rev: target === previous?.id ? previous?.rev : undefined,
      })
      if (!target && res.teams.length) {
        const preferred =
          res.teams.find((s) => s.id === (id === undefined ? lastTeam : id)) || res.teams[0]
        res = await requestTeam({ me, op: 'list', teamId: preferred.id })
      }
      if (!alive.current || serial.current !== n) return
      receive(res)
      if (!passive && id && res.team) change('')
      if (
        res.team &&
        !['owner', 'admin'].includes(res.team.members.find((m) => m.id === me)?.role || '')
      ) {
        open((p) => (p === 'invite' ? '' : p))
        show('')
      }
    } catch (e) {
      if (!alive.current || serial.current !== n) return
      if ((e as Error).message === 'FORBIDDEN' && target) {
        display()
        setList([])
        show('')
        open('')
        error('你已不在这个团队中，请选择其他团队。')
        setReady(true)
        try {
          const res = await requestTeam({ op: 'list', me })
          if (alive.current && serial.current === n) receive(res)
        } catch {
          setStatus('未连接')
        }
      } else handle(e, passive)
    } finally {
      if (n === serial.current) reading.current = false
    }
  }
  useEffect(() => {
    alive.current = true
    void refresh(initial || undefined)
    let last = Date.now()
    const activity = () => {
      last = Date.now()
    }
    const resume = () => {
      if (!document.hidden) {
        activity()
        void refresh(undefined, true)
      }
    }
    let timer = 0
    function tick() {
      timer = window.setTimeout(
        () => {
          if (!document.hidden) void refresh(undefined, true)
          tick()
        },
        Date.now() - last > 120000 ? 30000 : 4000,
      )
    }
    tick()
    window.addEventListener('focus', resume)
    window.addEventListener('online', resume)
    document.addEventListener('visibilitychange', resume)
    document.addEventListener('pointerdown', activity)
    return () => {
      alive.current = false
      serial.current++
      clearTimeout(timer)
      window.removeEventListener('focus', resume)
      window.removeEventListener('online', resume)
      document.removeEventListener('visibilitychange', resume)
      document.removeEventListener('pointerdown', activity)
    }
  }, [])
  async function run(payload: Record<string, unknown>) {
    if (writing.current) return false
    writing.current = true
    reading.current = false
    serial.current++
    setBusy(true)
    error('')
    let resync = false
    try {
      const op = payload.op
      const res = await requestTeam({ teamId: current.current?.id, ...payload, me })
      if (!alive.current) return false
      if (op === 'signout') {
        await record('lastIdentity', 'signed-out')
        location.reload()
        return true
      }
      receive(res)
      if (op === 'invite') {
        show(res.code || '')
        setLast(res.team?.invites[0]?.id || '')
      }
      if (op === 'link') show(res.code || '')
      if (op === 'unlink') show('')
      if (['create', 'join', 'leave', 'disband', 'rename'].includes(String(op))) change('')
      if (op === 'leave' || op === 'disband') resync = true
      return true
    } catch (e) {
      handle(e)
      resync = true
      return false
    } finally {
      writing.current = false
      setBusy(false)
      if (resync) void refresh(undefined, true)
    }
  }
  const pending = team?.invites.find((i) => i.id === lastInvite && i.expires > Date.now())
  const teamActions = (
    <>
      <button className="tm-light" onClick={() => change('join')}>
        <QrCode />
        加入团队
      </button>
      <button className="primary" onClick={() => change('create')}>
        <Plus />
        创建团队
      </button>
    </>
  )
  return (
    <div className="teamWorkspace">
      <div className="tm-top">
        <div>
          <button className="tm-back" disabled={busy} onClick={back}>
            <ArrowLeft />
            个人计划
          </button>
          <div className="tm-brand">
            <img src={logo} alt="" />
            无敌计划大王
          </div>
          <div className="tm-tools">
            {me !== 'owner' && (
              <button title="我的其他设备" aria-label="我的其他设备" onClick={() => change('device')}>
                <Smartphone />
                <span>连接设备</span>
              </button>
            )}
            <button
              className={'tm-status ' + (status === '已同步' ? 'is-ready' : '')}
              aria-label="刷新团队"
              disabled={busy}
              onClick={() => refresh()}
            >
              {status === '已同步' ? <Check /> : <RefreshCw />}
              {status}
            </button>
          </div>
        </div>
      </div>
      <div className="tm-shell">
        {err && !panel && (
          <div className="tm-error" role="alert">
            {err}
            <button onClick={() => error('')} aria-label="关闭提示">
              <X />
            </button>
          </div>
        )}
        {!team &&
          (!ready ? (
            <div className="tm-empty">
              <h2>{err ? '暂时无法载入团队' : '正在连接团队…'}</h2>
              <button className="tm-light" onClick={() => refresh()}>
                <RefreshCw />
                重新连接
              </button>
            </div>
          ) : (
            <div className="tm-empty">
              <div className="tm-symbol">
                <UsersRound />
              </div>
              <h1>团队计划</h1>
              <p>
                把目标拆成每天的安排，分给合适的人。
                <br />
                团队成员只能看到所在团队的事项。
              </p>
              {list.length > 0 && (
                <button className="tm-light" onClick={() => change('switch')}>
                  <Users />
                  选择团队
                </button>
              )}
              <div className="tm-action">{teamActions}</div>
              <div className="tm-privacy">
                <ShieldCheck />
                个人计划单独保存，不会自动分享。
              </div>
            </div>
          ))}
        {team && self && (
          <>
            <div className="tm-hero">
              <div className="tm-title">
                <button
                  aria-label="切换团队"
                  title="切换、加入或创建团队"
                  disabled={busy}
                  onClick={() => change('switch')}
                >
                  <span>{team.name}</span>
                  <ChevronDown />
                </button>
                <div className="tm-by">
                  <span>团队计划</span>
                  <b> / </b>
                  {self.name} · {labels[self.role]}
                </div>
              </div>
              <div className="tm-controls">
                <button className="tm-light" onClick={() => change('members')}>
                  <Users />
                  成员 {team.members.length}
                </button>
                {manages && (
                  <button className="primary" onClick={() => change('invite')}>
                    <UserPlus />
                    邀请成员
                  </button>
                )}
                <button
                  className="tm-light"
                  aria-label="团队设置"
                  title="团队设置"
                  onClick={() => change('options')}
                >
                  <Settings2 />
                </button>
              </div>
            </div>
            <TeamBoard team={team} me={me} busy={busy} run={run} />
          </>
        )}
      </div>
      {panel && (
        <PanelBox key={panel} title={headings[panel]} busy={busy} close={() => change('')}>
          {panel === 'switch' && (
            <>
              <div className="tm-list">
                {list.map((s) => (
                  <button
                    key={s.id}
                    className="tm-row"
                    onClick={() => {
                      if (s.id === team?.id) change('')
                      else void refresh(s.id)
                    }}
                  >
                    <Users />
                    <strong>{s.name}</strong>
                    <small>{labels[s.role]}</small>
                    {s.id === team?.id && <Check />}
                  </button>
                ))}
              </div>
              <div className="tm-action">{teamActions}</div>
            </>
          )}
          {(panel === 'create' || panel === 'join') && (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                void run(
                  panel === 'create' ? { op: 'create', name, nickname } : { op: 'join', code, nickname },
                )
              }}
            >
              {panel === 'create' ? (
                <>
                  <TeamName value={name} set={setName} />
                  <label>
                    团队昵称
                    <input
                      required
                      placeholder="让同事知道你是谁"
                      value={nickname}
                      maxLength={20}
                      onChange={(e) => nick(e.target.value)}
                    />
                  </label>
                </>
              ) : (
                <JoinFields code={code} nickname={nickname} update={setCode} name={nick} />
              )}
              <p>
                {panel === 'create'
                  ? '你会成为创建者，之后可以邀请伙伴、分配权限。'
                  : '可粘贴团队邀请链接，也可以直接输入邀请码。'}{' '}
                个人计划保持私有。
              </p>
              <button
                className="primary"
                disabled={
                  busy || !nickname.trim() || (panel === 'join' ? code.length !== 20 : !name.trim())
                }
              >
                {panel === 'create' ? '确认创建' : '确认加入团队'}
              </button>
            </form>
          )}
          {panel === 'device' && (
            <>
              <p>
                在另一台设备打开本站，选择「连接我的设备」，输入下方一次性配对码。新设备将能访问你的个人计划和全部团队。请勿分享给同事。
              </p>
              {secret && (
                <div className="tm-mycode">
                  <b>{prettyCode(secret)}</b>
                  <p>仅限本人使用，5 分钟内有效。</p>
                </div>
              )}
              <button className="primary" disabled={busy} onClick={() => run({ op: 'link' })}>
                <KeyRound />
                {secret ? '重新生成配对码' : '生成配对码'}
              </button>
              <p>
                登录有效期为 90
                天。建议尽早连接第二台常用设备，清除最后一个浏览器的数据后无法仅凭昵称找回身份。
              </p>
              <button
                className="danger"
                disabled={busy}
                onClick={async () => {
                  if (
                    confirm('撤销此身份在其他设备上的后续云访问？已下载的个人计划仍会保留在原设备。') &&
                    (await run({ op: 'unlink' }))
                  )
                    change('')
                }}
              >
                撤销其他设备的连接
              </button>
              {devices > 1 && (
                <button
                  disabled={busy}
                  onClick={() => {
                    if (
                      confirm(
                        '请确认个人计划已同步，其他设备仍能进入。退出后需要重新配对，浏览器内的离线副本会保留。',
                      )
                    )
                      void run({ op: 'signout' })
                  }}
                >
                  退出此设备
                </button>
              )}
            </>
          )}
          {panel === 'invite' && team && manages && (
            <>
              {secret && pending ? (
                <div className="tm-share">
                  <p>
                    用手机相机扫码，或在「加入团队」粘贴链接。
                    <br />
                    {labels[pending.role]} · 剩余 {pending.remaining} 次 ·{' '}
                    {new Date(pending.expires).toLocaleDateString('zh-CN')} 到期
                  </p>
                  <QRCodeSVG
                    value={inviteUrl(secret)}
                    size={192}
                    marginSize={4}
                    level="M"
                    title="团队邀请二维码"
                  />
                  <b>{prettyCode(secret)}</b>
                  <div className="tm-url">{inviteUrl(secret)}</div>
                  <div className="tm-action">
                    <CopyButton text={secret} label="复制邀请码" />
                    <CopyButton text={inviteUrl(secret)} label="复制链接" />
                  </div>
                  <p>仅在当前窗口显示，请只发给要邀请的人。</p>
                  <button className="link" onClick={() => show('')}>
                    生成另一份邀请
                  </button>
                </div>
              ) : (
                <>
                  <p>邀请加入「{team.name}」。收到链接的人可以直接加入，请选择合适的权限和人数。</p>
                  <label>
                    新成员权限
                    <select value={role} onChange={(e) => grant(e.target.value as Role)}>
                      <option value="editor">协作者 · 新增、修改和勾选事项</option>
                      <option value="viewer">只读成员 · 仅查看</option>
                    </select>
                  </label>
                  <div className="tm-action">
                    <label>
                      可加入人数
                      <select value={uses} onChange={(e) => quota(Number(e.target.value))}>
                        {[1, 10, 30].map((n) => (
                          <option value={n} key={n}>
                            {n} 人
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      有效期
                      <select value={days} onChange={(e) => term(Number(e.target.value))}>
                        <option value="1">24 小时</option>
                        <option value="7">7 天</option>
                      </select>
                    </label>
                  </div>
                  <button
                    disabled={busy}
                    className="primary"
                    onClick={() => run({ op: 'invite', role, uses, days })}
                  >
                    <Link2 />
                    生成邀请链接和二维码
                  </button>
                </>
              )}
              {!!team.invites.length && (
                <>
                  <h3>有效邀请</h3>
                  <div className="tm-list">
                    {team.invites.map((i) => (
                      <div className="tm-row" key={i.id}>
                        <div>
                          <strong>
                            {labels[i.role]} · 余 {i.remaining} 次 {i.id === lastInvite ? '· 本次' : ''}
                          </strong>
                          <p>{new Date(i.expires).toLocaleString('zh-CN')} 到期</p>
                        </div>
                        <button
                          className="danger"
                          disabled={busy}
                          onClick={() => run({ op: 'cancel', id: i.id })}
                        >
                          撤销
                        </button>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </>
          )}
          {panel === 'members' && team && (
            <>
              <p>
                创建者可以任命管理员。管理员管理普通成员和邀请。协作者能编辑全部事项，只能删除自己创建的事项。只读成员可以查看团队内容。
              </p>
              <div className="tm-list">
                {team.members.map((m) => {
                  const edit =
                    manages && m.id !== me && m.role !== 'owner' && (owner || m.role !== 'admin')
                  return (
                    <div className="tm-row" key={m.id}>
                      <div className="tm-avatar">{Array.from(m.name)[0]}</div>
                      <strong>
                        {m.name}
                        {m.id === me ? '（我）' : ''}
                      </strong>
                      {edit ? (
                        <>
                          <select
                            disabled={busy}
                            aria-label={m.name + '的角色'}
                            value={m.role}
                            onChange={(e) => {
                              const role = e.target.value
                              if (
                                confirm(
                                  '将「' +
                                    m.name +
                                    '」设为' +
                                    labels[role as Role] +
                                    '？' +
                                    (m.role === 'admin' ? '该成员发出的未用邀请将一并撤销。' : ''),
                                )
                              )
                                void run({ op: 'role', id: m.id, role })
                            }}
                          >
                            {owner && <option value="admin">管理员</option>}
                            <option value="editor">协作者</option>
                            <option value="viewer">只读成员</option>
                          </select>
                          <button
                            className="danger"
                            disabled={busy}
                            onClick={() => {
                              if (confirm('从团队移除「' + m.name + '」？负责事项会保留并改为待分配。'))
                                void run({ op: 'remove', id: m.id })
                            }}
                          >
                            移除
                          </button>
                        </>
                      ) : (
                        <small>{labels[m.role]}</small>
                      )}
                    </div>
                  )
                })}
              </div>
              {manages && (
                <button className="primary" onClick={() => change('invite')}>
                  <UserPlus />
                  邀请成员
                </button>
              )}
            </>
          )}
          {panel === 'options' && team && (
            <>
              <button className="tm-light" onClick={() => change('switch')}>
                <Users />
                切换、创建或加入团队
              </button>
              {owner ? (
                <>
                  <TeamName value={name} set={setName} />
                  <button
                    className="primary"
                    disabled={busy || !name.trim() || name === team.name}
                    onClick={() => run({ op: 'rename', name })}
                  >
                    保存名称
                  </button>
                  <details>
                    <summary className="danger">解散团队</summary>
                    <p>解散后，所有成员和事项都将移除，无法撤销。输入团队名称「{team.name}」确认。</p>
                    <input
                      aria-label="输入团队名称确认解散"
                      value={confirmName}
                      onChange={(e) => setConfirm(e.target.value)}
                    />
                    <button
                      disabled={busy || confirmName !== team.name}
                      className="danger"
                      onClick={() => {
                        if (confirm('永久解散「' + team.name + '」并清空该团队的全部事项？'))
                          void run({ op: 'disband', name: confirmName })
                      }}
                    >
                      永久解散团队
                    </button>
                  </details>
                </>
              ) : (
                <>
                  <p>退出后无法查看团队的事项。个人计划和其他团队不受影响。</p>
                  <button
                    disabled={busy}
                    className="danger"
                    onClick={() => {
                      if (confirm('确定退出「' + team.name + '」？再次加入需要新的邀请。'))
                        void run({ op: 'leave' })
                    }}
                  >
                    退出团队
                  </button>
                </>
              )}
            </>
          )}
          {err && (
            <p className="tm-error" role="alert">
              {err}
            </p>
          )}
        </PanelBox>
      )}
    </div>
  )
}
