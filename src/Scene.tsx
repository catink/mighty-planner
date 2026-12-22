import type { Slot } from './types'
export function Scene({ slot: s }: { slot: Slot }) {
  const am = s === 'morning',
    night = s === 'evening'
  const colors = am
    ? ['#ffdfaa', '#fff3d7', '#ffd288', '#ffb476', '#f38e5e', '#de7654']
    : night
      ? ['#8689e2', '#e9d8ff', '#bbb3f3', '#9697e8', '#7476ce', '#5058af']
      : ['#94d9ff', '#e0f5ff', '#91ceed', '#65bbdf', '#42a6cd', '#2683b7']
  const [sky, light, c, d, e, f] = colors
  return (
    <svg
      className="scene"
      viewBox="0 0 252 105"
      fill="none"
      aria-hidden="true"
      preserveAspectRatio="xMaxYMax slice"
    >
      <defs>
        <linearGradient id={s + 'sky'} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor={sky} />
          <stop offset=".78" stopColor={light} />
        </linearGradient>
        <linearGradient id={s + 'land'} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor={d} />
          <stop offset="1" stopColor={c} />
        </linearGradient>
        <linearGradient id={s + 'fade'}>
          <stop stopColor="white" stopOpacity="0" />
          <stop offset=".55" stopColor="white" />
        </linearGradient>
        <mask id={s + 'mask'}>
          <rect width="252" height="105" fill={'url(#' + s + 'fade)'} />
        </mask>
        <g id={s + 'pine'} fill={f}>
          <path d="M0 0 -4 11 -2 10 -6 18 -3 17 -8 26 8 26 3 17 6 18 2 10 4 11Z" />
          <path d="M-1 24h2v10h-2z" />
        </g>
      </defs>
      <g mask={'url(#' + s + 'mask)'}>
        <path d="M0 0h252v105H0z" fill={'url(#' + s + 'sky)'} />
        {night ? (
          <>
            <circle cx="167" cy="39" r="28" fill="#fff" opacity=".08" />
            <path d="M171 20a18 18 0 1 0 14 26 19 19 0 0 1-14-26" fill="#fff4cb" />
            {[
              [120, 24],
              [212, 19],
              [238, 32],
              [141, 48],
              [190, 12],
              [94, 36],
              [193, 60],
              [202, 34],
              [134, 10],
              [225, 51],
            ].map(([x, y], i) => (
              <path
                key={x}
                fill="#fff"
                transform={'translate(' + x + ' ' + y + ') scale(' + (i % 3 ? 0.45 : 1) + ')'}
                d="M0 -4 1 -1 3.5 0 1 1 0 4 -1 1 -3.5 0 -1 -1Z"
              />
            ))}
          </>
        ) : (
          <>
            <circle cx={am ? 161 : 187} cy={am ? 54 : 33} r="30" fill="#fff" opacity=".18" />
            <circle
              cx={am ? 161 : 187}
              cy={am ? 54 : 33}
              r={am ? 22 : 17}
              fill={am ? '#ffab43' : '#fff2a0'}
            />
            <path
              d="M73 47h60c0-5-6-9-13-7-3-16-24-16-29-2-7-4-16 2-18 9ZM181 51h83V32c-10-1-15 3-18 8-8-14-25-13-31 3-6-4-14-1-15 4-9-2-14 0-19 4Z"
              fill="white"
              opacity=".74"
            />
            <path
              d="M140 23q4 0 6 4 1-4 6-5M125 29q3 0 5 3 2-3 5-3"
              stroke={am ? '#c17b4a' : '#497da9'}
              strokeWidth="1.4"
              strokeLinecap="round"
            />
          </>
        )}
        {am ? (
          <>
            <path fill={c} d="M0 44Q66 36 123 61T252 54V105H0Z" />
            <path fill={d} d="M48 79Q80 48 134 63T252 45V105H48Z" />
            <path fill="#ffe2a9" d="M72 76H252v29H72z" />
            <path
              d="M143 81h25m-11 5h21m-59 3h23m27 5h19"
              stroke="#fff3c5"
              strokeWidth="2"
              strokeLinecap="round"
            />
            <path d="M255 54q-39 5-67 23l67 3ZM0 68Q96 63 158 105H0Z" fill={e} />
          </>
        ) : (
          <>
            <path fill={c} d="M20 73 87 42 129 73 152 54 210 81 236 52 259 60V105H20Z" />
            <path
              fill={'url(#' + s + 'land)'}
              d="M0 78 79 60 119 75 140 64 169 77 204 48 254 74V105H0Z"
            />
            <path fill={e} d="M35 89 100 66 121 77 144 73 198 95 229 69 256 65V105H35Z" />
            <path d="M20 105Q80 83 142 88T252 74V105Z" fill={night ? '#aaa6ef' : '#98def7'} />
            <path
              d="M120 93h55m6 6h19m-91 1h41"
              stroke={light}
              opacity=".8"
              strokeLinecap="round"
              strokeWidth="1.5"
            />
          </>
        )}
        <path d="M0 101Q82 77 140 105H0ZM170 105Q201 85 258 77V105Z" fill={f} />
        {[
          [242, 46, 1.53],
          [228, 62, 1],
          [218, 75, 0.7],
          [235, 72, 0.87],
          [99, 70, 0.79],
          [113, 78, 0.55],
          [202, 84, 0.54],
        ].map(([x, y, z]) => (
          <use
            key={x}
            href={'#' + s + 'pine'}
            transform={'translate(' + x + ' ' + y + ') scale(' + z + ')'}
          />
        ))}
      </g>
    </svg>
  )
}
