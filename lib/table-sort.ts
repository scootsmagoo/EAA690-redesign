/**
 * Client-side column sorting for the admin tables (users, registrations, payments).
 * The lists are small (a few hundred rows at most), so sorting what's already loaded
 * is instant and needs no API changes.
 */

export type SortDirection = 'asc' | 'desc'

export type SortValue = string | number | null | undefined

export type SortKind = 'text' | 'date' | 'number' | 'rank'

export interface SortColumn<T> {
  /** Shown in column headers and in the phone "Sort by" menu. */
  label: string
  kind: SortKind
  /** The value to sort on. Dates as epoch ms, ranks as small integers. Blank → null. */
  value: (row: T) => SortValue
  /** Direction used the first time the column is picked. Dates default to newest first. */
  defaultDirection?: SortDirection
  /** Menu wording for each direction, e.g. { asc: 'Admins first', desc: 'Members first' }. */
  directionLabels?: { asc: string; desc: string }
}

export type SortColumns<T, K extends string> = Record<K, SortColumn<T>>

export interface SortState<K extends string> {
  key: K
  direction: SortDirection
}

const collator = new Intl.Collator('en', { sensitivity: 'base', numeric: true })

function isBlank(v: SortValue): v is null | undefined | '' {
  return v === null || v === undefined || (typeof v === 'string' && v.trim() === '')
}

/** Compare two values ascending. Blank values are handled by the caller. */
function compareValues(a: string | number, b: string | number): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b
  return collator.compare(String(a), String(b))
}

/**
 * Returns a new sorted array. Blank values always go last whichever way the column
 * is sorted, ties fall back to `tieBreak` (ascending), then to the original order.
 */
export function sortRows<T, K extends string>(
  rows: readonly T[],
  columns: SortColumns<T, K>,
  sort: SortState<K>,
  tieBreak?: (row: T) => SortValue
): T[] {
  const column = columns[sort.key]
  if (!column) return [...rows]
  const sign = sort.direction === 'asc' ? 1 : -1
  return rows
    .map((row, index) => ({ row, index, value: column.value(row) }))
    .sort((x, y) => {
      const xBlank = isBlank(x.value)
      const yBlank = isBlank(y.value)
      if (xBlank !== yBlank) return xBlank ? 1 : -1
      if (!xBlank && !yBlank) {
        const c = compareValues(x.value as string | number, y.value as string | number)
        if (c !== 0) return c * sign
      }
      if (tieBreak) {
        const a = tieBreak(x.row)
        const b = tieBreak(y.row)
        if (!isBlank(a) && !isBlank(b)) {
          const c = compareValues(a as string | number, b as string | number)
          if (c !== 0) return c
        }
      }
      return x.index - y.index
    })
    .map((entry) => entry.row)
}

export function defaultDirectionFor<T>(column: SortColumn<T>): SortDirection {
  return column.defaultDirection ?? (column.kind === 'date' ? 'desc' : 'asc')
}

/** Clicking the active column flips it; clicking another starts at that column's default. */
export function nextSort<T, K extends string>(
  current: SortState<K>,
  key: K,
  columns: SortColumns<T, K>
): SortState<K> {
  if (current.key === key) {
    return { key, direction: current.direction === 'asc' ? 'desc' : 'asc' }
  }
  return { key, direction: defaultDirectionFor(columns[key]) }
}

/** Plain-words label for one direction of a column, e.g. "Name (A–Z)" or "Joined (newest first)". */
export function directionLabel<T>(column: SortColumn<T>, direction: SortDirection): string {
  if (column.directionLabels) return column.directionLabels[direction]
  switch (column.kind) {
    case 'date':
      return direction === 'desc' ? 'newest first' : 'oldest first'
    case 'number':
      return direction === 'desc' ? 'highest first' : 'lowest first'
    case 'rank':
      return direction === 'asc' ? 'first to last' : 'last to first'
    default:
      return direction === 'asc' ? 'A–Z' : 'Z–A'
  }
}

/** Epoch ms for an ISO date string, or null when missing/invalid. */
export function dateValue(iso: string | null | undefined): number | null {
  if (!iso) return null
  const ms = Date.parse(iso)
  return Number.isNaN(ms) ? null : ms
}
