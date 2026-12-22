import { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { hosted, personalSite } from './device'

const getMeta = (key: string) =>
  document.querySelector<HTMLMetaElement>('meta[name="' + key + '"]')?.content || ''
const build = getMeta('wudi-build')
const version = getMeta('wudi-version')
type Release = { build: string; version: string }
async function getCurrent() {
  const stop = new AbortController()
  const timer = setTimeout(() => stop.abort(), 10000)
  try {
    const res = await fetch('/release.json', {
      mode: 'same-origin',
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      signal: stop.signal,
    })
    if (!res.ok) throw Error('OFFLINE')
    const latest: Release = await res.json()
    if (!/^[a-f0-9]{16}$/.test(latest.build) || !/^\d+\.\d+\.\d+$/.test(latest.version))
      throw Error('INVALID')
    return latest
  } finally {
    clearTimeout(timer)
  }
}
// Announce an update rather than automatically replacing an editor mid-typing.
export function useNewVersion() {
  const [available, set] = useState(false)
  useEffect(() => {
    if (!hosted || !personalSite || !build) return
    let next = 0,
      here = true
    function check() {
      if (document.hidden || Date.now() < next) return
      next = Date.now() + 15 * 60 * 1000
      getCurrent()
        .then((r) => {
          if (here) set(r.build !== build)
        })
        .catch(() => {
          next = Date.now() + 60000
        })
    }
    check()
    document.addEventListener('visibilitychange', check)
    window.addEventListener('online', check)
    return () => {
      here = false
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('online', check)
    }
  }, [])
  return available
}
export function AppUpdate({ safe, available }: { safe: boolean; available: boolean }) {
  const [msg, set] = useState(''),
    [busy, checking] = useState(false)
  async function refresh() {
    if (!safe || busy) return
    checking(true)
    set('')
    try {
      const latest = await getCurrent()
      if (latest.build === build) {
        set('当前已是最新版。')
        return
      }
      if (
        !confirm(
          '已发现 ' + latest.version + ' 版。重新载入会关闭当前页面，保留已保存的计划和配对。现在更新？',
        )
      )
        return
      // Old workers may cache navigations at /. A query targets a fresh shell.
      location.replace('/?update=' + latest.build)
    } catch {
      set('暂时无法检查版本，请联网后重试。')
    } finally {
      checking(false)
    }
  }
  return (
    <div className="appUpdate">
      <div>
        <b>网页版本 {version}</b>
        <button type="button" disabled={!safe || busy} onClick={refresh}>
          <RefreshCw />
          {busy ? '检查中…' : available ? '更新到新版' : '检查更新'}
        </button>
      </div>
      {(!safe || msg) && (
        <p role="status">{safe ? msg : '请先同步并结束计时或保存草稿，再更新页面。'}</p>
      )}
    </div>
  )
}

export function registerUpdates() {
  if (hosted && /^\?update=[0-9a-f]{16}$/.test(location.search))
    history.replaceState(null, '', '/' + location.hash)
  if (hosted && 'serviceWorker' in navigator) {
    navigator.serviceWorker
      .register('/sw.js', { updateViaCache: 'none' })
      .catch(() => console.warn('离线启动暂不可用'))
  }
}
