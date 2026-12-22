import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CalendarDays, CalendarCheck2, Network, Users, Plus, UserRound, X } from 'lucide-react'
import { today } from './model'
import type { Span } from './types'

type MobileProps = {
  teams?: () => void
  page: string
  span: Span
  date: string
  go: (span: Span, date: string) => void
  see: (page: string) => void
  add: () => void
  revealSide: () => void
}

const mobile = '(max-width: 820px), (pointer: coarse) and (max-width: 1024px) and (max-height: 540px)'

// Keep the same task editor, sidebar and filters as the desktop. Only the navigation
// and the available viewport change on the phone.
export function MobileNav({ teams, page, span, date, go, see, add, revealSide }: MobileProps) {
  const [drawer, open] = useState(false)
  const [phone, setPhone] = useState(() => window.matchMedia(mobile).matches)
  const dock = useRef<HTMLElement>(null)
  const [brand, setBrand] = useState<HTMLElement | null>(null)

  useLayoutEffect(() => {
    const media = window.matchMedia(mobile)
    function resize() {
      setPhone(media.matches)
      if (!media.matches) open(false)
    }
    media.addEventListener('change', resize)
    return () => media.removeEventListener('change', resize)
  }, [])

  useEffect(() => {
    if (!phone) return
    const viewport = window.visualViewport
    const app = dock.current?.closest<HTMLElement>('.app')
    if (!viewport || !app) return
    let frame = 0
    function measure() {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        if (!viewport || !app || viewport.scale !== 1) return
        // The keyboard overlays 100dvh on iOS. Limit sheets to the visible window
        // while preserving the current scroll position and native pinch-to-zoom.
        const keyboard = window.innerHeight - viewport.height > 100
        app.style.setProperty('--phone-height', keyboard ? viewport.height + 'px' : '100dvh')
        app.style.setProperty('--phone-offset', keyboard ? viewport.offsetTop + 'px' : '0px')
        app.classList.toggle('phoneTyping', keyboard)
        const active = document.activeElement
        if (keyboard && active instanceof HTMLElement && active.closest('.editBody, .bulk, .content')) {
          const region = active.closest('.editBody, .bulk, .content')!.getBoundingClientRect()
          const box = active.getBoundingClientRect()
          if (box.bottom > region.bottom || box.top < region.top)
            active.scrollIntoView({ block: 'nearest', inline: 'nearest' })
        }
      })
    }
    measure()
    viewport.addEventListener('resize', measure)
    viewport.addEventListener('scroll', measure)
    document.addEventListener('focusin', measure)
    return () => {
      cancelAnimationFrame(frame)
      viewport.removeEventListener('resize', measure)
      viewport.removeEventListener('scroll', measure)
      document.removeEventListener('focusin', measure)
      app.classList.remove('phoneTyping')
      app.style.removeProperty('--phone-height')
      app.style.removeProperty('--phone-offset')
    }
  }, [phone])

  useLayoutEffect(() => {
    if (!phone) return
    const content = dock.current?.closest('.app')?.querySelector('.content')
    if (!content) return
    content.scrollTop = 0
    const week = content.querySelector<HTMLElement>('.weekGrid')
    const current = week?.querySelector<HTMLElement>('.current')
    if (week && current) week.scrollLeft = current.offsetLeft - week.offsetLeft
  }, [phone, page, span, date])

  useLayoutEffect(() => {
    if (!phone || !drawer) return
    const app = dock.current?.closest('.app')
    const side = app?.querySelector<HTMLElement>('.side')
    const workspace = app?.querySelector<HTMLElement>('.workspace')
    if (!side || !workspace) return
    setBrand(side.querySelector<HTMLElement>('.brand'))
    function closeOnChoice(e: MouseEvent) {
      if (e.target instanceof Element && e.target.closest('button')) open(false)
    }
    function closeOnEscape(e: KeyboardEvent) {
      if (e.key === 'Escape') open(false)
    }
    workspace.inert = true
    side.addEventListener('click', closeOnChoice)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      workspace.inert = false
      side.removeEventListener('click', closeOnChoice)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [drawer, phone])

  if (!phone) return null
  const day = page === 'plan' && span === 'day' && date === today()
  const calendar = page === 'plan' && !day
  const active = (yes: boolean) => (yes && !drawer ? 'page' : undefined)
  return (
    <>
      {drawer && (
        <>
          <button className="mobileCurtain" aria-label="收起菜单" onClick={() => open(false)} />
          {brand &&
            createPortal(
              <button className="icon" aria-label="关闭菜单" onClick={() => open(false)}>
                <X />
              </button>,
              brand,
            )}
        </>
      )}
      <nav ref={dock} className="mobileDock" aria-label="底部导航">
        <button aria-current={active(day)} onClick={() => see('plan')}>
          <CalendarCheck2 />
          今天
        </button>
        <button aria-current={active(calendar)} onClick={() => go('month', date)}>
          <CalendarDays />
          日历
        </button>
        <button
          className="phoneAdd"
          aria-label={page === 'habits' ? '新建习惯' : '新建计划'}
          onClick={() => add()}
        >
          <Plus />
        </button>
        {teams ? (
          <button onClick={teams}>
            <Users />
            团队
          </button>
        ) : (
          <button aria-current={active(page === 'tree')} onClick={() => see('tree')}>
            <Network />
            目标
          </button>
        )}
        <button
          aria-current={drawer || (!day && !calendar && page !== 'tree') ? 'page' : undefined}
          aria-expanded={drawer}
          onClick={() => {
            revealSide()
            open(true)
          }}
        >
          <UserRound />
          我的
        </button>
      </nav>
    </>
  )
}
