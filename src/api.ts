import type {
  Client,
  DashboardData,
  Gig,
  Invoice,
  MonthlyReportData,
  Payment,
  PendingReportData,
  SearchResults,
} from './types';

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers ?? {}),
    },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof data?.error === 'string' ? data.error : `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  getDashboard: () => request<DashboardData>('/api/dashboard'),

  searchAll: (q: string) =>
    request<SearchResults>(`/api/search?q=${encodeURIComponent(q)}`),

  // Clients
  getClients: (search = '') =>
    request<Client[]>(`/api/clients?search=${encodeURIComponent(search)}`),
  createClient: (payload: Omit<Client, 'client_id' | 'gig_count' | 'invoice_count' | 'total_paid'>) =>
    request<Client>('/api/clients', { method: 'POST', body: JSON.stringify(payload) }),
  updateClient: (
    id: number,
    payload: Omit<Client, 'client_id' | 'created_at' | 'gig_count' | 'invoice_count' | 'total_paid'>
  ) => request<Client>(`/api/clients/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteClient: (id: number) =>
    request<{ deleted: boolean }>(`/api/clients/${id}`, { method: 'DELETE' }),

  // Gigs
  getGigs: (params?: { search?: string; status?: string; client_id?: string }) => {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.status && params.status !== 'All') qs.set('status', params.status);
    if (params?.client_id) qs.set('client_id', params.client_id);
    return request<Gig[]>(`/api/gigs?${qs.toString()}`);
  },
  createGig: (payload: Omit<Gig, 'gig_id' | 'total_value' | 'client_name' | 'client_company' | 'invoice_count'>) =>
    request<Gig>('/api/gigs', { method: 'POST', body: JSON.stringify(payload) }),
  updateGig: (
    id: number,
    payload: Omit<Gig, 'gig_id' | 'total_value' | 'client_name' | 'client_company' | 'invoice_count'>
  ) => request<Gig>(`/api/gigs/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteGig: (id: number) =>
    request<{ deleted: boolean }>(`/api/gigs/${id}`, { method: 'DELETE' }),

  // Invoices
  getInvoices: (params?: { search?: string; status?: string }) => {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.status && params.status !== 'All') qs.set('status', params.status);
    return request<Invoice[]>(`/api/invoices?${qs.toString()}`);
  },
  createInvoice: (payload: {
    gig_id: number;
    invoice_number?: string;
    amount: number;
    issue_date: string;
    due_date: string;
    status: string;
  }) => request<Invoice>('/api/invoices', { method: 'POST', body: JSON.stringify(payload) }),
  updateInvoice: (
    id: number,
    payload: {
      gig_id: number;
      invoice_number: string;
      amount: number;
      issue_date: string;
      due_date: string;
      status: string;
    }
  ) => request<Invoice>(`/api/invoices/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteInvoice: (id: number) =>
    request<{ deleted: boolean }>(`/api/invoices/${id}`, { method: 'DELETE' }),

  // Payments
  getPayments: (params?: { search?: string; method?: string }) => {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.method && params.method !== 'All') qs.set('method', params.method);
    return request<Payment[]>(`/api/payments?${qs.toString()}`);
  },
  createPayment: (payload: {
    invoice_id: number;
    amount_paid: number;
    payment_date: string;
    payment_method: string;
    reference_note: string;
  }) => request<Payment>('/api/payments', { method: 'POST', body: JSON.stringify(payload) }),
  updatePayment: (
    id: number,
    payload: {
      invoice_id: number;
      amount_paid: number;
      payment_date: string;
      payment_method: string;
      reference_note: string;
    }
  ) => request<Payment>(`/api/payments/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deletePayment: (id: number) =>
    request<{ deleted: boolean }>(`/api/payments/${id}`, { method: 'DELETE' }),

  // Reports
  getMonthlyReport: (year = '') =>
    request<MonthlyReportData>(`/api/reports/monthly${year ? `?year=${encodeURIComponent(year)}` : ''}`),
  getPendingReport: () => request<PendingReportData>('/api/reports/pending'),

  // SQL Explorer
  getSqlSchema: () =>
    request<{ tables: Array<{ name: string; sql: string; rowCount: number }> }>('/api/sql/schema'),
  runSqlQuery: (sql: string) =>
    request<{ columns: string[]; rows: Array<Record<string, unknown>>; rowCount: number }>(
      '/api/sql/query',
      { method: 'POST', body: JSON.stringify({ sql }) }
    ),
};
