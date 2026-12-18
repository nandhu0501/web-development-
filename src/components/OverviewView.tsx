import { useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import type { DashboardData, Invoice, NavSection } from '../types';
import { formatCurrency, formatDate, formatMonthLabel, formatNumber } from '../utils/format';
import { StatusText } from './StatusText';

interface OverviewViewProps {
  data: DashboardData | null;
  loading: boolean;
  error: string | null;
  onNavigate: (section: NavSection) => void;
  onQuickRecordPayment: (invoice: Invoice) => void;
  onOpenNewGig: () => void;
}

export function OverviewView({
  data,
  loading,
  error,
  onNavigate,
  onQuickRecordPayment,
  onOpenNewGig,
}: OverviewViewProps) {
  const [hoveredMonth, setHoveredMonth] = useState<string | null>(null);

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-lg border border-slate-200 bg-white p-5" />
          ))}
        </div>
        <div className="h-72 animate-pulse rounded-lg border border-slate-200 bg-white p-6" />
        <div className="h-64 animate-pulse rounded-lg border border-slate-200 bg-white p-6" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-lg border border-red-200 bg-white p-6 text-sm text-red-700">
        Unable to load dashboard metrics: {error}
      </div>
    );
  }

  if (!data) return null;

  const { summary, monthlyEarnings, pendingReceivables, topClients } = data;
  const maxVal = Math.max(
    1000,
    ...monthlyEarnings.map((m) => Math.max(m.collected, m.billed))
  );
  const activePoint =
    monthlyEarnings.find((m) => m.month === hoveredMonth) ??
    monthlyEarnings[monthlyEarnings.length - 1] ??
    null;

  return (
    <div className="space-y-6">
      {/* 4-Column KPI Strip */}
      <section aria-label="Earnings summary" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Total Collected Earnings</p>
          <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
            {formatCurrency(summary.totalEarnings)}
          </p>
          <p className="mt-2 text-xs text-slate-500 tabular-nums">
            {summary.totalPaymentsCount} payments <span aria-hidden="true">·</span>{' '}
            {formatCurrency(summary.avgPaymentAmount)} avg
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Pending Receivables</p>
          <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-[#D97706] tabular-nums">
            {formatCurrency(summary.pendingAmount)}
          </p>
          <p className="mt-2 text-xs text-slate-500 tabular-nums">
            {summary.pendingInvoicesCount} pending invoices <span aria-hidden="true">·</span>{' '}
            {formatCurrency(summary.totalBilled)} total billed
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Overdue Balance</p>
          <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-[#DC2626] tabular-nums">
            {formatCurrency(summary.overdueAmount)}
          </p>
          <p className="mt-2 text-xs text-slate-500 tabular-nums">
            {summary.overdueInvoicesCount} overdue <span aria-hidden="true">·</span>{' '}
            {summary.paidInvoicesCount} paid invoices
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Average Gig Value</p>
          <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
            {formatCurrency(summary.avgGigValue)}
          </p>
          <p className="mt-2 text-xs text-slate-500 tabular-nums">
            {summary.activeGigsCount} active of {summary.totalGigsCount} gigs <span aria-hidden="true">·</span>{' '}
            {formatNumber(summary.totalHoursLogged, 1)} hrs
          </p>
        </div>
      </section>

      {/* Main Analytics + Top Clients Split */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Monthly Earnings Bar Chart */}
        <section className="flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-6 lg:col-span-8">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Monthly Billed vs. Collected Earnings
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Aggregated from Invoices and Payments grouped by calendar month
              </p>
            </div>
            <div className="flex items-center gap-5 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-xs bg-slate-300" aria-hidden="true" />
                <span>Billed</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-xs bg-slate-900" aria-hidden="true" />
                <span>Collected</span>
              </span>
              <button
                type="button"
                onClick={() => onNavigate('reports')}
                className="inline-flex items-center gap-1 font-medium text-slate-900 underline-offset-4 hover:underline whitespace-nowrap shrink-0"
              >
                <span>Full Report</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {monthlyEarnings.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-14 text-center">
              <p className="text-sm text-slate-600">No monthly billing or payment records yet.</p>
              <button
                type="button"
                onClick={onOpenNewGig}
                className="mt-3 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap"
              >
                Log First Gig
              </button>
            </div>
          ) : (
            <div className="mt-5">
              {/* Active Month Readout Strip */}
              {activePoint && (
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-md bg-slate-50 px-4 py-2.5 text-xs">
                  <span className="font-semibold text-slate-900">
                    {formatMonthLabel(activePoint.month)}
                  </span>
                  <div className="flex flex-wrap items-center gap-4 text-slate-600 tabular-nums">
                    <span>
                      Billed:{' '}
                      <strong className="font-mono text-slate-900">
                        {formatCurrency(activePoint.billed)}
                      </strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Collected:{' '}
                      <strong className="font-mono text-[#16A34A]">
                        {formatCurrency(activePoint.collected)}
                      </strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{activePoint.payment_count} payments</span>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 pt-2">
                <div
                  className="flex h-52 items-end gap-3 border-b border-slate-200 px-2 pb-1"
                  role="img"
                  aria-label="Bar chart comparing monthly billed and collected amounts"
                >
                  {monthlyEarnings.map((m) => {
                    const billedPct = Math.max(4, Math.round((m.billed / maxVal) * 100));
                    const collectedPct = Math.max(
                      m.collected > 0 ? 4 : 0,
                      Math.round((m.collected / maxVal) * 100)
                    );
                    const isFocused = activePoint?.month === m.month;

                    return (
                      <button
                        key={m.month}
                        type="button"
                        onMouseEnter={() => setHoveredMonth(m.month)}
                        onFocus={() => setHoveredMonth(m.month)}
                        onClick={() => setHoveredMonth(m.month)}
                        className={`group flex h-full flex-1 flex-col items-center justify-end gap-1.5 rounded-t px-1 pt-2 transition-colors focus-visible:outline-2 focus-visible:outline-slate-900 ${
                          isFocused ? 'bg-slate-50/90' : 'hover:bg-slate-50/60'
                        }`}
                      >
                        <div className="flex h-full w-full max-w-[52px] items-end justify-center gap-1.5">
                          <div
                            className="w-1/2 rounded-t-xs bg-slate-300 transition-opacity group-hover:opacity-90"
                            style={{ height: `${billedPct}%` }}
                            title={`Billed: ${formatCurrency(m.billed)}`}
                          />
                          <div
                            className="w-1/2 rounded-t-xs bg-slate-900 transition-opacity group-hover:opacity-90"
                            style={{ height: `${collectedPct}%` }}
                            title={`Collected: ${formatCurrency(m.collected)}`}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center gap-3 px-2">
                  {monthlyEarnings.map((m) => (
                    <div
                      key={m.month}
                      className="flex-1 truncate text-center font-mono text-[11px] text-slate-500 tabular-nums"
                    >
                      {formatMonthLabel(m.month)}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Top Clients Ledger */}
        <section className="flex flex-col rounded-lg border border-slate-200 bg-white lg:col-span-4">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Client Revenue</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {summary.totalClientsCount} active client accounts
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('clients')}
              className="text-xs font-medium text-slate-700 hover:text-slate-900 hover:underline whitespace-nowrap shrink-0"
            >
              View All
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {topClients.length === 0 ? (
              <p className="px-5 py-8 text-center text-xs text-slate-500">
                No clients recorded yet.
              </p>
            ) : (
              topClients.slice(0, 5).map((client) => (
                <div
                  key={client.client_id}
                  className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-slate-50/70"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900">{client.company}</p>
                    <p className="truncate text-xs text-slate-500">
                      {client.name} <span aria-hidden="true">·</span> {client.gig_count}{' '}
                      {client.gig_count === 1 ? 'gig' : 'gigs'}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                      {formatCurrency(client.total_paid)}
                    </p>
                    <p className="font-mono text-[11px] text-slate-500 tabular-nums">
                      {formatCurrency(client.hourly_rate)}/hr
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Pending & Overdue Receivables Table */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Pending &amp; Overdue Receivables
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Open invoices ordered by due date with remaining balance due
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('invoices')}
            className="text-xs font-medium text-slate-700 hover:text-slate-900 hover:underline whitespace-nowrap shrink-0"
          >
            Manage Invoices
          </button>
        </div>

        {pendingReceivables.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-slate-500">
            All issued invoices are paid in full.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="px-5 py-2.5">Invoice</th>
                  <th className="px-5 py-2.5">Client &amp; Gig</th>
                  <th className="px-5 py-2.5">Due Date</th>
                  <th className="px-5 py-2.5 text-right">Billed</th>
                  <th className="px-5 py-2.5 text-right">Balance Due</th>
                  <th className="px-5 py-2.5">Status</th>
                  <th className="px-5 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pendingReceivables.map((inv) => (
                  <tr key={inv.invoice_id} className="hover:bg-slate-50/80">
                    <td className="px-5 py-3 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                      {inv.invoice_number}
                    </td>
                    <td className="px-5 py-3">
                      <div className="font-medium text-slate-900">{inv.client_company}</div>
                      <div className="text-xs text-slate-500">{inv.gig_title}</div>
                    </td>
                    <td className="px-5 py-3 font-mono text-xs text-slate-600 whitespace-nowrap tabular-nums">
                      {formatDate(inv.due_date)}
                    </td>
                    <td className="px-5 py-3 text-right font-mono text-xs text-slate-600 whitespace-nowrap tabular-nums">
                      {formatCurrency(inv.amount)}
                    </td>
                    <td className="px-5 py-3 text-right font-mono text-xs font-semibold text-slate-900 whitespace-nowrap tabular-nums">
                      {formatCurrency(inv.balance_due)}
                    </td>
                    <td className="px-5 py-3 whitespace-nowrap">
                      <StatusText status={inv.status} />
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onQuickRecordPayment(inv)}
                        className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0"
                      >
                        Record Payment
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
