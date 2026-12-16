'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import AdminGuard from '@/components/AdminGuard'
import { useSession } from '@/lib/better-auth-client'
import Link from 'next/link'
import { SortableTh, SortSelect, useTableSort } from '@/components/admin/TableSort'
import { dateValue, type SortColumns } from '@/lib/table-sort'

type UserRole = 'admin' | 'editor' | 'user'

interface User {
  id: string
  name: string
  email: string
  role: UserRole | null
  emailVerified: boolean
  createdAt: string
}

const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Admin',
  editor: 'Editor',
  user: 'Member',
}

const ROLE_BADGE: Record<UserRole, string> = {
  admin: 'bg-eaa-blue text-white',
  editor: 'bg-purple-100 text-purple-800',
  user: 'bg-gray-100 text-gray-700',
}

const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  admin: 'Full site + admin dashboard access',
  editor: 'Sanity content studio access',
  user: 'Standard member access',
}

type UserSortKey = 'name' | 'email' | 'role' | 'joined'

/** Most access first, so "Role" sorts admins → editors → members. */
const ROLE_RANK: Record<UserRole, number> = { admin: 0, editor: 1, user: 2 }

const USER_SORT_COLUMNS: SortColumns<User, UserSortKey> = {
  name: { label: 'Name', kind: 'text', value: (u) => u.name },
  email: { label: 'Email', kind: 'text', value: (u) => u.email },
  role: {
    label: 'Role',
    kind: 'rank',
    value: (u) => ROLE_RANK[(u.role ?? 'user') as UserRole],
    directionLabels: { asc: 'admins first', desc: 'members first' },
  },
  joined: { label: 'Joined', kind: 'date', value: (u) => dateValue(u.createdAt) },
}

/** Rows that tie (same role, same day) fall back to name, then email. */
const userTieBreak = (u: User) => u.name?.trim() || u.email

function RoleBadge({ role }: { role: UserRole | null }) {
  const r = role ?? 'user'
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${ROLE_BADGE[r as UserRole]}`}>
      {ROLE_LABELS[r as UserRole] ?? r}
    </span>
  )
}

function formatJoined(createdAt: string) {
  return createdAt ? new Date(createdAt).toLocaleDateString() : '—'
}

/** "→ Admin" / "→ Editor" / "→ Member" buttons, minus the user's current role. */
function RoleChangeButtons({
  currentRole,
  disabled,
  onChange,
}: {
  currentRole: UserRole
  disabled: boolean
  onChange: (role: UserRole) => void
}) {
  return (
    <div className="flex gap-2 flex-wrap">
      {(['admin', 'editor', 'user'] as UserRole[])
        .filter((r) => r !== currentRole)
        .map((role) => (
          <button
            key={role}
            disabled={disabled}
            onClick={() => onChange(role)}
            className={`px-3 py-1 text-xs rounded border transition-colors disabled:opacity-50
              ${role === 'admin'
                ? 'border-eaa-blue text-eaa-blue hover:bg-eaa-blue hover:text-white'
                : role === 'editor'
                ? 'border-purple-500 text-purple-600 hover:bg-purple-500 hover:text-white'
                : 'border-gray-400 text-gray-600 hover:bg-gray-200'
              }`}
          >
            {disabled ? '…' : `→ ${ROLE_LABELS[role]}`}
          </button>
        ))}
    </div>
  )
}

/** Shown next to the email when the person never clicked their confirmation link. */
function UnconfirmedTag() {
  return (
    <span
      title="This person never clicked the link in their confirmation email. A mistyped address often looks like this."
      className="ml-2 inline-flex items-center rounded-sm bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-900"
    >
      Unconfirmed
    </span>
  )
}

/**
 * "Delete account" with an inline are-you-sure step. Admin accounts must be changed to
 * another role first (the API enforces this too), and no one can delete themselves.
 */
function DeleteAccountControl({
  user,
  confirming,
  busy,
  onAsk,
  onCancel,
  onConfirm,
}: {
  user: User
  confirming: boolean
  busy: boolean
  onAsk: () => void
  onCancel: () => void
  onConfirm: () => void
}) {
  if (user.role === 'admin') {
    return <p className="mt-2 text-xs text-gray-400">To delete this account, change it to Member first.</p>
  }
  if (!confirming) {
    return (
      <button
        type="button"
        onClick={onAsk}
        className="mt-2 text-xs font-medium text-red-700 hover:text-red-900 hover:underline"
      >
        Delete account
      </button>
    )
  }
  return (
    <div role="group" aria-label="Confirm account deletion" className="mt-2 rounded-md border border-red-200 bg-red-50 p-3">
      <p className="text-xs text-red-900">
        Delete <strong className="font-semibold wrap-break-word">{user.name || user.email}</strong>
        {user.name && <span className="wrap-break-word"> ({user.email})</span>}? They&apos;ll be signed
        out and the account removed. This can&apos;t be undone; payment records in Stripe aren&apos;t affected.
      </p>
      <div className="mt-2 flex gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={onConfirm}
          className="rounded-sm bg-red-700 px-3 py-1 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50"
        >
          {busy ? 'Deleting…' : 'Yes, delete'}
        </button>
        <button
          type="button"
          disabled={busy}
          autoFocus
          onClick={onCancel}
          className="rounded-sm border border-gray-300 bg-white px-3 py-1 text-xs text-gray-700 hover:bg-gray-50 disabled:opacity-50"
        >
          Cancel
        </button>
      </div>
    </div>
  )
}

function UserManagementInner() {
  const { data: session } = useSession()
  const router = useRouter()
  const [users, setUsers] = useState<User[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [updating, setUpdating] = useState<string | null>(null)
  const [toast, setToast] = useState('')
  const [confirmingDelete, setConfirmingDelete] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)

  const fetchUsers = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await fetch('/api/admin/users')
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to load users')
      setUsers(data.users)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unknown error')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { fetchUsers() }, [fetchUsers])

  // Newest accounts first by default (how the list has always opened); any column can re-sort it.
  const { sorted, sort, setSort, toggle } = useTableSort(
    users,
    USER_SORT_COLUMNS,
    { key: 'joined', direction: 'desc' },
    userTieBreak
  )

  async function handleRoleChange(userId: string, newRole: UserRole) {
    setUpdating(userId)
    setToast('')
    try {
      const res = await fetch('/api/admin/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, role: newRole }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to update role')
      setUsers((prev) => prev.map((u) => u.id === userId ? { ...u, role: newRole } : u))
      setToast(`Role updated to ${ROLE_LABELS[newRole]}`)
      setTimeout(() => setToast(''), 3000)
    } catch (e) {
      setToast(e instanceof Error ? e.message : 'Update failed')
      setTimeout(() => setToast(''), 4000)
    } finally {
      setUpdating(null)
    }
  }

  async function handleDelete(user: User) {
    setDeleting(user.id)
    setToast('')
    try {
      const res = await fetch('/api/admin/users', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: user.id }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to delete account')
      setUsers((prev) => prev.filter((u) => u.id !== user.id))
      setConfirmingDelete(null)
      setToast(`Deleted the account for ${user.email}`)
      setTimeout(() => setToast(''), 4000)
    } catch (e) {
      setToast(e instanceof Error ? e.message : 'Delete failed')
      setTimeout(() => setToast(''), 5000)
    } finally {
      setDeleting(null)
    }
  }

  function deleteControl(user: User) {
    return (
      <DeleteAccountControl
        user={user}
        confirming={confirmingDelete === user.id}
        busy={deleting === user.id}
        onAsk={() => setConfirmingDelete(user.id)}
        onCancel={() => setConfirmingDelete(null)}
        onConfirm={() => handleDelete(user)}
      />
    )
  }

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
        <div>
          <Link href="/admin" className="text-sm text-eaa-light-blue hover:underline mb-2 block">
            ← Back to Dashboard
          </Link>
          <h1 className="text-3xl font-bold text-eaa-blue">User Management</h1>
          <p className="text-gray-600 mt-1">Manage user roles and permissions.</p>
        </div>
        <button
          onClick={fetchUsers}
          className="self-start sm:self-auto px-4 py-2 text-sm border border-gray-300 rounded-md hover:bg-gray-50 transition-colors"
        >
          Refresh
        </button>
      </div>

      {/* Role legend */}
      <div className="bg-gray-50 rounded-lg p-4 mb-6 grid grid-cols-1 sm:grid-cols-3 gap-3">
        {(Object.keys(ROLE_LABELS) as UserRole[]).map((role) => (
          <div key={role} className="flex items-start gap-2">
            <RoleBadge role={role} />
            <span className="text-xs text-gray-600">{ROLE_DESCRIPTIONS[role]}</span>
          </div>
        ))}
      </div>

      {/* Toast */}
      {toast && (
        <div className="mb-4 px-4 py-3 rounded-md bg-green-50 border border-green-200 text-sm text-green-800">
          {toast}
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="mb-4 px-4 py-3 rounded-md bg-red-50 border border-red-200 text-sm text-red-800">
          {error}
        </div>
      )}

      {/* Users: cards on phones, table from md up */}
      {loading ? (
        <div className="flex items-center justify-center py-20">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-eaa-blue" />
        </div>
      ) : users.length === 0 ? (
        <div className="bg-white rounded-lg border border-gray-200 text-center py-12 text-gray-500 text-sm">
          No users found.
        </div>
      ) : (
        <>
        <SortSelect
          id="users-sort"
          columns={USER_SORT_COLUMNS}
          sort={sort}
          onChange={setSort}
          className="md:hidden mb-3"
        />
        {/* Phones: one card per user. The table below needs ~560px+, so it shows from md up. */}
        <ul className="md:hidden space-y-3" aria-label="Users">
          {sorted.map((user) => {
            const isSelf = user.id === session?.user?.id
            const currentRole = (user.role ?? 'user') as UserRole
            return (
              <li
                key={user.id}
                className={`rounded-lg shadow-xs border border-gray-200 p-4 ${isSelf ? 'bg-blue-50' : 'bg-white'}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-gray-900 wrap-break-word">
                      {user.name || '—'}
                      {isSelf && <span className="ml-2 text-xs text-eaa-light-blue">(you)</span>}
                    </div>
                    <div className="text-xs text-gray-500 wrap-break-word">
                      {user.email}
                      {!user.emailVerified && <UnconfirmedTag />}
                    </div>
                  </div>
                  <div className="shrink-0">
                    <RoleBadge role={currentRole} />
                  </div>
                </div>
                <div className="mt-3">
                  {isSelf ? (
                    <span className="text-xs text-gray-400 italic">Cannot change own role</span>
                  ) : (
                    <>
                      <div className="text-xs text-gray-500 mb-1.5">Change role</div>
                      <RoleChangeButtons
                        currentRole={currentRole}
                        disabled={updating === user.id}
                        onChange={(role) => handleRoleChange(user.id, role)}
                      />
                      {deleteControl(user)}
                    </>
                  )}
                </div>
                <div className="mt-3 text-xs text-gray-500">Joined {formatJoined(user.createdAt)}</div>
              </li>
            )
          })}
        </ul>
        <div className="hidden md:block bg-white rounded-lg shadow-xs border border-gray-200 overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <SortableTh columns={USER_SORT_COLUMNS} keys={['name', 'email']} sort={sort} onSort={toggle} className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider" />
                <SortableTh columns={USER_SORT_COLUMNS} keys={['role']} sort={sort} onSort={toggle} className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider" />
                <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Manage
                </th>
                <SortableTh columns={USER_SORT_COLUMNS} keys={['joined']} sort={sort} onSort={toggle} className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider" />
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {sorted.map((user) => {
                const isSelf = user.id === session?.user?.id
                const isUpdating = updating === user.id
                const currentRole = (user.role ?? 'user') as UserRole
                return (
                  <tr key={user.id} className={isSelf ? 'bg-blue-50' : ''}>
                    <td className="px-6 py-4">
                      <div className="text-sm font-medium text-gray-900">
                        {user.name || '—'}
                        {isSelf && (
                          <span className="ml-2 text-xs text-eaa-light-blue">(you)</span>
                        )}
                      </div>
                      <div className="text-xs text-gray-500">
                        {user.email}
                        {!user.emailVerified && <UnconfirmedTag />}
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <RoleBadge role={currentRole} />
                    </td>
                    <td className="px-6 py-4">
                      {isSelf ? (
                        <span className="text-xs text-gray-400 italic">Cannot change own role</span>
                      ) : (
                        <>
                          <RoleChangeButtons
                            currentRole={currentRole}
                            disabled={isUpdating}
                            onChange={(role) => handleRoleChange(user.id, role)}
                          />
                          {deleteControl(user)}
                        </>
                      )}
                    </td>
                    <td className="px-6 py-4 text-xs text-gray-500">
                      {formatJoined(user.createdAt)}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        </>
      )}
    </div>
  )
}

export default function UsersPage() {
  return (
    <AdminGuard>
      <UserManagementInner />
    </AdminGuard>
  )
}
