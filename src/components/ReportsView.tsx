import { useEffect, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { api } from '../api';
import type { Invoice, MonthlyReportData, PendingReportData } from '../types';
import { downloadCsv, formatCurrency, formatDate, formatMonthLabel, formatNumber } from '../utils/format';
import { StatusText } from './StatusText';

interface ReportsViewProps {
  refreshSignal: number;
  onQuickRecordPayment: (invoice: Invoice) => void;
}

export function ReportsView({ refreshSignal, onQuickRecordPayment }: ReportsViewProps) {
  const [tab, setTab] = useState<'monthly' | 'pending' | 'categories'>('monthly');
  const [selectedYear, setSelectedYear] = useState<string>('');
  const [monthlyData, setMonthlyData] = useState<MonthlyReportData | null>(null);
  const [pendingData, setPendingData] = useState<PendingReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    Promise.all([api.getMonthlyReport(selectedYear), api.getPendingReport()])
      .then(([m, p]) => {
        if (cancelled) return;
        setMonthlyData(m);
        setPendingData(p);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Failed to load reports.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedYear, refreshSignal]);

  const handleExportCsv = () => {
    if (tab === 'monthly' && monthlyData) {
      downloadCsv(
        `monthly-earnings-${selectedYear || 'all'}.csv`,
        ['Month', 'Invoices Issued', 'Total Billed', 'Payments Received', 'Total Collected', 'Avg Payment'],
        monthlyData.months.map((m) => [
          m.month,
          m.invoice_count,
          m.billed_total.toFixed(2),
          m.payment_count,
          m.collected_total.toFixed(2),
          m.avg_payment.toFixed(2),
        ])
      );
    } else if (tab === 'pending' && pendingData) {
      downloadCsv(
        `pending-payments-${pendingData.asOfDate}.csv`,
        ['Invoice #', 'Client', 'Company', 'Gig', 'Issue Date', 'Due Date', 'Status', 'Billed', 'Paid', 'Balance Due'],
        pendingData.items.map((item) => [
          item.invoice_number,
          item.client_name ?? '',
          item.client_company ?? '',
          item.gig_title ?? '',
          item.issue_date,
          item.due_date,
          item.status,
          item.amount.toFixed(2),
          item.paid_amount.toFixed(2),
          item.balance_due.toFixed(2),
        ])
      );
    } else if (tab === 'categories' && monthlyData) {
      downloadCsv(
        'earnings-by-category.csv',
        ['Category', 'Gig Count', 'Total Hours', 'Avg Hourly Rate', 'Projected Value'],
        monthlyData.categoryBreakdown.map((c) => [
          c.category,
          c.gig_count,
          c.total_hours,
          c.avg_rate.toFixed(2),
          c.projected_value.toFixed(2),
        ])
      );
    }
  };

  const totalCollected = monthlyData?.months.reduce((acc, m) => acc + m.collected_total, 0) ?? 0;
  const totalBilled = monthlyData?.months.reduce((acc, m) => acc + m.billed_total, 0) ?? 0;
  const totalPaymentsCount = monthlyData?.months.reduce((acc, m) => acc + m.payment_count, 0) ?? 0;
  const totalPendingDue = pendingData?.items.reduce((acc, i) => acc + i.balance_due, 0) ?? 0;

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-200 bg-white px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setTab('monthly')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              tab === 'monthly'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Monthly Earnings Report
          </button>
          <button
            type="button"
            onClick={() => setTab('pending')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              tab === 'pending'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Pending &amp; Overdue Payments
          </button>
          <button
            type="button"
            onClick={() => setTab('categories')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              tab === 'categories'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            By Gig Category
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {tab === 'monthly' && monthlyData && (
            <select
              aria-label="Filter report by year"
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:border-slate-900 focus:outline-none"
            >
              <option value="">All Years</option>
              {monthlyData.availableYears.map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print Report</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-white p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading && !monthlyData ? (
        <div className="h-64 animate-pulse rounded-lg border border-slate-200 bg-white" />
      ) : tab === 'monthly' && monthlyData ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <p className="text-xs font-medium text-slate-500">Total Collected (Period)</p>
              <p className="mt-1.5 font-mono text-xl font-semibold text-slate-900 tabular-nums">
                {formatCurrency(totalCollected)}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <p className="text-xs font-medium text-slate-500">Total Billed (Period)</p>
              <p className="mt-1.5 font-mono text-xl font-semibold text-slate-900 tabular-nums">
                {formatCurrency(totalBilled)}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <p className="text-xs font-medium text-slate-500">Collection Rate</p>
              <p className="mt-1.5 font-mono text-xl font-semibold text-slate-900 tabular-nums">
                {totalBilled > 0 ? `${Math.round((totalCollected / totalBilled) * 100)}%` : '—'}
              </p>
              <p className="mt-1 text-xs text-slate-500 tabular-nums">
                {totalPaymentsCount} payments recorded
              </p>
            </div>
          </div>

          <section className="rounded-lg border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-6 py-4">
              <h3 className="text-base font-semibold text-slate-900">
                Monthly Earnings Breakdown
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Calculated using SQL SUM(), COUNT(), AVG(), and GROUP BY strftime(&apos;%Y-%m&apos;, date)
              </p>
            </div>
            {monthlyData.months.length === 0 ? (
              <p className="px-6 py-10 text-center text-sm text-slate-500">
                No monthly data found for the selected filter.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                      <th className="px-5 py-2.5">Month</th>
                      <th className="px-5 py-2.5 text-right">Invoices</th>
                      <th className="px-5 py-2.5 text-right">Billed Total</th>
                      <th className="px-5 py-2.5 text-right">Payments</th>
                      <th className="px-5 py-2.5 text-right">Collected Total</th>
                      <th className="px-5 py-2.5 text-right">Avg Payment</th>
                      <th className="px-5 py-2.5 text-right">Realization</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {monthlyData.months.map((m) => {
                      const pct =
                        m.billed_total > 0
                          ? Math.round((m.collected_total / m.billed_total) * 100)
                          : m.collected_total > 0
                            ? 100
                            : 0;
                      return (
                        <tr key={m.month} className="hover:bg-slate-50/80">
                          <td className="px-5 py-3 font-medium text-slate-900 whitespace-nowrap">
                            {formatMonthLabel(m.month)}
                          </td>
                          <td className="px-5 py-3 text-right font-mono text-xs text-slate-600 tabular-nums">
                            {m.invoice_count}
                          </td>
                          <td className="px-5 py-3 text-right font-mono text-xs text-slate-700 tabular-nums">
                            {formatCurrency(m.billed_total)}
                          </td>
                          <td className="px-5 py-3 text-right font-mono text-xs text-slate-600 tabular-nums">
                            {m.payment_count}
                          </td>
                          <td className="px-5 py-3 text-right font-mono text-xs font-semibold text-[#16A34A] tabular-nums">
                            {formatCurrency(m.collected_total)}
                          </td>
                          <td className="px-5 py-3 text-right font-mono text-xs text-slate-600 tabular-nums">
                            {formatCurrency(m.avg_payment)}
                          </td>
                          <td className="px-5 py-3 text-right font-mono text-xs text-slate-600 tabular-nums">
                            {pct}%
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      ) : tab === 'pending' && pendingData ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <p className="text-xs font-medium text-slate-500">Total Outstanding Balance</p>
              <p className="mt-1.5 font-mono text-xl font-semibold text-slate-900 tabular-nums">
                {formatCurrency(totalPendingDue)}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                As of {formatDate(pendingData.asOfDate)}
              </p>
            </div>
            {pendingData.totals.map((t) => (
              <div key={t.status} className="rounded-lg border border-slate-200 bg-white p-5">
                <p className="text-xs font-medium text-slate-500">{t.status} Invoices</p>
                <p
                  className={`mt-1.5 font-mono text-xl font-semibold tabular-nums ${
                    t.status === 'Overdue' ? 'text-[#DC2626]' : 'text-[#D97706]'
                  }`}
                >
                  {formatCurrency(t.total_due)}
                </p>
                <p className="mt-1 text-xs text-slate-500 tabular-nums">
                  {t.count} invoices <span aria-hidden="true">·</span> {formatCurrency(t.avg_due)} avg
                </p>
              </div>
            ))}
          </div>

          <section className="rounded-lg border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-6 py-4">
              <h3 className="text-base font-semibold text-slate-900">
                Pending &amp; Overdue Invoices Ledger
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Joined across Invoices, Clients, Gigs, and Payments ordered by due date
              </p>
            </div>
            {pendingData.items.length === 0 ? (
              <p className="px-6 py-10 text-center text-sm text-slate-500">
                No pending or overdue payments remaining.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                      <th className="px-5 py-2.5">Invoice #</th>
                      <th className="px-5 py-2.5">Client &amp; Gig</th>
                      <th className="px-5 py-2.5">Due Date</th>
                      <th className="px-5 py-2.5 text-right">Billed</th>
                      <th className="px-5 py-2.5 text-right">Paid</th>
                      <th className="px-5 py-2.5 text-right">Balance Due</th>
                      <th className="px-5 py-2.5">Status</th>
                      <th className="px-5 py-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pendingData.items.map((item) => (
                      <tr key={item.invoice_id} className="hover:bg-slate-50/80">
                        <td className="px-5 py-3 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                          {item.invoice_number}
                        </td>
                        <td className="px-5 py-3">
                          <div className="font-medium text-slate-900">{item.client_company}</div>
                          <div className="text-xs text-slate-500">
                            {item.client_name} <span aria-hidden="true">·</span> {item.gig_title}
                          </div>
                        </td>
                        <td className="px-5 py-3 font-mono text-xs text-slate-600 whitespace-nowrap tabular-nums">
                          {formatDate(item.due_date)}
                        </td>
                        <td className="px-5 py-3 text-right font-mono text-xs text-slate-600 tabular-nums">
                          {formatCurrency(item.amount)}
                        </td>
                        <td className="px-5 py-3 text-right font-mono text-xs text-slate-600 tabular-nums">
                          {formatCurrency(item.paid_amount)}
                        </td>
                        <td className="px-5 py-3 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums">
                          {formatCurrency(item.balance_due)}
                        </td>
                        <td className="px-5 py-3 whitespace-nowrap">
                          <StatusText
                            status={item.status}
                            suffix={
                              item.status === 'Overdue' && item.days_past_due > 0
                                ? `(${item.days_past_due}d)`
                                : undefined
                            }
                          />
                        </td>
                        <td className="px-5 py-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onQuickRecordPayment(item)}
                            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 whitespace-nowrap"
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
      ) : (
        monthlyData && (
          <section className="rounded-lg border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-6 py-4">
              <h3 className="text-base font-semibold text-slate-900">
                Gig Volume &amp; Value by Category
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Aggregated from Gigs using GROUP BY category, COUNT(), SUM(), and AVG()
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="px-5 py-2.5">Category</th>
                    <th className="px-5 py-2.5 text-right">Gigs</th>
                    <th className="px-5 py-2.5 text-right">Total Hours</th>
                    <th className="px-5 py-2.5 text-right">Avg Hourly Rate</th>
                    <th className="px-5 py-2.5 text-right">Total Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {monthlyData.categoryBreakdown.map((cat) => (
                    <tr key={cat.category} className="hover:bg-slate-50/80">
                      <td className="px-5 py-3 font-medium text-slate-900">{cat.category}</td>
                      <td className="px-5 py-3 text-right font-mono text-xs text-slate-600 tabular-nums">
                        {cat.gig_count}
                      </td>
                      <td className="px-5 py-3 text-right font-mono text-xs text-slate-600 tabular-nums">
                        {formatNumber(cat.total_hours, 1)}
                      </td>
                      <td className="px-5 py-3 text-right font-mono text-xs text-slate-600 tabular-nums">
                        {formatCurrency(cat.avg_rate)}
                      </td>
                      <td className="px-5 py-3 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums">
                        {formatCurrency(cat.projected_value)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )
      )}
    </div>
  );
}
