'use client'

import { useCallback, useMemo, useState, type ReactNode } from 'react'
import {
  defaultDirectionFor,
  directionLabel,
  nextSort,
  sortRows,
  type SortColumns,
  type SortDirection,
  type SortState,
  type SortValue,
} from '@/lib/table-sort'

/**
 * Sort state plus the sorted rows. Define `columns` and `tieBreak` at module scope so
 * they stay stable between renders.
 */
export function useTableSort<T, K extends string>(
  rows: readonly T[],
  columns: SortColumns<T, K>,
  initial: SortState<NoInfer<K>>,
  tieBreak?: (row: T) => SortValue
) {
  const [sort, setSort] = useState<SortState<K>>(initial)
  const sorted = useMemo(() => sortRows(rows, columns, sort, tieBreak), [rows, columns, sort, tieBreak])
  const toggle = useCallback((key: K) => setSort((s) => nextSort(s, key, columns)), [columns])
  return { sorted, sort, setSort, toggle }
}

function SortIcon({ direction }: { direction: SortDirection | null }) {
  if (!direction) {
    return (
      <span aria-hidden="true" className="text-gray-300">
        ↕
      </span>
    )
  }
  return (
    <span aria-hidden="true" className="text-eaa-blue">
      {direction === 'asc' ? '▲' : '▼'}
    </span>
  )
}

/**
 * A `<th>` whose label is a button that sorts the table. Pass several keys when one
 * column shows more than one field (e.g. name and email); each gets its own button.
 */
export function SortableTh<T, K extends string>({
  columns,
  keys,
  sort,
  onSort,
  className,
}: {
  columns: SortColumns<T, K>
  keys: readonly NoInfer<K>[]
  sort: SortState<NoInfer<K>>
  onSort: (key: NoInfer<K>) => void
  className?: string
}) {
  const active = keys.includes(sort.key)
  return (
    <th
      scope="col"
      aria-sort={active ? (sort.direction === 'asc' ? 'ascending' : 'descending') : undefined}
      className={className}
    >
      <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
        {keys.map((key) => {
          const isActive = sort.key === key
          const column = columns[key]
          return (
            <button
              key={key}
              type="button"
              onClick={() => onSort(key)}
              className={`inline-flex items-center gap-1 rounded-sm [font-weight:inherit] [letter-spacing:inherit] [text-transform:inherit] hover:text-eaa-blue focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-eaa-blue ${
                isActive ? 'text-eaa-blue' : ''
              }`}
            >
              {column.label}
              <SortIcon direction={isActive ? sort.direction : null} />
              {isActive && (
                <span className="sr-only">, sorted {directionLabel(column, sort.direction)}</span>
              )}
            </button>
          )
        })}
      </span>
    </th>
  )
}

/** "Sort by" menu for the phone card layouts, which have no column headers to click. */
export function SortSelect<T, K extends string>({
  id,
  columns,
  sort,
  onChange,
  className,
}: {
  id: string
  columns: SortColumns<T, K>
  sort: SortState<NoInfer<K>>
  onChange: (sort: SortState<NoInfer<K>>) => void
  className?: string
}): ReactNode {
  const keys = Object.keys(columns) as K[]
  return (
    <div className={`flex items-center gap-2 ${className ?? ''}`}>
      <label htmlFor={id} className="text-sm text-gray-600 shrink-0">
        Sort by
      </label>
      <select
        id={id}
        value={`${sort.key}:${sort.direction}`}
        onChange={(e) => {
          const [key, direction] = e.target.value.split(':') as [K, SortDirection]
          onChange({ key, direction })
        }}
        className="min-w-0 flex-1 rounded-md border border-gray-300 bg-white px-2 py-1.5 text-sm text-gray-800"
      >
        {keys.flatMap((key) => {
          const column = columns[key]
          const first = defaultDirectionFor(column)
          const second: SortDirection = first === 'asc' ? 'desc' : 'asc'
          return [first, second].map((direction) => (
            <option key={`${key}:${direction}`} value={`${key}:${direction}`}>
              {column.label} ({directionLabel(column, direction)})
            </option>
          ))
        })}
      </select>
    </div>
  )
}
