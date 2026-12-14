import { describe, expect, it } from 'vitest'
import {
  dateValue,
  directionLabel,
  nextSort,
  sortRows,
  type SortColumns,
} from '@/lib/table-sort'

type Row = { name: string | null; role: 'admin' | 'editor' | 'user'; joined: string | null; amount: number }

const RANK = { admin: 0, editor: 1, user: 2 }

const columns: SortColumns<Row, 'name' | 'role' | 'joined' | 'amount'> = {
  name: { label: 'Name', kind: 'text', value: (r) => r.name },
  role: {
    label: 'Role',
    kind: 'rank',
    value: (r) => RANK[r.role],
    directionLabels: { asc: 'admins first', desc: 'members first' },
  },
  joined: { label: 'Joined', kind: 'date', value: (r) => dateValue(r.joined) },
  amount: { label: 'Amount', kind: 'number', value: (r) => r.amount },
}

const rows: Row[] = [
  { name: 'bob', role: 'user', joined: '2026-03-01T00:00:00Z', amount: 40 },
  { name: 'Alice', role: 'admin', joined: '2026-01-15T00:00:00Z', amount: 100 },
  { name: null, role: 'editor', joined: null, amount: 9 },
  { name: 'Carol', role: 'user', joined: '2026-02-10T00:00:00Z', amount: 40 },
  { name: '  ', role: 'user', joined: '2026-04-01T00:00:00Z', amount: 0 },
]

const names = (rs: Row[]) => rs.map((r) => r.name)

describe('sortRows', () => {
  it('sorts text A–Z ignoring case, with blank names last', () => {
    expect(names(sortRows(rows, columns, { key: 'name', direction: 'asc' }))).toEqual([
      'Alice',
      'bob',
      'Carol',
      null,
      '  ',
    ])
  })

  it('keeps blanks last when sorting Z–A too', () => {
    expect(names(sortRows(rows, columns, { key: 'name', direction: 'desc' }))).toEqual([
      'Carol',
      'bob',
      'Alice',
      null,
      '  ',
    ])
  })

  it('sorts dates newest first, missing dates last', () => {
    expect(names(sortRows(rows, columns, { key: 'joined', direction: 'desc' }))).toEqual([
      '  ',
      'bob',
      'Carol',
      'Alice',
      null,
    ])
  })

  it('sorts numbers numerically, not as text', () => {
    expect(sortRows(rows, columns, { key: 'amount', direction: 'asc' }).map((r) => r.amount)).toEqual([
      0, 9, 40, 40, 100,
    ])
  })

  it('sorts ranks by their order and breaks ties with tieBreak', () => {
    const sorted = sortRows(rows, columns, { key: 'role', direction: 'asc' }, (r) => r.name)
    expect(sorted.map((r) => r.role)).toEqual(['admin', 'editor', 'user', 'user', 'user'])
    // The three members: by name, blank name last.
    expect(names(sorted.slice(2))).toEqual(['bob', 'Carol', '  '])
  })

  it('keeps the original order for ties when there is no tieBreak', () => {
    const sorted = sortRows(rows, columns, { key: 'amount', direction: 'asc' })
    expect(names(sorted.filter((r) => r.amount === 40))).toEqual(['bob', 'Carol'])
  })

  it('sorts numbers embedded in text naturally', () => {
    const items = [{ name: 'Item 10' }, { name: 'Item 2' }]
    const cols: SortColumns<{ name: string }, 'name'> = { name: { label: 'Name', kind: 'text', value: (r) => r.name } }
    expect(sortRows(items, cols, { key: 'name', direction: 'asc' }).map((r) => r.name)).toEqual(['Item 2', 'Item 10'])
  })

  it('does not change the input array', () => {
    const copy = [...rows]
    sortRows(rows, columns, { key: 'name', direction: 'asc' })
    expect(rows).toEqual(copy)
  })
})

describe('nextSort', () => {
  it('flips direction when the active column is clicked again', () => {
    expect(nextSort({ key: 'name', direction: 'asc' }, 'name', columns)).toEqual({ key: 'name', direction: 'desc' })
  })

  it('starts text at A–Z and dates at newest first', () => {
    expect(nextSort({ key: 'joined', direction: 'desc' }, 'name', columns)).toEqual({ key: 'name', direction: 'asc' })
    expect(nextSort({ key: 'name', direction: 'asc' }, 'joined', columns)).toEqual({ key: 'joined', direction: 'desc' })
  })
})

describe('directionLabel', () => {
  it('describes each kind in plain words', () => {
    expect(directionLabel(columns.name, 'asc')).toBe('A–Z')
    expect(directionLabel(columns.joined, 'desc')).toBe('newest first')
    expect(directionLabel(columns.amount, 'desc')).toBe('highest first')
    expect(directionLabel(columns.role, 'desc')).toBe('members first')
  })
})

describe('dateValue', () => {
  it('returns null for missing or invalid dates', () => {
    expect(dateValue(null)).toBeNull()
    expect(dateValue('not a date')).toBeNull()
    expect(dateValue('2026-01-01T00:00:00Z')).toBe(Date.UTC(2026, 0, 1))
  })
})
