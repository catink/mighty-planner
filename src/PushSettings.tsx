import { useEffect, useRef, useState } from 'react'
import { Bell, RefreshCw, Send } from 'lucide-react'
import './push-settings.css'

type Config = { enabled: boolean; publicKey: string; zone?: string; matches?: boolean }
type Device = {
  config: Config
  registration: ServiceWorkerRegistration
  subscription: PushSubscription | null
}
type Action = 'config' | 'subscribe' | 'unsubscribe' | 'test'
const zone = 'Asia/Shanghai'
const messages: Record<string, string> = {
  AUTH_REQUIRED: '登录已失效。请重新连接本机，再设置通知。',
  INVALID: '本机的订阅信息无效。请检查浏览器更新后重新登记。',
  UNAVAILABLE: '通知服务暂时不可用。请确认联网后重试。',
  EXPIRED: '本机的通知订阅已失效，请重新开启。',
  RETRY: '通知设置刚刚发生变更，请刷新状态后重试。',
  TOO_FAST: '刚刚已发送过测试通知，请稍后再试。',
  LIMIT: '通知服务已达到配额上限，请稍后重试。',
  CONFIRM: '系统已授权，服务器尚未确认这台设备。请点「继续登记本机」。',
  RESET: '旧的推送地址已移除，请点「继续登记本机」，获取新地址。',
  SUBSCRIPTION: '手机没有返回推送地址，请保持联网并点「继续登记本机」。',
  DEFAULT: '本次未授权。需要提醒时，可再次点击开启。',
  WORKER: '通知组件未能就绪。请联网并重新打开应用，或点下方重试。',
}
async function request(op: Action, details = {}) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 15000)
  try {
    const response = await fetch('/api/push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Shixu-Client': 'planner' },
      mode: 'same-origin',
      referrerPolicy: 'same-origin',
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      body: JSON.stringify({ op, ...details }),
      signal: controller.signal,
    })
    const data = await response.json()
    if (!response.ok || data?.error) throw Error(data?.error || 'UNAVAILABLE')
    if (op === 'config') {
      if (typeof data?.enabled !== 'boolean' || !data.publicKey) throw Error('UNAVAILABLE')
    } else if (data?.ok !== true) throw Error('UNAVAILABLE')
    return data
  } finally {
    clearTimeout(timer)
  }
}

// An existing installation may still have the previous, cache-only worker.
async function prepare() {
  const registration = await navigator.serviceWorker.ready
  if (!registration.pushManager) throw Error('WORKER')
  // An update check can fail transiently even with a functioning active worker.
  await registration.update().catch(() => {
    if (!registration.active) throw Error('WORKER')
  })
  const next = registration.installing || registration.waiting
  if (next) {
    await new Promise<void>((resolve, reject) => {
      const check = () => {
        if (next.state === 'activated' || next.state === 'redundant') {
          next.removeEventListener('statechange', check)
          if (next.state === 'activated') resolve()
          else reject(Error('WORKER'))
        }
      }
      next.addEventListener('statechange', check)
      check()
    })
  }
  return { registration, subscription: await registration.pushManager.getSubscription() }
}
async function load(): Promise<Device> {
  let timeout: number | undefined
  try {
    const ready = Promise.race([
      prepare(),
      new Promise<never>((_, reject) => {
        timeout = window.setTimeout(() => reject(Error('WORKER')), 15000)
      }),
    ])
    const device = await ready
    const config = await request(
      'config',
      device.subscription ? { endpoint: device.subscription.endpoint } : {},
    )
    return { config, ...device }
  } finally {
    clearTimeout(timeout)
  }
}
function publicBytes(key: string) {
  const bytes = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
  if (bytes.length !== 65 || bytes[0] !== 4) throw Error('UNAVAILABLE')
  return bytes
}

function apiKey(sub: PushSubscription, key: 'p256dh' | 'auth') {
  const raw = sub.getKey?.(key)
  if (!raw) return
  return btoa(String.fromCharCode(...new Uint8Array(raw)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}
function serialise(sub: PushSubscription) {
  const stored = sub.toJSON?.() || {}
  const endpoint = sub.endpoint || stored.endpoint
  const p256dh = stored.keys?.p256dh || apiKey(sub, 'p256dh')
  const auth = stored.keys?.auth || apiKey(sub, 'auth')
  if (!endpoint || !p256dh || !auth) throw Error('SUBSCRIPTION')
  return { endpoint, keys: { p256dh, auth } }
}
async function subscribe(device: Device, stage: (m: string) => void) {
  if (Notification.permission === 'denied') throw Error('DENIED')
  const key = publicBytes(device.config.publicKey)
  const old = device.subscription?.options?.applicationServerKey
  if (
    device.subscription &&
    old &&
    (old.byteLength !== key.length || new Uint8Array(old).some((v, i) => v !== key[i]))
  ) {
    await device.subscription.unsubscribe()
    throw Error('RESET')
  }
  // Safari must start the subscription from the user's tap. subscribe prompts
  // for permission itself. Never await a separate permission or worker here.
  let sub = device.subscription
  if (!sub || Notification.permission !== 'granted') {
    const pending = device.registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: key,
    })
    let timer = 0
    try {
      sub = await Promise.race([
        pending,
        new Promise<never>((_, reject) => {
          timer = window.setTimeout(() => reject(Error('SUBSCRIPTION')), 45000)
        }),
      ])
    } finally {
      window.clearTimeout(timer)
    }
  }
  stage('已取得本机推送地址，正在向服务器登记…')
  const subscription = serialise(sub)
  await request('subscribe', { subscription, zone })
  stage('正在核对服务器登记…')
  const config = await request('config', { endpoint: subscription.endpoint })
  if (!config.enabled || config.matches === false || config.publicKey !== device.config.publicKey)
    throw Error('CONFIRM')
  return { ...device, subscription: sub, config }
}

export function PushSettings() {
  const ios =
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const installed =
    (navigator as Navigator & { standalone?: boolean }).standalone ||
    window.matchMedia('(display-mode: standalone)').matches
  const needsIcon = ios && !installed
  const supported =
    !needsIcon &&
    window.isSecureContext &&
    'serviceWorker' in navigator &&
    'Notification' in window &&
    'PushManager' in window
  const [device, setDevice] = useState<Device>()
  const [busy, setBusy] = useState<Action | ''>('config')
  const [error, fail] = useState('')
  const [notice, hint] = useState('')
  const lock = useRef(false)
  const [progress, stage] = useState('')
  const [retry, setRetry] = useState(false)
  const denied = supported && Notification.permission === 'denied'
  const on = !!device?.config.enabled
  const granted = supported && Notification.permission === 'granted'
  const active = on && !!device?.subscription && granted && device.config.matches !== false
  const resume = !active && !denied && (retry || granted || !!device?.subscription || on)
  async function run(op: Action) {
    if (lock.current) return
    lock.current = true
    setBusy(op)
    fail('')
    hint('')
    stage('')
    try {
      if (op === 'config') {
        setDevice(await load())
      } else if (device) {
        if (op === 'subscribe') {
          stage('正在请求本机推送地址…')
          const registered = await subscribe(device, stage)
          setDevice(registered)
          setRetry(false)
          hint('已登记本机。请点「发送测试通知」，确认在通知中心能看到。')
        } else if (op === 'test') {
          await request('test')
          hint('已提交通知，请查看通知中心。如果没有看到，请检查系统通知和专注模式。')
        } else {
          await request('unsubscribe')
          await device.subscription?.unsubscribe().catch(() => false)
          setDevice({ ...device, config: { ...device.config, enabled: false }, subscription: null })
          setRetry(false)
          hint('已关闭本机后台通知。其他设备的设置保持不变。')
        }
      }
    } catch (e) {
      const code = e instanceof Error ? e.message : ''
      if (code === 'EXPIRED' && device) {
        await device.subscription?.unsubscribe().catch(() => false)
        setDevice({ ...device, config: { ...device.config, enabled: false }, subscription: null })
      }
      if (op === 'subscribe') {
        setRetry(true)
        if (device && code === 'RESET') setDevice({ ...device, subscription: null })
      }
      if (code !== 'DENIED' && !(op === 'subscribe' && Notification.permission === 'denied'))
        fail(
          messages[code] ||
            (op === 'subscribe'
              ? Notification.permission === 'granted'
                ? '手机已允许通知，尚未完成登记。请点「继续登记本机」。'
                : '请再次点「继续登记本机」，在系统提示中选「允许」。'
              : '未能完成设置。请检查网络和通知权限后重试。'),
        )
    } finally {
      lock.current = false
      setBusy('')
    }
  }

  useEffect(() => {
    if (!supported) return
    void run('config')
    const check = () => {
      if (document.visibilityState === 'visible') void run('config')
    }
    document.addEventListener('visibilitychange', check)
    return () => document.removeEventListener('visibilitychange', check)
  }, [supported])

  return (
    <section className="pushSettings" aria-label="个人计划提醒">
      <h3>
        <Bell />
        个人计划提醒
      </h3>
      {needsIcon ? (
        <p>
          iPhone 需要 iOS 16.4 或更高版本，iPad 需要 iPadOS 16.4 或更高版本。请在 Safari
          点「共享」→「添加到主屏幕」，再从新图标打开应用，进入「设置与备份」开启后台通知。
        </p>
      ) : !supported ? (
        <p>
          {ios
            ? '请将 iOS 或 iPadOS 更新至 16.4 或更高版本，并从主屏幕打开。'
            : '当前浏览器不支持后台通知。请使用新版 Chrome、Edge 或 Safari。'}{' '}
          保持应用在前台也可查看到点提示。
        </p>
      ) : (
        <>
          <p>按北京时间提醒已同步的个人计划。开启后，锁屏或关闭页面也可收到通知，锁屏不显示计划内容。</p>
          {device && (
            <div className="pushSteps" aria-label="通知登记状态">
              <span data-ok={granted}>
                系统权限 <b>{denied ? '已拒绝' : granted ? '已允许' : '待允许'}</b>
              </span>
              <span data-ok={active}>
                本机推送 <b>{active ? '已登记' : on ? '待更新' : '未登记'}</b>
              </span>
            </div>
          )}
          {resume && granted && <p className="pushHint">系统已允许通知，还需在这里完成本机登记。</p>}
          {device && (
            <>
              <button
                type="button"
                role="switch"
                aria-checked={active}
                disabled={!!busy || (denied && !on)}
                onClick={() => run(active || (denied && on) ? 'unsubscribe' : 'subscribe')}
              >
                {active || (denied && on) ? '关闭后台通知' : resume ? '继续登记本机' : '开启后台通知'}
                <span className="pushKnob" aria-hidden="true" />
              </button>
              {active && (
                <>
                  <button type="button" disabled={!!busy} onClick={() => run('test')}>
                    <Send />
                    发送测试通知
                  </button>
                  <button type="button" disabled={!!busy} onClick={() => run('subscribe')}>
                    <RefreshCw />
                    重新登记本机
                  </button>
                </>
              )}
            </>
          )}
          {denied && (
            <p className="pushHint">
              {ios
                ? '请到系统「设置」→「通知」→「无敌计划大王」，打开「允许通知」和「锁定屏幕」，再返回这里。'
                : '请在浏览器的本站权限中允许通知，并检查系统通知设置，然后重新打开本页。'}
            </p>
          )}
          <div role="status">
            {busy ? (busy === 'config' ? '正在检查通知设置…' : progress || '正在处理…') : notice}
          </div>
          {error && (
            <>
              <p role="alert">{error}</p>
              <button type="button" disabled={!!busy} onClick={() => run('config')}>
                <RefreshCw />
                刷新状态并重试
              </button>
            </>
          )}
        </>
      )}
    </section>
  )
}
