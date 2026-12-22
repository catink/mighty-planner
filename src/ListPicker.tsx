import { ChevronDown, List } from 'lucide-react'
import type { CSSProperties } from 'react'
import type { Data } from './types'

// Keep a real select for native iPhone, Android and keyboard interaction. Its visible
// caption can stay compact even when one of the other lists has a very long name.
export function ListPicker({
  lists,
  label,
  value,
  onChange,
  empty = '清单',
}: {
  lists: Data['lists']
  label: string
  value: string
  onChange: (id: string) => void
  empty?: string
}) {
  const selected = lists.find((l) => l.id === value)
  return (
    <label className="listPicker" title={selected?.name || '选择所属清单'}>
      <span
        aria-hidden="true"
        className="listCaption"
        style={selected ? ({ '--list-color': selected.color } as CSSProperties) : undefined}
      >
        {selected ? <i /> : <List />}
        <span>{selected?.name || empty}</span>
        <ChevronDown />
      </span>
      <select aria-label={label} value={selected?.id || ''} onChange={(e) => onChange(e.target.value)}>
        <option value="">无清单</option>
        {lists.map((list) => (
          <option key={list.id} value={list.id}>
            {list.name}
          </option>
        ))}
      </select>
    </label>
  )
}
