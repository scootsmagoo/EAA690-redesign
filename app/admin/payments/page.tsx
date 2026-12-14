'use client'

import { useEffect, useState } from 'react'
import AdminGuard from '@/components/AdminGuard'
import Link from 'next/link'
import { SortableTh, SortSelect, useTableSort } from '@/components/admin/TableSort'
import type { SortColumns } from '@/lib/table-sort'

interface Charge {
  id: string
  amount: number
  currency: string
  status: string
  description: string | null
  created: number
  customerEmail: string | null
  receiptUrl: string | null
  metadata: Record<string, string>
}

interface ActiveSubscription {
  id: string
  status: string
  billingCycleAnchor: number
  cancelAt: number | null
  cancelAtPeriodEnd: boolean
  customerEmail: string | null
  items: {
    priceId: string
    amount: number | null
    interval: string | undefined
    /** Unix seconds; end of the current period, i.e. the next renewal. */
    currentPeriodEnd?: number
  }[]
}

interface PaymentData {
  charges: Charge[]
  hasMore: boolean
  activeSubscriptions: ActiveSubscription[]
}

function formatAmount(cents: number, currency: string) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: currency.toUpperCase(),
  }).format(cents / 100)
}

function formatDate(unix: number) {
  return new Date(unix * 1000).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

const STATUS_STYLES: Record<string, string> = {
  succeeded: 'bg-green-100 text-green-800',
  active: 'bg-green-100 text-green-800',
  failed: 'bg-red-100 text-red-800',
  pending: 'bg-yellow-100 text-yellow-800',
  refunded: 'bg-gray-100 text-gray-700',
}

function StatusPill({ status }: { status: string }) {
  return (
    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_STYLES[status] ?? 'bg-gray-100 text-gray-600'}`}>
      {status}
    </span>
  )
}

/** "$40.00/year" from the subscription's first price. */
function subscriptionAmount(sub: ActiveSubscription) {
  const item = sub.items[0]
  const amount = item?.amount != null ? formatAmount(item.amount, 'usd') : '—'
  return item?.interval ? `${amount}/${item.interval}` : amount
}

/** Unix seconds: when the subscription ends if it's set to cancel, otherwise its next renewal. */
function renewsAt(sub: ActiveSubscription): number {
  return sub.cancelAt ?? sub.items[0]?.currentPeriodEnd ?? sub.billingCycleAnchor
}

/** Renewal date, or the end date when the subscription is set to cancel. */
function SubscriptionRenews({ sub }: { sub: ActiveSubscription }) {
  return (
    <>
      {formatDate(renewsAt(sub))}
      {sub.cancelAtPeriodEnd && <span className="ml-1 text-xs text-orange-600">(cancels)</span>}
    </>
  )
}

/** "Membership (family)" style label from the charge's metadata. */
function chargeType(charge: Charge) {
  const type = charge.metadata?.type ?? '—'
  return charge.metadata?.tier ? `${type} (${charge.metadata.tier})` : type
}

function StripeSubscriptionLink({ sub, label }: { sub: ActiveSubscription; label: string }) {
  return (
    <a
      href={`https://dashboard.stripe.com/subscriptions/${sub.id}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`View subscription for ${sub.customerEmail ?? sub.id} in Stripe Dashboard (opens new tab)`}
      className="text-eaa-light-blue hover:underline text-xs"
    >
      {label}
    </a>
  )
}

function ReceiptLink({ charge }: { charge: Charge }) {
  if (!charge.receiptUrl) return <>—</>
  return (
    <a
      href={charge.receiptUrl}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`View receipt for charge on ${formatDate(charge.created)} (opens new tab)`}
      className="text-eaa-light-blue hover:underline text-xs"
    >
      Receipt ↗
    </a>
  )
}

type SubscriptionSortKey = 'customer' | 'plan' | 'amount' | 'renews' | 'status'
type ChargeSortKey = 'date' | 'customer' | 'type' | 'amount' | 'status'

const SUBSCRIPTION_SORT_COLUMNS: SortColumns<ActiveSubscription, SubscriptionSortKey> = {
  customer: { label: 'Customer', kind: 'text', value: (s) => s.customerEmail },
  plan: { label: 'Plan', kind: 'text', value: (s) => s.items[0]?.interval },
  amount: { label: 'Amount', kind: 'number', value: (s) => s.items[0]?.amount },
  renews: {
    label: 'Renews',
    kind: 'date',
    value: renewsAt,
    defaultDirection: 'asc',
    directionLabels: { asc: 'soonest first', desc: 'latest first' },
  },
  status: { label: 'Status', kind: 'text', value: (s) => s.status },
}

const CHARGE_SORT_COLUMNS: SortColumns<Charge, ChargeSortKey> = {
  date: { label: 'Date', kind: 'date', value: (c) => c.created },
  customer: { label: 'Customer', kind: 'text', value: (c) => c.customerEmail },
  type: { label: 'Type', kind: 'text', value: chargeType },
  amount: { label: 'Amount', kind: 'number', value: (c) => c.amount },
  status: { label: 'Status', kind: 'text', value: (c) => c.status },
}

const NO_SUBSCRIPTIONS: ActiveSubscription[] = []
const NO_CHARGES: Charge[] = []

export default function AdminPaymentsPage() {
  const [data, setData] = useState<PaymentData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    fetch('/api/admin/payments')
      .then((r) => r.json())
      .then((d) => {
        if (d.error) throw new Error(d.error)
        setData(d)
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }, [])

  const subs = useTableSort(
    data?.activeSubscriptions ?? NO_SUBSCRIPTIONS,
    SUBSCRIPTION_SORT_COLUMNS,
    { key: 'renews', direction: 'asc' }
  )
  // Newest first, as Stripe returns them.
  const charges = useTableSort(data?.charges ?? NO_CHARGES, CHARGE_SORT_COLUMNS, { key: 'date', direction: 'desc' })

  return (
    <AdminGuard>
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-8">
          <div>
            <h1 className="text-4xl font-bold text-eaa-blue mb-1">Payments</h1>
            <p className="text-gray-500 text-sm">Live data from Stripe — test mode keys show test transactions.</p>
          </div>
          <Link
            href="/admin"
            className="self-start sm:self-auto text-sm text-eaa-blue hover:underline"
          >
            ← Admin Dashboard
          </Link>
        </div>

        {loading && (
          <div role="status" aria-live="polite" className="text-center py-16 text-gray-500">
            Loading payment data…
          </div>
        )}

        {error && (
          <div role="alert" className="bg-red-50 border border-red-200 rounded-xl p-6 text-red-700">
            <p className="font-semibold mb-1">Could not load payment data</p>
            <p className="text-sm">{error}</p>
            <p className="text-xs mt-2 text-red-500">
              Make sure <code>STRIPE_SECRET_KEY</code> is set in your environment variables.
            </p>
          </div>
        )}

        {data && (
          <>
            {/* Active Subscriptions */}
            <section className="mb-12">
              <h2 className="text-xl font-bold text-eaa-blue mb-4">
                Active Subscriptions
                <span className="ml-2 text-sm font-normal text-gray-500">
                  ({data.activeSubscriptions.length})
                </span>
              </h2>
              {data.activeSubscriptions.length === 0 ? (
                <p className="text-gray-500 text-sm py-4">No active subscriptions found.</p>
              ) : (
                <>
                <SortSelect
                  id="subscriptions-sort"
                  columns={SUBSCRIPTION_SORT_COLUMNS}
                  sort={subs.sort}
                  onChange={subs.setSort}
                  className="lg:hidden mb-3"
                />
                {/* Phones and tablets: cards. The six-column table needs ~700px+, so it shows from lg up. */}
                <ul className="lg:hidden space-y-3" aria-label="Active subscriptions">
                  {subs.sorted.map((sub) => (
                    <li key={sub.id} className="bg-white rounded-xl border border-gray-200 shadow-xs p-4 text-sm">
                      <div className="flex items-start justify-between gap-3">
                        <span className="min-w-0 text-gray-700 wrap-break-word">{sub.customerEmail ?? '—'}</span>
                        <span className="shrink-0"><StatusPill status={sub.status} /></span>
                      </div>
                      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
                        <dt className="text-gray-500">Amount</dt>
                        <dd className="text-gray-700 font-medium">{subscriptionAmount(sub)}</dd>
                        <dt className="text-gray-500">Renews</dt>
                        <dd className="text-gray-500"><SubscriptionRenews sub={sub} /></dd>
                      </dl>
                      <div className="mt-2">
                        <StripeSubscriptionLink sub={sub} label="View in Stripe ↗" />
                      </div>
                    </li>
                  ))}
                </ul>
                <div className="hidden lg:block bg-white rounded-xl border border-gray-200 overflow-x-auto shadow-xs">
                  <table className="min-w-full divide-y divide-gray-100 text-sm">
                    <thead className="bg-gray-50">
                      <tr>
                        <SortableTh columns={SUBSCRIPTION_SORT_COLUMNS} keys={['customer']} sort={subs.sort} onSort={subs.toggle} className="px-4 py-3 text-left font-semibold text-gray-600" />
                        <SortableTh columns={SUBSCRIPTION_SORT_COLUMNS} keys={['plan']} sort={subs.sort} onSort={subs.toggle} className="px-4 py-3 text-left font-semibold text-gray-600" />
                        <SortableTh columns={SUBSCRIPTION_SORT_COLUMNS} keys={['amount']} sort={subs.sort} onSort={subs.toggle} className="px-4 py-3 text-left font-semibold text-gray-600" />
                        <SortableTh columns={SUBSCRIPTION_SORT_COLUMNS} keys={['renews']} sort={subs.sort} onSort={subs.toggle} className="px-4 py-3 text-left font-semibold text-gray-600" />
                        <SortableTh columns={SUBSCRIPTION_SORT_COLUMNS} keys={['status']} sort={subs.sort} onSort={subs.toggle} className="px-4 py-3 text-left font-semibold text-gray-600" />
                        <th scope="col" className="px-4 py-3 text-left font-semibold text-gray-600">Stripe</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {subs.sorted.map((sub) => (
                        <tr key={sub.id} className="hover:bg-gray-50">
                          <td className="px-4 py-3 text-gray-700">{sub.customerEmail ?? '—'}</td>
                          <td className="px-4 py-3 text-gray-500 font-mono text-xs">
                            {sub.items[0]?.interval ?? '—'}
                          </td>
                          <td className="px-4 py-3 text-gray-700 font-medium">
                            {subscriptionAmount(sub)}
                          </td>
                          <td className="px-4 py-3 text-gray-500">
                            <SubscriptionRenews sub={sub} />
                          </td>
                          <td className="px-4 py-3">
                            <StatusPill status={sub.status} />
                          </td>
                          <td className="px-4 py-3">
                            <StripeSubscriptionLink sub={sub} label="View ↗" />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                </>
              )}
            </section>

            {/* Recent Charges */}
            <section>
              <h2 className="text-xl font-bold text-eaa-blue mb-4">
                Recent Charges
                <span className="ml-2 text-sm font-normal text-gray-500">
                  ({data.charges.length}{data.hasMore ? '+' : ''})
                </span>
              </h2>
              {data.charges.length === 0 ? (
                <p className="text-gray-500 text-sm py-4">No charges found.</p>
              ) : (
                <>
                <SortSelect
                  id="charges-sort"
                  columns={CHARGE_SORT_COLUMNS}
                  sort={charges.sort}
                  onChange={charges.setSort}
                  className="lg:hidden mb-3"
                />
                <ul className="lg:hidden space-y-3" aria-label="Recent charges">
                  {charges.sorted.map((charge) => (
                    <li key={charge.id} className="bg-white rounded-xl border border-gray-200 shadow-xs p-4 text-sm">
                      <div className="flex items-start justify-between gap-3">
                        <span className="font-medium text-gray-900">{formatAmount(charge.amount, charge.currency)}</span>
                        <span className="shrink-0"><StatusPill status={charge.status} /></span>
                      </div>
                      <div className="mt-1 wrap-break-word">
                        {charge.customerEmail
                          ? <span className="text-gray-700">{charge.customerEmail}</span>
                          : <span className="text-gray-500">No customer email</span>}
                      </div>
                      <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-gray-500">
                        <span>{formatDate(charge.created)}</span>
                        <span className="capitalize">{chargeType(charge)}</span>
                        {charge.receiptUrl && <ReceiptLink charge={charge} />}
                      </div>
                    </li>
                  ))}
                </ul>
                <div className="hidden lg:block bg-white rounded-xl border border-gray-200 overflow-x-auto shadow-xs">
                  <table className="min-w-full divide-y divide-gray-100 text-sm">
                    <thead className="bg-gray-50">
                      <tr>
                        <SortableTh columns={CHARGE_SORT_COLUMNS} keys={['date']} sort={charges.sort} onSort={charges.toggle} className="px-4 py-3 text-left font-semibold text-gray-600" />
                        <SortableTh columns={CHARGE_SORT_COLUMNS} keys={['customer']} sort={charges.sort} onSort={charges.toggle} className="px-4 py-3 text-left font-semibold text-gray-600" />
                        <SortableTh columns={CHARGE_SORT_COLUMNS} keys={['type']} sort={charges.sort} onSort={charges.toggle} className="px-4 py-3 text-left font-semibold text-gray-600" />
                        <SortableTh columns={CHARGE_SORT_COLUMNS} keys={['amount']} sort={charges.sort} onSort={charges.toggle} className="px-4 py-3 text-left font-semibold text-gray-600" />
                        <SortableTh columns={CHARGE_SORT_COLUMNS} keys={['status']} sort={charges.sort} onSort={charges.toggle} className="px-4 py-3 text-left font-semibold text-gray-600" />
                        <th scope="col" className="px-4 py-3 text-left font-semibold text-gray-600">Receipt</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {charges.sorted.map((charge) => (
                        <tr key={charge.id} className="hover:bg-gray-50">
                          <td className="px-4 py-3 text-gray-500 whitespace-nowrap">
                            {formatDate(charge.created)}
                          </td>
                          <td className="px-4 py-3 text-gray-700">{charge.customerEmail ?? '—'}</td>
                          <td className="px-4 py-3 text-gray-500 capitalize">
                            {chargeType(charge)}
                          </td>
                          <td className="px-4 py-3 font-medium text-gray-900">
                            {formatAmount(charge.amount, charge.currency)}
                          </td>
                          <td className="px-4 py-3">
                            <StatusPill status={charge.status} />
                          </td>
                          <td className="px-4 py-3">
                            <ReceiptLink charge={charge} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                </>
              )}
            </section>
          </>
        )}
      </div>
    </AdminGuard>
  )
}
