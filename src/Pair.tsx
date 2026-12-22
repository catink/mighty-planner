import { useEffect, useState } from 'react'
import { Check, ShieldCheck, Smartphone } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { siteURL, record, selectIdentity } from './device'
import { native } from './io'
import { cleaned, describe, prettyCode, requestTeam } from './team'
import logo from './logo.svg'

async function session(code?: string) {
  const controller = new AbortController(),
    timer = setTimeout(() => controller.abort(), 10000)
  try {
    const res = await fetch('/api/session', {
      method: 'POST',
      credentials: 'same-origin',
      mode: 'same-origin',
      referrerPolicy: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      headers: { 'Content-Type': 'application/json', 'X-Shixu-Client': 'planner' },
      body: JSON.stringify({ code }),
      signal: controller.signal,
    })
    if (res.status === 401) return false
    if (!res.ok) throw Error('HTTP ' + res.status)
    const state = await res.json()
    if (state.ok !== true || !state.user) return false
    await selectIdentity(state.user)
    return true
  } finally {
    clearTimeout(timer)
  }
}
export async function permitted() {
  try {
    return await session()
  } catch {
    await selectIdentity()
    const head = await record('head')
    return Boolean(head)
  }
}
export function JoinFields({
  code,
  nickname,
  update,
  name,
}: {
  code: string
  nickname: string
  update: (s: string) => void
  name: (s: string) => void
}) {
  return (
    <>
      <label>
        团队邀请码
        <input
          className="tm-token"
          value={prettyCode(code)}
          placeholder="粘贴邀请链接或 20 位邀请码"
          autoCapitalize="characters"
          spellCheck={false}
          onChange={(e) => update(cleaned(e.target.value).slice(0, 20))}
        />
      </label>
      <label>
        团队昵称
        <input
          className="tm-nick"
          value={nickname}
          maxLength={20}
          placeholder="让同事知道你是谁"
          onChange={(e) => name(e.target.value)}
        />
      </label>
    </>
  )
}
export function PairScreen({ onReady, invite }: { onReady: (team?: string) => void; invite: string }) {
  const [join, mode] = useState(!!invite),
    [code, update] = useState(invite),
    [nickname, name] = useState('')
  const [value, set] = useState(''),
    [error, fail] = useState(''),
    [busy, pending] = useState(false)
  const valid = join ? code.length === 20 && !!nickname.trim() : [12, 16].includes(value.length)
  async function pair() {
    if (busy || !valid) return
    pending(true)
    fail('')
    try {
      const team = join ? (await requestTeam({ op: 'join', code, nickname })).team?.id : undefined
      if (!join && !(await session(value))) fail('配对码无效或已过期，请在原设备重新生成。')
      else if (!(await session())) fail('登录状态未保存，请检查浏览器是否允许本站 Cookie。')
      else onReady(team)
    } catch (e) {
      const reason = e instanceof Error ? e.message : ''
      if (join) fail(describe(e))
      else if (reason === 'HTTP 403')
        fail('本站未能确认请求来源（403）。请关闭这个页面，重新打开无敌计划大王。')
      else if (/^HTTP [0-9]{3}$/.test(reason)) fail('配对服务暂时不可用（' + reason + '），请稍后重试。')
      else if (e instanceof Error && e.name === 'AbortError')
        fail('连接超时，请重新打开无敌计划大王，确认是否已配对。')
      else fail('暂时无法连接，请检查网络后再试。')
    } finally {
      pending(false)
    }
  }
  return (
    <section className="pairScreen">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void pair()
        }}
      >
        <img src={logo} alt="" />
        <h1>无敌计划大王</h1>
        <div className="tm-tabs">
          {['连接我的设备', '加入团队'].map((label, i) => (
            <button
              type="button"
              key={label}
              aria-pressed={join === !!i}
              disabled={busy}
              onClick={() => {
                mode(!!i)
                fail('')
              }}
            >
              {label}
            </button>
          ))}
        </div>
        {join ? (
          <>
            <p>
              首次加入会建立独立身份，计划存放在邀请方的云端。已有身份请先连接自己的设备，再从「团队」加入。
            </p>
            <JoinFields code={code} nickname={nickname} update={update} name={name} />
          </>
        ) : (
          <>
            <p>
              在管理电脑运行配对工具，或在已配置的 Mac 版「云同步」中生成 12
              位配对码。受邀成员可在原设备的「团队」里生成 16 位配对码。
            </p>
            <label>
              一次性配对码
              <input
                type="text"
                aria-label="一次性配对码"
                autoCapitalize="characters"
                spellCheck={false}
                autoComplete="one-time-code"
                placeholder="XXXX XXXX XXXX"
                value={prettyCode(value)}
                onChange={(e) => {
                  set(
                    e.target.value
                      .toUpperCase()
                      .replace(/[^A-Z0-9]/g, '')
                      .slice(0, 16),
                  )
                  fail('')
                }}
              />
            </label>
          </>
        )}
        {error && (
          <p role="alert" className="danger">
            {error}
          </p>
        )}
        <button name="link" className="primary" disabled={busy || !valid}>
          <ShieldCheck />
          {busy ? '正在连接…' : join ? '确认加入团队' : '连接这台设备'}
        </button>
        <aside>
          <Smartphone />
          iPhone 建议先在 Safari 共享菜单中添加到主屏幕，再从新图标打开。安卓 Chrome 和 Windows Edge
          也可以从菜单安装。
        </aside>
      </form>
    </section>
  )
}
export function PairOptions({ active, notify }: { active: boolean; notify: (x: string) => void }) {
  const [code, set] = useState(''),
    [busy, wait] = useState(false)
  useEffect(() => {
    if (code) {
      const t = setTimeout(() => set(''), 300000)
      return () => clearTimeout(t)
    }
  }, [code])
  async function action(revoke = false) {
    if (busy) return
    if (
      revoke &&
      !confirm('撤销所有已配对网页和手机的后续云访问？已保存在设备上的离线副本不会远程擦除。')
    )
      return
    wait(true)
    try {
      const value = await native(revoke ? 'cloudRevoke' : 'cloudPair')
      set(revoke ? '' : value)
      if (revoke) notify('已撤销已配对设备的云访问')
    } catch {
      notify('操作未成功，请确认联网后重试')
    } finally {
      wait(false)
    }
  }
  return (
    <>
      <div className="qrArea">
        <div>
          <h3>
            <Smartphone />
            连接个人设备
          </h3>
          <p>
            手机扫码，或在电脑浏览器打开本站，再输入这台 Mac
            上的配对码。此码可访问全部个人计划，邀请同事请使用「团队」中的邀请。
          </p>
        </div>
        <QRCodeSVG value={siteURL} size={128} level="M" marginSize={3} />
      </div>
      {active && (
        <>
          {code && (
            <div className="pairCode">
              <b>{code.match(/.{1,4}/g)?.join(' ')}</b>
              <p>5 分钟内有效，仅限使用一次。请勿转发。</p>
            </div>
          )}
          <button className="primary" disabled={busy} onClick={() => action()}>
            <Check />
            {code ? '重新生成配对码' : '生成配对码'}
          </button>
          <button disabled={busy} onClick={() => action(true)}>
            撤销所有手机和网页配对
          </button>
        </>
      )}
    </>
  )
}
