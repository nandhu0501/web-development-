import { useEffect, useState, type FormEvent } from 'react';
import { Briefcase, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { api } from '../api';
import type { Client } from '../types';
import { formatCurrency, formatDate, todayIso } from '../utils/format';
import { Modal } from './Modal';

interface ClientsViewProps {
  refreshSignal: number;
  onMutated: () => void;
  onAddGigForClient: (clientId: number) => void;
}

export function ClientsView({ refreshSignal, onMutated, onAddGigForClient }: ClientsViewProps) {
  const [clients, setClients] = useState<Client[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<Client | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Client | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [company, setCompany] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [hourlyRate, setHourlyRate] = useState('140');

  useEffect(() => {
    setLoading(true);
    setError(null);
    api
      .getClients(search)
      .then(setClients)
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load clients.'))
      .finally(() => setLoading(false));
  }, [search, refreshSignal]);

  const openNewModal = () => {
    setEditingClient(null);
    setName('');
    setCompany('');
    setEmail('');
    setPhone('');
    setHourlyRate('140');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (client: Client) => {
    setEditingClient(client);
    setName(client.name);
    setCompany(client.company);
    setEmail(client.email);
    setPhone(client.phone);
    setHourlyRate(String(client.hourly_rate));
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      const payload = {
        name: name.trim(),
        company: company.trim(),
        email: email.trim(),
        phone: phone.trim(),
        hourly_rate: Number(hourlyRate),
      };
      if (editingClient) {
        await api.updateClient(editingClient.client_id, payload);
      } else {
        await api.createClient({ ...payload, created_at: todayIso() });
      }
      setModalOpen(false);
      onMutated();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save client.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    setError(null);
    try {
      await api.deleteClient(deleteTarget.client_id);
      setDeleteTarget(null);
      onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete client.');
      setDeleteTarget(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-5 py-3.5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search clients by name, company, email..."
            aria-label="Search clients"
            className="w-72 rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
          />
        </div>

        <button
          type="button"
          onClick={openNewModal}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Add Client</span>
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-white px-4 py-3 text-xs text-red-700">
          {error}
        </div>
      )}

      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-6 py-3.5 text-xs text-slate-500 tabular-nums">
          <strong className="font-semibold text-slate-900">{clients.length}</strong> client accounts
        </div>

        {loading && clients.length === 0 ? (
          <div className="space-y-2 p-6">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-10 animate-pulse rounded bg-slate-100" />
            ))}
          </div>
        ) : clients.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm text-slate-600">No clients found.</p>
            <button
              type="button"
              onClick={openNewModal}
              className="mt-3 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
            >
              Add First Client
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="px-5 py-2.5">Company &amp; Contact</th>
                  <th className="px-5 py-2.5">Email &amp; Phone</th>
                  <th className="px-5 py-2.5 text-right">Default Rate</th>
                  <th className="px-5 py-2.5 text-right">Gigs</th>
                  <th className="px-5 py-2.5 text-right">Total Collected</th>
                  <th className="px-5 py-2.5">Client Since</th>
                  <th className="px-5 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {clients.map((client) => (
                  <tr key={client.client_id} className="hover:bg-slate-50/80">
                    <td className="px-5 py-3">
                      <div className="font-medium text-slate-900">{client.company}</div>
                      <div className="text-xs text-slate-500">{client.name}</div>
                    </td>
                    <td className="px-5 py-3">
                      <div className="text-xs text-slate-700">{client.email}</div>
                      <div className="font-mono text-[11px] text-slate-500">
                        {client.phone || '—'}
                      </div>
                    </td>
                    <td className="px-5 py-3 text-right font-mono text-xs text-slate-700 whitespace-nowrap tabular-nums">
                      {formatCurrency(client.hourly_rate)}/hr
                    </td>
                    <td className="px-5 py-3 text-right font-mono text-xs text-slate-600 tabular-nums">
                      {client.gig_count ?? 0}
                    </td>
                    <td className="px-5 py-3 text-right font-mono text-xs font-semibold text-slate-900 whitespace-nowrap tabular-nums">
                      {formatCurrency(client.total_paid ?? 0)}
                    </td>
                    <td className="px-5 py-3 font-mono text-xs text-slate-500 whitespace-nowrap tabular-nums">
                      {formatDate(client.created_at)}
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => onAddGigForClient(client.client_id)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                        >
                          <Briefcase className="h-3 w-3" />
                          <span>New Gig</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(client)}
                          aria-label={`Edit ${client.company}`}
                          className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(client)}
                          aria-label={`Delete ${client.company}`}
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
        title={editingClient ? 'Edit Client' : 'Add Client'}
        subtitle="Store client contact information and default hourly billing rate"
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor="client-name">
                Contact Name
              </label>
              <input
                id="client-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Elena Rostova"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor="client-company">
                Company
              </label>
              <input
                id="client-company"
                type="text"
                required
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                placeholder="e.g. Northstar Logistics"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor="client-email">
              Email Address
            </label>
            <input
              id="client-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="billing@company.com"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor="client-phone">
                Phone (Optional)
              </label>
              <input
                id="client-phone"
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+1 (415) 555-0192"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor="client-rate">
                Default Rate ($/hr)
              </label>
              <input
                id="client-rate"
                type="number"
                step="0.01"
                min="1"
                required
                value={hourlyRate}
                onChange={(e) => setHourlyRate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
              />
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
              {saving ? 'Saving...' : editingClient ? 'Save Changes' : 'Add Client'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(deleteTarget)}
        title="Delete Client"
        subtitle="Clients with existing gigs cannot be removed due to foreign key constraints."
        onClose={() => setDeleteTarget(null)}
        maxWidthClass="max-w-md"
      >
        <p className="text-sm text-slate-700">
          Delete client <strong>{deleteTarget?.company}</strong> ({deleteTarget?.name})?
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
            {saving ? 'Deleting...' : 'Delete Client'}
          </button>
        </div>
      </Modal>
    </div>
  );
}
