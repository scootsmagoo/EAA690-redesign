'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import AdminGuard from '@/components/AdminGuard'
import { SortableTh, SortSelect, useTableSort } from '@/components/admin/TableSort'
import { dateValue, type SortColumns } from '@/lib/table-sort'

type ApprovalStatus = 'pending' | 'approved' | 'rejected'

type RegistrationUser = {
  id: string
  name: string | null
  email: string
  role: string | null
  approvalStatus: ApprovalStatus
  approvedAt: string | null
  approvedBy: string | null
  rejectedAt: string | null
  rejectionReason: string | null
  createdAt: string | null
  emailVerified: boolean
  roster: { memberType: string | null; expiresOn: string | null; current: boolean } | null
}

type RosterSummary = {
  entryCount: number
  importedAt: string | null
  graceDays: number
}

type ImportResult = {
  imported: number
  skippedNoEmail: number
  current: number
  approvedNow: number
}

type RegistrationSortKey = 'name' | 'email' | 'status' | 'joined' | 'reviewed'

/** Same order the API returns: pending, then rejected, then approved. */
const STATUS_RANK: Record<ApprovalStatus, number> = { pending: 0, rejected: 1, approved: 2 }

const REGISTRATION_SORT_COLUMNS: SortColumns<RegistrationUser, RegistrationSortKey> = {
  name: { label: 'Name', kind: 'text', value: (u) => u.name },
  email: { label: 'Email', kind: 'text', value: (u) => u.email },
  status: {
    label: 'Status',
    kind: 'rank',
    value: (u) => STATUS_RANK[u.approvalStatus],
    directionLabels: { asc: 'pending first', desc: 'approved first' },
  },
  joined: { label: 'Joined', kind: 'date', value: (u) => dateValue(u.createdAt) },
  reviewed: {
    label: 'Reviewed',
    kind: 'date',
    value: (u) => dateValue(u.approvedAt ?? u.rejectedAt),
  },
}

/** Must match ROSTER_APPROVER in lib/roster-auto-approval.ts. */
const ROSTER_APPROVER = 'member-roster'

/** Why a pending account hasn't been approved automatically, in plain words. */
function pendingHint(user: RegistrationUser): string {
  if (!user.roster) {
    return 'Not on the roster. Family members often sign up with their own email, which the roster doesn’t list. Check by name.'
  }
  if (!user.roster.current) {
    if (user.roster.memberType?.trim().toLowerCase() === 'non-member') {
      return 'Listed on the roster as a non-member, so not approved automatically.'
    }
    return user.roster.expiresOn
      ? `On the roster, but the membership expired ${user.roster.expiresOn}.`
      : 'On the roster, but with no expiration date.'
  }
  if (!user.emailVerified) {
    return 'On the roster. Approves automatically once they confirm their email.'
  }
  return 'On the roster and verified.'
}

function RosterPanel({ onImported }: { onImported: () => void }) {
  const [summary, setSummary] = useState<RosterSummary | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<ImportResult | null>(null)
  const [error, setError] = useState('')
  const [inputKey, setInputKey] = useState(0)

  const loadSummary = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/roster', { cache: 'no-store' })
      const data = await res.json()
      if (res.ok) setSummary(data)
    } catch {
      /* summary is informational only */
    }
  }, [])

  useEffect(() => { loadSummary() }, [loadSummary])

  async function upload() {
    if (!file) return
    setBusy(true)
    setError('')
    setResult(null)
    try {
      const body = new FormData()
      body.append('file', file)
      const res = await fetch('/api/admin/roster', { method: 'POST', body })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Upload failed')
      setResult(data)
      setFile(null)
      setInputKey((k) => k + 1)
      loadSummary()
      onImported()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="bg-white border border-gray-200 rounded-lg p-5 mb-6" aria-labelledby="roster-heading">
      <h2 id="roster-heading" className="text-lg font-semibold text-eaa-blue">Member roster</h2>
      <p className="text-sm text-gray-600 mt-1">
        {summary?.importedAt
          ? `${summary.entryCount} member emails, last updated ${new Date(summary.importedAt).toLocaleString()}.`
          : 'No roster uploaded yet.'}{' '}
        When someone signs up and confirms an email that matches a current membership (or one that
        expired less than {summary?.graceDays ?? 90} days ago), their account is approved
        automatically. Everyone else waits here for review.
      </p>
      <p className="text-sm text-gray-600 mt-2">
        To update it, export the member list from the EAA chapter roster site (Search Members →
        export) and upload that file. Only names, emails, member type, EAA number and expiration
        are kept; the file itself isn’t stored.
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <label htmlFor="roster-file" className="sr-only">Roster export file</label>
        <input
          key={inputKey}
          id="roster-file"
          type="file"
          accept=".xls,.html,.htm,text/html,application/vnd.ms-excel"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          className="text-sm max-w-full"
        />
        <button
          onClick={upload}
          disabled={!file || busy}
          className="px-4 py-2 text-sm rounded-md bg-eaa-blue text-white hover:bg-eaa-light-blue disabled:opacity-50"
        >
          {busy ? 'Uploading…' : 'Upload roster'}
        </button>
      </div>
      {result && (
        <p role="status" className="mt-3 text-sm text-green-800 bg-green-50 border border-green-200 rounded-md px-3 py-2">
          Imported {result.imported} member emails ({result.current} current).
          {result.skippedNoEmail > 0 && ` ${result.skippedNoEmail} rows had no email and were skipped.`}
          {result.approvedNow > 0 && ` ${result.approvedNow} pending account${result.approvedNow === 1 ? ' was' : 's were'} approved automatically.`}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-800 bg-red-50 border border-red-200 rounded-md px-3 py-2">
          {error}
        </p>
      )}
    </section>
  )
}

const STATUS_LABELS: Record<ApprovalStatus, string> = {
  pending: 'Pending review',
  approved: 'Approved',
  rejected: 'Rejected',
}

const STATUS_BADGES: Record<ApprovalStatus, string> = {
  pending: 'bg-yellow-100 text-yellow-900',
  approved: 'bg-green-100 text-green-800',
  rejected: 'bg-red-100 text-red-800',
}

function StatusBadge({ status }: { status: ApprovalStatus }) {
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${STATUS_BADGES[status]}`}>
      {STATUS_LABELS[status]}
    </span>
  )
}

function formatDate(value: string | null) {
  return value ? new Date(value).toLocaleDateString() : '—'
}

/** Why it's pending / how it was approved / why it was rejected. */
function StatusNotes({ user }: { user: RegistrationUser }) {
  return (
    <>
      {user.approvalStatus === 'pending' && (
        <p className="text-xs text-gray-600 mt-2 max-w-xs">{pendingHint(user)}</p>
      )}
      {user.approvalStatus === 'approved' && user.approvedBy === ROSTER_APPROVER && (
        <p className="text-xs text-gray-500 mt-2">Approved automatically (on roster)</p>
      )}
      {user.rejectionReason && (
        <p className="text-xs text-gray-500 mt-2 max-w-xs wrap-break-word">{user.rejectionReason}</p>
      )}
    </>
  )
}

function DateLines({ user }: { user: RegistrationUser }) {
  return (
    <>
      <div>Joined: {formatDate(user.createdAt)}</div>
      {user.approvedAt && <div>Approved: {formatDate(user.approvedAt)}</div>}
      {user.rejectedAt && <div>Rejected: {formatDate(user.rejectedAt)}</div>}
    </>
  )
}

/** Reason box + Approve/Reject for pending accounts; re-approve for rejected ones. */
function ReviewActions({
  user,
  isUpdating,
  reason,
  onReasonChange,
  onUpdate,
  textareaClassName = '',
}: {
  user: RegistrationUser
  isUpdating: boolean
  reason: string
  onReasonChange: (value: string) => void
  onUpdate: (status: 'approved' | 'rejected') => void
  textareaClassName?: string
}) {
  const approveButton = (
    <button
      disabled={isUpdating}
      onClick={() => onUpdate('approved')}
      className="px-3 py-1 text-xs rounded-sm border border-green-600 text-green-700 hover:bg-green-600 hover:text-white disabled:opacity-50"
    >
      {isUpdating ? '…' : 'Approve'}
    </button>
  )

  if (user.approvalStatus !== 'pending') {
    return (
      <div className="flex gap-2 flex-wrap">
        {user.approvalStatus === 'rejected' && approveButton}
        <span className="text-xs text-gray-400 italic">No pending action</span>
      </div>
    )
  }

  return (
    <div className="space-y-2">
      <textarea
        value={reason}
        onChange={(e) => onReasonChange(e.target.value)}
        rows={2}
        maxLength={500}
        placeholder="Optional rejection reason"
        aria-label={`Optional rejection reason for ${user.email}`}
        className={`w-full text-xs border border-gray-300 rounded-md px-2 py-1 focus:outline-hidden focus:ring-eaa-blue focus:border-eaa-blue ${textareaClassName}`}
      />
      <div className="flex gap-2 flex-wrap">
        {approveButton}
        <button
          disabled={isUpdating}
          onClick={() => onUpdate('rejected')}
          className="px-3 py-1 text-xs rounded-sm border border-red-600 text-red-700 hover:bg-red-600 hover:text-white disabled:opacity-50"
        >
          {isUpdating ? '…' : 'Reject'}
        </button>
      </div>
    </div>
  )
}

function RegistrationsInner() {
  const [users, setUsers] = useState<RegistrationUser[]>([])
  const [filter, setFilter] = useState<ApprovalStatus | 'all'>('pending')
  const [loading, setLoading] = useState(true)
  const [updating, setUpdating] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [toast, setToast] = useState('')
  const [reasons, setReasons] = useState<Record<string, string>>({})

  const fetchUsers = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const query = filter === 'all' ? '' : `?status=${filter}`
      const res = await fetch(`/api/admin/registrations${query}`)
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to load registrations')
      setUsers(data.users)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error')
    } finally {
      setLoading(false)
    }
  }, [filter])

  useEffect(() => { fetchUsers() }, [fetchUsers])

  // Default matches the API's order (pending first, newest first within each status).
  const { sorted, sort, setSort, toggle } = useTableSort(
    users,
    REGISTRATION_SORT_COLUMNS,
    { key: 'status', direction: 'asc' }
  )

  const counts = useMemo(() => {
    return users.reduce(
      (acc, user) => {
        acc[user.approvalStatus] += 1
        return acc
      },
      { pending: 0, approved: 0, rejected: 0 } as Record<ApprovalStatus, number>
    )
  }, [users])

  async function updateStatus(user: RegistrationUser, status: 'approved' | 'rejected') {
    setUpdating(user.id)
    setToast('')
    try {
      const res = await fetch('/api/admin/registrations', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: user.id,
          status,
          reason: status === 'rejected' ? reasons[user.id] : undefined,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to update registration')
      setUsers((prev) => {
        if (filter !== 'all') return prev.filter((u) => u.id !== user.id)
        return prev.map((u) => u.id === user.id ? data.user : u)
      })
      setReasons((prev) => ({ ...prev, [user.id]: '' }))
      setToast(`${user.email} ${status === 'approved' ? 'approved' : 'rejected'}.`)
      setTimeout(() => setToast(''), 3000)
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Update failed')
      setTimeout(() => setToast(''), 4000)
    } finally {
      setUpdating(null)
    }
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
        <div>
          <Link href="/admin" className="text-sm text-eaa-light-blue hover:underline mb-2 block">
            ← Back to Dashboard
          </Link>
          <h1 className="text-3xl font-bold text-eaa-blue">Registration Review</h1>
          <p className="text-gray-600 mt-1">Approve website account access for confirmed EAA 690 members.</p>
        </div>
        <button
          onClick={fetchUsers}
          className="self-start sm:self-auto px-4 py-2 text-sm border border-gray-300 rounded-md hover:bg-gray-50 transition-colors"
        >
          Refresh
        </button>
      </div>

      <div className="bg-blue-50 border border-blue-100 rounded-lg p-4 mb-6 text-sm text-blue-950">
        New signups can create credentials, but member-only pages stay locked until their account is
        approved, either automatically from the member roster below or by an admin here.
      </div>

      <RosterPanel onImported={fetchUsers} />

      <div className="flex flex-wrap gap-2 mb-6">
        {(['pending', 'approved', 'rejected', 'all'] as const).map((status) => (
          <button
            key={status}
            onClick={() => setFilter(status)}
            className={`px-3 py-1.5 rounded-md text-sm border transition-colors ${
              filter === status
                ? 'bg-eaa-blue text-white border-eaa-blue'
                : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
            }`}
          >
            {status === 'all' ? 'All' : STATUS_LABELS[status]}
            {status !== 'all' && filter === 'all' ? ` (${counts[status]})` : ''}
          </button>
        ))}
      </div>

      {toast && (
        <div className="mb-4 px-4 py-3 rounded-md bg-green-50 border border-green-200 text-sm text-green-800">
          {toast}
        </div>
      )}

      {error && (
        <div className="mb-4 px-4 py-3 rounded-md bg-red-50 border border-red-200 text-sm text-red-800">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-eaa-blue" />
        </div>
      ) : users.length === 0 ? (
        <div className="bg-white rounded-lg border border-gray-200 text-center py-12 text-gray-500 text-sm">
          No registrations found.
        </div>
      ) : (
        <>
          <SortSelect
            id="registrations-sort"
            columns={REGISTRATION_SORT_COLUMNS}
            sort={sort}
            onChange={setSort}
            className="lg:hidden mb-3"
          />
          {/* Phones and tablets: one card per account. The four-column table needs ~800px, so it shows from lg up. */}
          <ul className="lg:hidden space-y-3" aria-label="Registrations">
            {sorted.map((user) => (
              <li key={user.id} className="bg-white rounded-lg shadow-xs border border-gray-200 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-gray-900 wrap-break-word">{user.name || '—'}</div>
                    <div className="text-xs text-gray-500 wrap-break-word">{user.email}</div>
                    {user.role && <div className="text-xs text-gray-400 mt-1">Role: {user.role}</div>}
                  </div>
                  <div className="shrink-0">
                    <StatusBadge status={user.approvalStatus} />
                  </div>
                </div>
                <StatusNotes user={user} />
                <div className="mt-2 text-xs text-gray-500 flex flex-wrap gap-x-4">
                  <DateLines user={user} />
                </div>
                <div className="mt-3">
                  <ReviewActions
                    user={user}
                    isUpdating={updating === user.id}
                    reason={reasons[user.id] ?? ''}
                    onReasonChange={(value) => setReasons((prev) => ({ ...prev, [user.id]: value }))}
                    onUpdate={(status) => updateStatus(user, status)}
                  />
                </div>
              </li>
            ))}
          </ul>
          <div className="hidden lg:block bg-white rounded-lg shadow-xs border border-gray-200 overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <SortableTh columns={REGISTRATION_SORT_COLUMNS} keys={['name', 'email']} sort={sort} onSort={toggle} className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider" />
                  <SortableTh columns={REGISTRATION_SORT_COLUMNS} keys={['status']} sort={sort} onSort={toggle} className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider" />
                  <SortableTh columns={REGISTRATION_SORT_COLUMNS} keys={['joined', 'reviewed']} sort={sort} onSort={toggle} className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider" />
                  <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Review
                  </th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {sorted.map((user) => (
                  <tr key={user.id}>
                    <td className="px-6 py-4">
                      <div className="text-sm font-medium text-gray-900">{user.name || '—'}</div>
                      <div className="text-xs text-gray-500">{user.email}</div>
                      {user.role && <div className="text-xs text-gray-400 mt-1">Role: {user.role}</div>}
                    </td>
                    <td className="px-6 py-4">
                      <StatusBadge status={user.approvalStatus} />
                      <StatusNotes user={user} />
                    </td>
                    <td className="px-6 py-4 text-xs text-gray-500">
                      <DateLines user={user} />
                    </td>
                    <td className="px-6 py-4">
                      <ReviewActions
                        user={user}
                        isUpdating={updating === user.id}
                        reason={reasons[user.id] ?? ''}
                        onReasonChange={(value) => setReasons((prev) => ({ ...prev, [user.id]: value }))}
                        onUpdate={(status) => updateStatus(user, status)}
                        textareaClassName="min-w-56"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}

export default function RegistrationsPage() {
  return (
    <AdminGuard>
      <RegistrationsInner />
    </AdminGuard>
  )
}
