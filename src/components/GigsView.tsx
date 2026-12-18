import { useEffect, useState, type FormEvent } from 'react';
import { FileText, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { api } from '../api';
import type { Client, Gig, GigStatus } from '../types';
import { addDaysIso, formatCurrency, formatDate, formatNumber, todayIso } from '../utils/format';
import { Modal } from './Modal';
import { StatusText } from './StatusText';

interface GigsViewProps {
  clients: Client[];
  refreshSignal: number;
  preselectedClientId?: number | null;
  openCreateSignal?: number;
  onMutated: () => void;
  onCreateInvoiceFromGig: (gig: Gig) => void;
}

const GIG_STATUSES: Array<'All' | GigStatus> = ['All', 'Active', 'Completed', 'On Hold', 'Cancelled'];
const CATEGORY_SUGGESTIONS = [
  'Web Engineering',
  'Full-Stack',
  'UI Architecture',
  'Backend & SQL',
  'Data Pipeline',
  'Design System',
  'Consulting',
];

export function GigsView({
  clients,
  refreshSignal,
  preselectedClientId,
  openCreateSignal,
  onMutated,
  onCreateInvoiceFromGig,
}: GigsViewProps) {
  const [gigs, setGigs] = useState<Gig[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | GigStatus>('All');
  const [clientFilter, setClientFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingGig, setEditingGig] = useState<Gig | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Gig | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Form fields
  const [clientId, setClientId] = useState<string>('');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Web Engineering');
  const [rate, setRate] = useState('140');
  const [hours, setHours] = useState('20');
  const [startDate, setStartDate] = useState(todayIso());
  const [dueDate, setDueDate] = useState(addDaysIso(todayIso(), 21));
  const [status, setStatus] = useState<GigStatus>('Active');
  const [notes, setNotes] = useState('');

  const loadGigs = async () => {
    setLoading(true);
    setError(null);
    try {
      const rows = await api.getGigs({
        search,
        status: statusFilter,
        client_id: clientFilter,
      });
      setGigs(rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load gigs.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadGigs();
  }, [search, statusFilter, clientFilter, refreshSignal]);

  useEffect(() => {
    if (openCreateSignal && openCreateSignal > 0) {
      openNewModal(preselectedClientId ?? undefined);
    }
  }, [openCreateSignal]);

  const openNewModal = (presetClientId?: number) => {
    setEditingGig(null);
    const chosenClient =
      clients.find((c) => c.client_id === presetClientId) ?? clients[0];
    setClientId(chosenClient ? String(chosenClient.client_id) : '');
    setTitle('');
    setCategory('Web Engineering');
    setRate(chosenClient ? String(chosenClient.hourly_rate) : '140');
    setHours('20');
    const today = todayIso();
    setStartDate(today);
    setDueDate(addDaysIso(today, 21));
    setStatus('Active');
    setNotes('');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (gig: Gig) => {
    setEditingGig(gig);
    setClientId(String(gig.client_id));
    setTitle(gig.title);
    setCategory(gig.category);
    setRate(String(gig.rate));
    setHours(String(gig.hours));
    setStartDate(gig.start_date);
    setDueDate(gig.due_date);
    setStatus(gig.status);
    setNotes(gig.notes);
    setFormError(null);
    setModalOpen(true);
  };

  const handleClientChange = (newClientId: string) => {
    setClientId(newClientId);
    if (!editingGig) {
      const found = clients.find((c) => String(c.client_id) === newClientId);
      if (found) setRate(String(found.hourly_rate));
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      const payload = {
        client_id: Number(clientId),
        title: title.trim(),
        category: category.trim(),
        rate: Number(rate),
        hours: Number(hours),
        start_date: startDate,
        due_date: dueDate,
        status,
        notes: notes.trim(),
      };
      if (editingGig) {
        await api.updateGig(editingGig.gig_id, payload);
      } else {
        await api.createGig(payload);
      }
      setModalOpen(false);
      onMutated();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save gig.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await api.deleteGig(deleteTarget.gig_id);
      setDeleteTarget(null);
      onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete gig.');
      setDeleteTarget(null);
    } finally {
      setSaving(false);
    }
  };

  const totalProjected = gigs.reduce((acc, g) => acc + g.rate * g.hours, 0);
  const totalHours = gigs.reduce((acc, g) => acc + g.hours, 0);

  return (
    <div className="space-y-5">
      {/* Filter & Action Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search gigs, categories, clients..."
              aria-label="Search gigs"
              className="w-60 rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
            {GIG_STATUSES.map((s) => (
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

          <select
            aria-label="Filter gigs by client"
            value={clientFilter}
            onChange={(e) => setClientFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-700 focus:border-slate-900 focus:outline-none"
          >
            <option value="">All Clients</option>
            {clients.map((c) => (
              <option key={c.client_id} value={String(c.client_id)}>
                {c.company}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={() => openNewModal()}
          disabled={clients.length === 0}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Add Gig</span>
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-white px-4 py-3 text-xs text-red-700">
          {error}
        </div>
      )}

      {/* Gigs Table */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-6 py-3.5">
          <div className="text-xs text-slate-500 tabular-nums">
            Showing <strong className="font-semibold text-slate-900">{gigs.length}</strong> gigs{' '}
            <span aria-hidden="true">·</span> {formatNumber(totalHours, 1)} hrs{' '}
            <span aria-hidden="true">·</span>{' '}
            <strong className="font-mono text-slate-900">{formatCurrency(totalProjected)}</strong>{' '}
            total value
          </div>
        </div>

        {loading && gigs.length === 0 ? (
          <div className="space-y-2 p-6">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-10 animate-pulse rounded bg-slate-100" />
            ))}
          </div>
        ) : gigs.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm text-slate-600">
              {clients.length === 0
                ? 'Add a client first before logging your first freelance gig.'
                : 'No gigs match your current search or filter.'}
            </p>
            {clients.length > 0 && (
              <button
                type="button"
                onClick={() => openNewModal()}
                className="mt-3 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
              >
                Add First Gig
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="px-5 py-2.5">Gig &amp; Category</th>
                  <th className="px-5 py-2.5">Client</th>
                  <th className="px-5 py-2.5 text-right">Rate</th>
                  <th className="px-5 py-2.5 text-right">Hours</th>
                  <th className="px-5 py-2.5 text-right">Value</th>
                  <th className="px-5 py-2.5">Timeline</th>
                  <th className="px-5 py-2.5">Status</th>
                  <th className="px-5 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {gigs.map((gig) => (
                  <tr key={gig.gig_id} className="hover:bg-slate-50/80">
                    <td className="px-5 py-3">
                      <div className="font-medium text-slate-900">{gig.title}</div>
                      <div className="text-xs text-slate-500">
                        {gig.category}
                        {gig.notes ? ` · ${gig.notes}` : ''}
                      </div>
                    </td>
                    <td className="px-5 py-3">
                      <div className="text-sm text-slate-900">{gig.client_company}</div>
                      <div className="text-xs text-slate-500">{gig.client_name}</div>
                    </td>
                    <td className="px-5 py-3 text-right font-mono text-xs text-slate-600 whitespace-nowrap tabular-nums">
                      {formatCurrency(gig.rate)}/hr
                    </td>
                    <td className="px-5 py-3 text-right font-mono text-xs text-slate-600 whitespace-nowrap tabular-nums">
                      {formatNumber(gig.hours, 1)}
                    </td>
                    <td className="px-5 py-3 text-right font-mono text-xs font-semibold text-slate-900 whitespace-nowrap tabular-nums">
                      {formatCurrency(gig.rate * gig.hours)}
                    </td>
                    <td className="px-5 py-3 font-mono text-xs text-slate-500 whitespace-nowrap tabular-nums">
                      {formatDate(gig.start_date)} – {formatDate(gig.due_date)}
                    </td>
                    <td className="px-5 py-3 whitespace-nowrap">
                      <StatusText status={gig.status} />
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => onCreateInvoiceFromGig(gig)}
                          title="Create invoice for this gig"
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                        >
                          <FileText className="h-3 w-3" />
                          <span>Invoice</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(gig)}
                          aria-label={`Edit ${gig.title}`}
                          className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(gig)}
                          aria-label={`Delete ${gig.title}`}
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

      {/* Add / Edit Gig Modal */}
      <Modal
        open={modalOpen}
        title={editingGig ? 'Edit Freelance Gig' : 'Add Freelance Gig'}
        subtitle="Track scope, hourly rate, hours logged, and delivery timeline"
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {formError}
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor="gig-client">
              Client
            </label>
            <select
              id="gig-client"
              required
              value={clientId}
              onChange={(e) => handleClientChange(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
            >
              {clients.map((c) => (
                <option key={c.client_id} value={String(c.client_id)}>
                  {c.company} ({c.name})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor="gig-title">
              Gig Title
            </label>
            <input
              id="gig-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Analytics Dashboard Refactor"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor="gig-cat">
                Category
              </label>
              <input
                id="gig-cat"
                type="text"
                list="gig-category-options"
                required
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
              />
              <datalist id="gig-category-options">
                {CATEGORY_SUGGESTIONS.map((cat) => (
                  <option key={cat} value={cat} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor="gig-status">
                Status
              </label>
              <select
                id="gig-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as GigStatus)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
              >
                <option value="Active">Active</option>
                <option value="Completed">Completed</option>
                <option value="On Hold">On Hold</option>
                <option value="Cancelled">Cancelled</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor="gig-rate">
                Rate ($/hr)
              </label>
              <input
                id="gig-rate"
                type="number"
                step="0.01"
                min="1"
                required
                value={rate}
                onChange={(e) => setRate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor="gig-hours">
                Hours
              </label>
              <input
                id="gig-hours"
                type="number"
                step="0.5"
                min="0.5"
                required
                value={hours}
                onChange={(e) => setHours(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
              />
            </div>
            <div>
              <span className="mb-1 block text-xs font-medium text-slate-700">Estimated Total</span>
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                {formatCurrency((Number(rate) || 0) * (Number(hours) || 0))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor="gig-start">
                Start Date
              </label>
              <input
                id="gig-start"
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor="gig-due">
                Due Date
              </label>
              <input
                id="gig-due"
                type="date"
                required
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor="gig-notes">
              Notes
            </label>
            <textarea
              id="gig-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Deliverables, milestones, or billing notes"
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
              {saving ? 'Saving...' : editingGig ? 'Save Changes' : 'Create Gig'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        title="Delete Freelance Gig"
        subtitle="Linked invoices and payments will also be removed."
        onClose={() => setDeleteTarget(null)}
        maxWidthClass="max-w-md"
      >
        <p className="text-sm text-slate-700">
          Are you sure you want to delete <strong>{deleteTarget?.title}</strong>?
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
            {saving ? 'Deleting...' : 'Delete Gig'}
          </button>
        </div>
      </Modal>
    </div>
  );
}
