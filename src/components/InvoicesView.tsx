import { useEffect, useState, type FormEvent } from 'react';
import { CreditCard, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { api } from '../api';
import type { Gig, Invoice, InvoiceStatus } from '../types';
import { addDaysIso, formatCurrency, formatDate, todayIso } from '../utils/format';
import { Modal } from './Modal';
import { StatusText } from './StatusText';

interface InvoicesViewProps {
  gigs: Gig[];
  refreshSignal: number;
  preselectedGig?: Gig | null;
  openCreateSignal?: number;
  onMutated: () => void;
  onRecordPaymentForInvoice: (invoice: Invoice) => void;
}

const INVOICE_STATUSES: Array<'All' | InvoiceStatus> = ['All', 'Paid', 'Pending', 'Overdue'];

export function InvoicesView({
  gigs,
  refreshSignal,
  preselectedGig,
  openCreateSignal,
  onMutated,
  onRecordPaymentForInvoice,
}: InvoicesViewProps) {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | InvoiceStatus>('All');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingInvoice, setEditingInvoice] = useState<Invoice | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Invoice | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [gigId, setGigId] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [amount, setAmount] = useState('');
  const [issueDate, setIssueDate] = useState(todayIso());
  const [dueDate, setDueDate] = useState(addDaysIso(todayIso(), 15));
  const [status, setStatus] = useState<InvoiceStatus>('Pending');

  useEffect(() => {
    setLoading(true);
    setError(null);
    api
      .getInvoices({ search, status: statusFilter })
      .then(setInvoices)
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load invoices.'))
      .finally(() => setLoading(false));
  }, [search, statusFilter, refreshSignal]);

  useEffect(() => {
    if (openCreateSignal && openCreateSignal > 0) {
      openNewModal(preselectedGig ?? undefined);
    }
  }, [openCreateSignal]);

  const openNewModal = (presetGig?: Gig) => {
    setEditingInvoice(null);
    const chosenGig = presetGig ?? gigs[0];
    setGigId(chosenGig ? String(chosenGig.gig_id) : '');
    setInvoiceNumber('');
    setAmount(chosenGig ? String((chosenGig.rate * chosenGig.hours).toFixed(2)) : '1000');
    const today = todayIso();
    setIssueDate(today);
    setDueDate(addDaysIso(today, 15));
    setStatus('Pending');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (inv: Invoice) => {
    setEditingInvoice(inv);
    setGigId(String(inv.gig_id));
    setInvoiceNumber(inv.invoice_number);
    setAmount(String(inv.amount));
    setIssueDate(inv.issue_date);
    setDueDate(inv.due_date);
    setStatus(inv.status);
    setFormError(null);
    setModalOpen(true);
  };

  const handleGigSelect = (nextGigId: string) => {
    setGigId(nextGigId);
    if (!editingInvoice) {
      const found = gigs.find((g) => String(g.gig_id) === nextGigId);
      if (found) setAmount(String((found.rate * found.hours).toFixed(2)));
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      if (editingInvoice) {
        await api.updateInvoice(editingInvoice.invoice_id, {
          gig_id: Number(gigId),
          invoice_number: invoiceNumber.trim(),
          amount: Number(amount),
          issue_date: issueDate,
          due_date: dueDate,
          status,
        });
      } else {
        await api.createInvoice({
          gig_id: Number(gigId),
          invoice_number: invoiceNumber.trim() || undefined,
          amount: Number(amount),
          issue_date: issueDate,
          due_date: dueDate,
          status,
        });
      }
      setModalOpen(false);
      onMutated();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save invoice.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await api.deleteInvoice(deleteTarget.invoice_id);
      setDeleteTarget(null);
      onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete invoice.');
      setDeleteTarget(null);
    } finally {
      setSaving(false);
    }
  };

  const totalBilled = invoices.reduce((acc, i) => acc + i.amount, 0);
  const totalBalanceDue = invoices.reduce((acc, i) => acc + (i.balance_due ?? 0), 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search invoice #, client, gig..."
              aria-label="Search invoices"
              className="w-60 rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
            {INVOICE_STATUSES.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStatusFilter(s)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === s
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={() => openNewModal()}
          disabled={gigs.length === 0}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Create Invoice</span>
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-white px-4 py-3 text-xs text-red-700">
          {error}
        </div>
      )}

      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-6 py-3.5 text-xs text-slate-500 tabular-nums">
          <strong className="font-semibold text-slate-900">{invoices.length}</strong> invoices{' '}
          <span aria-hidden="true">·</span>{' '}
          <strong className="font-mono text-slate-900">{formatCurrency(totalBilled)}</strong> billed{' '}
          <span aria-hidden="true">·</span>{' '}
          <strong className="font-mono text-slate-900">{formatCurrency(totalBalanceDue)}</strong>{' '}
          outstanding
        </div>

        {loading && invoices.length === 0 ? (
          <div className="space-y-2 p-6">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-10 animate-pulse rounded bg-slate-100" />
            ))}
          </div>
        ) : invoices.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm text-slate-600">
              {gigs.length === 0
                ? 'Create a gig first before generating an invoice.'
                : 'No invoices match your filter.'}
            </p>
            {gigs.length > 0 && (
              <button
                type="button"
                onClick={() => openNewModal()}
                className="mt-3 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
              >
                Create First Invoice
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="px-5 py-2.5">Invoice #</th>
                  <th className="px-5 py-2.5">Client &amp; Gig</th>
                  <th className="px-5 py-2.5">Issued</th>
                  <th className="px-5 py-2.5">Due Date</th>
                  <th className="px-5 py-2.5 text-right">Billed</th>
                  <th className="px-5 py-2.5 text-right">Paid</th>
                  <th className="px-5 py-2.5 text-right">Balance</th>
                  <th className="px-5 py-2.5">Status</th>
                  <th className="px-5 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invoices.map((inv) => (
                  <tr key={inv.invoice_id} className="hover:bg-slate-50/80">
                    <td className="px-5 py-3 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                      {inv.invoice_number}
                    </td>
                    <td className="px-5 py-3">
                      <div className="font-medium text-slate-900">{inv.client_company}</div>
                      <div className="text-xs text-slate-500">{inv.gig_title}</div>
                    </td>
                    <td className="px-5 py-3 font-mono text-xs text-slate-500 whitespace-nowrap tabular-nums">
                      {formatDate(inv.issue_date)}
                    </td>
                    <td className="px-5 py-3 font-mono text-xs text-slate-600 whitespace-nowrap tabular-nums">
                      {formatDate(inv.due_date)}
                    </td>
                    <td className="px-5 py-3 text-right font-mono text-xs text-slate-700 whitespace-nowrap tabular-nums">
                      {formatCurrency(inv.amount)}
                    </td>
                    <td className="px-5 py-3 text-right font-mono text-xs text-[#16A34A] whitespace-nowrap tabular-nums">
                      {formatCurrency(inv.paid_amount ?? 0)}
                    </td>
                    <td className="px-5 py-3 text-right font-mono text-xs font-semibold text-slate-900 whitespace-nowrap tabular-nums">
                      {formatCurrency(inv.balance_due ?? 0)}
                    </td>
                    <td className="px-5 py-3 whitespace-nowrap">
                      <StatusText status={inv.status} />
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1">
                        {inv.status !== 'Paid' && (
                          <button
                            type="button"
                            onClick={() => onRecordPaymentForInvoice(inv)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                          >
                            <CreditCard className="h-3 w-3" />
                            <span>Pay</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditModal(inv)}
                          aria-label={`Edit ${inv.invoice_number}`}
                          className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(inv)}
                          aria-label={`Delete ${inv.invoice_number}`}
                          className="rounded-md p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Modal
        open={modalOpen}
        title={editingInvoice ? 'Edit Invoice' : 'Create Invoice'}
        subtitle="Link an invoice to a freelance gig and set payment terms"
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {formError}
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor="inv-gig">
              Gig
            </label>
            <select
              id="inv-gig"
              required
              value={gigId}
              onChange={(e) => handleGigSelect(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
            >
              {gigs.map((g) => (
                <option key={g.gig_id} value={String(g.gig_id)}>
                  {g.title} — {g.client_company} ({formatCurrency(g.rate * g.hours)})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor="inv-num">
                Invoice Number {editingInvoice ? '' : '(Auto if blank)'}
              </label>
              <input
                id="inv-num"
                type="text"
                required={Boolean(editingInvoice)}
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                placeholder="INV-2026-008"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor="inv-amount">
                Amount ($)
              </label>
              <input
                id="inv-amount"
                type="number"
                step="0.01"
                min="1"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor="inv-issue">
                Issue Date
              </label>
              <input
                id="inv-issue"
                type="date"
                required
                value={issueDate}
                onChange={(e) => setIssueDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor="inv-due">
                Due Date
              </label>
              <input
                id="inv-due"
                type="date"
                required
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor="inv-status">
                Status
              </label>
              <select
                id="inv-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as InvoiceStatus)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
              >
                <option value="Pending">Pending</option>
                <option value="Overdue">Overdue</option>
                <option value="Paid">Paid</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {saving ? 'Saving...' : editingInvoice ? 'Save Changes' : 'Create Invoice'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(deleteTarget)}
        title="Delete Invoice"
        subtitle="Associated payments for this invoice will also be deleted."
        onClose={() => setDeleteTarget(null)}
        maxWidthClass="max-w-md"
      >
        <p className="text-sm text-slate-700">
          Are you sure you want to delete invoice <strong>{deleteTarget?.invoice_number}</strong>?
        </p>
        <div className="mt-5 flex justify-end gap-2.5">
          <button
            type="button"
            onClick={() => setDeleteTarget(null)}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleDelete}
            disabled={saving}
            className="rounded-lg bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50"
          >
            {saving ? 'Deleting...' : 'Delete Invoice'}
          </button>
        </div>
      </Modal>
    </div>
  );
}
