import { fetchAnnual } from './sync'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Pause, Play, RotateCcw, Sparkles, X, Download } from 'lucide-react'
import { annualFacts } from '../personal/lib/annualFacts.mjs'
import type { Data } from './types'
import { bridge, native } from './io'
import { today } from './model'
import { type Film, localFilm, scenesFor, savedFilm, validFilm } from './annual'
import { drawFilm } from './filmArt'
import './year-film.css'

const messages: Record<string, string> = {
  AI_DISABLED: '本站还未启用云端模型，可以选择本机模板。',
  AI_LIMIT: '本站本期生成额度已用完。',
  AI_BUSY: '正在生成中，请稍后再查看。',
  NO_DATA: '云端还没有这一年的记录，请确认同步已完成。',
  NOT_READY: '这一年还没到年末。',
  AI_FAILED: '这次没能生成，请稍后再试。',
}
async function requestFilm(year: number): Promise<Film> {
  const reply = await fetchAnnual(year)
  if (!validFilm(reply.film, year)) throw Error(reply.error || 'AI_FAILED')
  return reply.film
}

type Props = {
  data: Data
  year: number
  cloud: boolean
  demo: boolean
  onSave: (key: string, value: string) => void
}
export function YearFeature({ data, year, cloud, demo, onSave }: Props) {
  const key = '@year-film-' + year
  const saved = savedFilm(data.reviews[key], year)
  const [active, play] = useState<Film | null>(null)
  const [busy, wait] = useState(false),
    [message, say] = useState('')
  const eligible = today() >= year + '-12-31'
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  async function generate(ai: boolean) {
    if (busy || !eligible) return
    const facts = annualFacts(data, year)
    if (!facts) return say('这一年还没有完成、专注或打卡记录。')
    wait(true)
    say('')
    try {
      const film = ai ? await requestFilm(year) : localFilm(year, facts)
      if (!alive.current) return
      onSave(key, JSON.stringify(film))
      play(film)
    } catch (e) {
      if (alive.current) say(messages[(e as Error).message] || '生成失败，请检查连接后再试。')
    } finally {
      if (alive.current) wait(false)
    }
  }
  return (
    <section className="yearFeature">
      <div>
        <small>
          <Sparkles /> {year} · 年终总结
        </small>
        <h2>这一年，你走过的路</h2>
        <p>
          {saved
            ? (saved.local ? '本机模板' : 'AI 寄语') + ' · 36 秒，重看无需重新生成。'
            : !eligible
              ? '12 月 31 日开放。到时由你选择是否生成。'
              : cloud
                ? '点击生成后，本站将把已同步的个人年度统计、清单和习惯名称及最多 4 条完成事项标题交给大模型撰写寄语。也可只用本机模板。'
                : '本机模板 · 仅根据你的个人记录制作，约 36 秒。'}
        </p>
        {message && <p role="status">{message}</p>}
      </div>
      <div className="yearActions">
        {saved ? (
          <button onClick={() => play(saved)}>
            <Play />
            播放年度短片
          </button>
        ) : (
          eligible && (
            <>
              <button disabled={busy} onClick={() => generate(cloud)}>
                <Play />
                {busy ? '正在生成…' : '生成年度短片'}
              </button>
              {cloud && (
                <button disabled={busy} onClick={() => generate(false)}>
                  只用本机模板
                </button>
              )}
            </>
          )
        )}
      </div>
      {active && <Player film={active} close={() => play(null)} demo={demo} />}
    </section>
  )
}
const duration = 36
function Player({ film, close, demo }: { film: Film; close: () => void; demo: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null),
    canvas = useRef<HTMLCanvasElement>(null)
  const scenes = useMemo(() => scenesFor(film), [film])
  const [playing, setPlaying] = useState(true),
    [time, setTime] = useState(0)
  const at = useRef(0),
    recorder = useRef<MediaRecorder | null>(null)
  const [saving, recording] = useState(false),
    [status, setStatus] = useState('')
  const mime =
    !demo &&
    typeof MediaRecorder !== 'undefined' &&
    typeof HTMLCanvasElement.prototype.captureStream === 'function' &&
    [
      'video/mp4;codecs=avc1.42E01F',
      'video/mp4;codecs=avc1',
      'video/webm;codecs=vp8',
      'video/webm',
      'video/mp4',
    ].find((t) => MediaRecorder.isTypeSupported(t))
  const capture = useRef<CanvasRenderingContext2D | null>(null)
  function seek(value: number) {
    at.current = value
    setTime(value)
    const ctx = canvas.current?.getContext('2d')
    if (ctx) {
      drawFilm(ctx, scenes, film.year, Math.min(value, 35.99))
      capture.current?.drawImage(ctx.canvas, 0, 0)
    }
  }
  function stop(cancel: boolean) {
    capture.current = null
    const r = recorder.current
    if (!r) return
    if (cancel) r.onstop = null
    if (r.state !== 'inactive') r.stop()
    r.stream.getTracks().forEach((t) => t.stop())
    recorder.current = null
  }
  useEffect(() => {
    const d = dialog.current!
    d.showModal()
    const visibility = () => {
      if (document.hidden) {
        setPlaying(false)
        if (recorder.current) {
          stop(true)
          recording(false)
          setStatus('切到后台已停止导出，请保持页面打开。')
        }
      }
    }
    document.addEventListener('visibilitychange', visibility)
    return () => {
      document.removeEventListener('visibilitychange', visibility)
      stop(true)
      d.close()
    }
  }, [])
  useEffect(() => {
    if (!playing) return
    const started = performance.now() - at.current * 1000
    let frame = 0
    const tick = (ms: number) => {
      const next = Math.max(0, Math.min(duration, (ms - started) / 1000))
      if (next - at.current >= 1 / 30 || next === duration || !at.current) seek(next)
      if (next >= duration) {
        setPlaying(false)
        stop(false)
      } else frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing, saving, scenes])
  function exportVideo() {
    if (!mime || !canvas.current || saving) return
    const chunks: Blob[] = []
    let stream: MediaStream | undefined
    try {
      const target = document.createElement('canvas')
      target.width = 720
      target.height = 1280
      capture.current = target.getContext('2d')
      if (!capture.current) throw Error()
      stream = target.captureStream(24)
      const r = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 2400000 })
      recorder.current = r
      r.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data)
      }
      r.onerror = () => {
        stop(true)
        recording(false)
        setStatus('导出失败，仍可在这里播放。')
      }
      r.onstop = async () => {
        try {
          const name =
            '我的' +
            film.year +
            '-' +
            (film.local ? '年度回顾' : '年终总结') +
            (mime.includes('mp4') ? '.mp4' : '.webm')
          const blob = new Blob(chunks, { type: mime })
          if (!blob.size) throw Error()
          if (bridge) {
            const raw = await new Promise<string>((resolve, reject) => {
              const reader = new FileReader()
              reader.onload = () => resolve(String(reader.result).split(',')[1])
              reader.onerror = reject
              reader.readAsDataURL(blob)
            })
            if ((await native('exportMovie', { name, raw })) !== 'ok') {
              setStatus('已取消')
              return
            }
          } else {
            const link = document.createElement('a')
            link.href = URL.createObjectURL(blob)
            link.download = name
            link.click()
            setTimeout(() => URL.revokeObjectURL(link.href), 60000)
          }
          setStatus('已导出，请留意短片中的个人信息。')
        } catch {
          setStatus('未能保存短片，请使用支持视频导出的浏览器。')
        } finally {
          recording(false)
        }
      }
      seek(0)
      r.start()
      recording(true)
      setPlaying(true)
      setStatus('')
    } catch {
      stream?.getTracks().forEach((t) => t.stop())
      stop(true)
      recording(false)
      setStatus('当前设备暂不支持视频导出。')
    }
  }
  const current = scenes[Math.min(5, Math.floor(time / 6))]
  return (
    <dialog
      ref={dialog}
      className="filmPlayer"
      aria-label={film.year + ' 年度短片'}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
    >
      <div className="filmStage">
        <canvas
          width={720}
          height={1280}
          aria-label={[current.label, current.headline, current.body].join('，')}
          ref={canvas}
        />
        <button className="filmExit" aria-label="关闭短片" onClick={close}>
          <X />
        </button>
      </div>
      <div className="filmControl">
        <button
          disabled={saving}
          aria-label={playing ? '暂停' : '播放'}
          onClick={() => {
            if (time >= duration) seek(0)
            setPlaying(!playing)
          }}
        >
          {playing ? <Pause /> : time >= duration ? <RotateCcw /> : <Play />}
        </button>
        <input
          type="range"
          aria-label="播放进度"
          min="0"
          max={duration}
          step="0.1"
          value={time}
          disabled={saving}
          onChange={(e) => {
            setPlaying(false)
            seek(+e.target.value)
          }}
        />
        <small>{Math.floor(time)} / 36 秒</small>
        {mime && (
          <button aria-label="导出短片" disabled={saving} onClick={exportVideo}>
            <Download />
          </button>
        )}
      </div>
      <div className="filmStatus" role="status">
        {saving
          ? '正在导出，请停留在本页…'
          : status || (film.local ? '本机模板' : 'AI 年度寄语') + ' · 私人回顾'}
      </div>
    </dialog>
  )
}
