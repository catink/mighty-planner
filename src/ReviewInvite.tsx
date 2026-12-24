import './review-invite.css'
import { Sparkles } from 'lucide-react'
import { muteReviewInvite, reviewInviteWindow } from './reviewInviteWindow'
import type { Data } from './types'

type Props = {
  data: Data
  today: string
  commit: (next: Data) => void
  open: (span: 'year', date: string) => void
}

export function ReviewInvite({ data, today, commit, open }: Props) {
  const offer = reviewInviteWindow(today, data.reviews)
  if (!offer) return null
  const { year, end, lastDay } = offer
  function respond(choice: 'year' | 'later' | 'dismiss') {
    commit(muteReviewInvite(data, choice === 'later' ? today : lastDay))
    if (choice === 'year') open('year', end)
  }
  return (
    <aside className="reviewInvite" aria-label="年度回顾邀请">
      <div className="reviewInviteTitle">
        <Sparkles />
        <strong>{year} 年，哪些时刻值得留住？</strong>
      </div>
      <div className="reviewInviteActions">
        <button className="reviewInviteChoice" onClick={() => respond('year')}>
          查看年度回顾
        </button>
        {today < lastDay && <button onClick={() => respond('later')}>明天再问</button>}
        <button onClick={() => respond('dismiss')}>本次不再提示</button>
      </div>
    </aside>
  )
}
