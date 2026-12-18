import { useEffect, useState, type FormEvent } from 'react';
import { Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { api } from '../api';
import type { Invoice, Payment } from '../types';
import { formatCurrency, formatDate, todayIso } from '../utils/format';
import { Modal } from './Modal';
import { StatusText } from './StatusText';

interface PaymentsViewProps {
  invoices: Invoice[];
  refreshSignal: number;
  preselectedInvoice?: Invoice | null;
  openCreateSignal?: number;
  onMutated: () => void;
}

const METHODS = ['All', 'Bank Transfer', 'Stripe', 'Wire', 'PayPal', 'Check'];

export function PaymentsView({
  invoices,
  refreshSignal,
  preselectedInvoice,
  openCreateSignal,
  onMutated,
}: PaymentsViewProps) {
  const [payments, setPayments] = useState<Payment[]>([]);
  const [search, setSearch] = useState('');
  const [methodFilter, setMethodFilter] = useState('All');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingPayment, setEditingPayment] = useState<Payment | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Payment | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [invoiceId, setInvoiceId] = useState('');
  const [amountPaid, setAmountPaid] = useState('');
  const [paymentDate, setPaymentDate] = useState(todayIso());
  const [paymentMethod, setPaymentMethod] = useState('Bank Transfer');
  const [referenceNote, setReferenceNote] = useState('');

  useEffect(() => {
    setLoading(true);
    setError(null);
    api
      .getPayments({ search, method: methodFilter })
      .then(setPayments)
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load payments.'))
      .finally(() => setLoading(false));
  }, [search, methodFilter, refreshSignal]);

  useEffect(() => {
    if (openCreateSignal && openCreateSignal > 0) {
      openNewModal(preselectedInvoice ?? undefined);
    }
  }, [openCreateSignal]);

  const openNewModal = (presetInv?: Invoice) => {
    setEditingPayment(null);
    const unpaid = invoices.find((i) => i.status !== 'Paid');
    const chosen = presetInv ?? unpaid ?? invoices[0];
    setInvoiceId(chosen ? String(chosen.invoice_id) : '');
    const defaultAmt = chosen ? (chosen.balance_due ?? chosen.amount) : 0;
    setAmountPaid(defaultAmt > 0 ? String(defaultAmt.toFixed(2)) : '');
    setPaymentDate(todayIso());
    setPaymentMethod('Bank Transfer');
    setReferenceNote('');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (p: Payment) => {
    setEditingPayment(p);
    setInvoiceId(String(p.invoice_id));
    setAmountPaid(String(p.amount_paid));
    setPaymentDate(p.payment_date);
    setPaymentMethod(p.payment_method);
    setReferenceNote(p.reference_note);
    setFormError(null);
    setModalOpen(true);
  };

  const handleInvoiceSelect = (nextInvId: string) => {
    setInvoiceId(nextInvId);
    if (!editingPayment) {
      const found = invoices.find((i) => String(i.invoice_id) === nextInvId);
      if (found) {
        const due = found.balance_due ?? found.amount;
        setAmountPaid(due > 0 ? String(due.toFixed(2)) : String(found.amount.toFixed(2)));
      }
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      const payload = {
        invoice_id: Number(invoiceId),
        amount_paid: Number(amountPaid),
        payment_date: paymentDate,
        payment_method: paymentMethod,
        reference_note: referenceNote.trim(),
      };
      if (editingPayment) {
        await api.updatePayment(editingPayment.payment_id, payload);
      } else {
        await api.createPayment(payload);
      }
      setModalOpen(false);
      onMutated();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save payment.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await api.deletePayment(deleteTarget.payment_id);
      setDeleteTarget(null);
      onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete payment.');
      setDeleteTarget(null);
    } finally {
      setSaving(false);
    }
  };

  const totalCollected = payments.reduce((acc, p) => acc + p.amount_paid, 0);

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
              placeholder="Search invoice #, client, reference..."
              aria-label="Search payments"
              className="w-60 rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
            {METHODS.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMethodFilter(m)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  methodFilter === m
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={() => openNewModal()}
          disabled={invoices.length === 0}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Record Payment</span>
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-white px-4 py-3 text-xs text-red-700">
          {error}
        </div>
      )}

      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-6 py-3.5 text-xs text-slate-500 tabular-nums">
          <strong className="font-semibold text-slate-900">{payments.length}</strong> payment entries{' '}
          <span aria-hidden="true">·</span>{' '}
          <strong className="font-mono text-[#16A34A]">{formatCurrency(totalCollected)}</strong>{' '}
          collected
        </div>

        {loading && payments.length === 0 ? (
          <div className="space-y-2 p-6">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-10 animate-pulse rounded bg-slate-100" />
            ))}
          </div>
        ) : payments.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm text-slate-600">No payments recorded matching your filter.</p>
            {invoices.length > 0 && (
              <button
                type="button"
                onClick={() => openNewModal()}
                className="mt-3 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
              >
                Record First Payment
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="px-5 py-2.5">Payment Date</th>
                  <th className="px-5 py-2.5">Invoice #</th>
                  <th className="px-5 py-2.5">Client &amp; Gig</th>
                  <th className="px-5 py-2.5">Method</th>
                  <th className="px-5 py-2.5">Reference Note</th>
                  <th className="px-5 py-2.5">Invoice State</th>
                  <th className="px-5 py-2.5 text-right">Amount Paid</th>
                  <th className="px-5 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payments.map((p) => (
                  <tr key={p.payment_id} className="hover:bg-slate-50/80">
                    <td className="px-5 py-3 font-mono text-xs text-slate-600 whitespace-nowrap tabular-nums">
                      {formatDate(p.payment_date)}
                    </td>
                    <td className="px-5 py-3 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                      {p.invoice_number}
                    </td>
                    <td className="px-5 py-3">
                      <div className="font-medium text-slate-900">{p.client_company}</div>
                      <div className="text-xs text-slate-500">{p.gig_title}</div>
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-700 whitespace-nowrap">
                      {p.payment_method}
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-500">
                      {p.reference_note || '—'}
                    </td>
                    <td className="px-5 py-3 whitespace-nowrap">
                      <StatusText status={p.invoice_status ?? 'Paid'} />
                    </td>
                    <td className="px-5 py-3 text-right font-mono text-xs font-semibold text-[#16A34A] whitespace-nowrap tabular-nums">
                      {formatCurrency(p.amount_paid)}
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(p)}
                          aria-label={`Edit payment ${p.payment_id}`}
                          className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(p)}
                          aria-label={`Delete payment ${p.payment_id}`}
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
        title={editingPayment ? 'Edit Payment' : 'Record Payment'}
        subtitle="Recording a payment automatically recalculates the linked invoice status"
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {formError}
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor="pay-invoice">
              Invoice
            </label>
            <select
              id="pay-invoice"
              required
              value={invoiceId}
              onChange={(e) => handleInvoiceSelect(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
            >
              {invoices.map((inv) => (
                <option key={inv.invoice_id} value={String(inv.invoice_id)}>
                  {inv.invoice_number} — {inv.client_company} (Due:{' '}
                  {formatCurrency(inv.balance_due ?? inv.amount)})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor="pay-amount">
                Amount Paid ($)
              </label>
              <input
                id="pay-amount"
                type="number"
                step="0.01"
                min="0.01"
                required
                value={amountPaid}
                onChange={(e) => setAmountPaid(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor="pay-date">
                Payment Date
              </label>
              <input
                id="pay-date"
                type="date"
                required
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor="pay-method">
              Payment Method
            </label>
            <select
              id="pay-method"
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
            >
              <option value="Bank Transfer">Bank Transfer</option>
              <option value="Stripe">Stripe</option>
              <option value="Wire">Wire</option>
              <option value="PayPal">PayPal</option>
              <option value="Check">Check</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor="pay-note">
              Reference Note (Optional)
            </label>
            <input
              id="pay-note"
              type="text"
              value={referenceNote}
              onChange={(e) => setReferenceNote(e.target.value)}
              placeholder="e.g. ACH Batch #409 or transaction ID"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
            />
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
              {saving ? 'Saving...' : editingPayment ? 'Save Changes' : 'Record Payment'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(deleteTarget)}
        title="Delete Payment"
        subtitle="The linked invoice balance and status will automatically update."
        onClose={() => setDeleteTarget(null)}
        maxWidthClass="max-w-md"
      >
        <p className="text-sm text-slate-700">
          Remove payment of <strong>{deleteTarget ? formatCurrency(deleteTarget.amount_paid) : ''}</strong>{' '}
          for invoice <strong>{deleteTarget?.invoice_number}</strong>?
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
            {saving ? 'Deleting...' : 'Delete Payment'}
          </button>
        </div>
      </Modal>
    </div>
  );
}
