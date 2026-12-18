export type NavSection =
  | 'overview'
  | 'gigs'
  | 'clients'
  | 'invoices'
  | 'payments'
  | 'reports'
  | 'sql';

export interface Client {
  client_id: number;
  name: string;
  company: string;
  email: string;
  phone: string;
  hourly_rate: number;
  created_at: string;
  gig_count?: number;
  invoice_count?: number;
  total_paid?: number;
}

export type GigStatus = 'Active' | 'Completed' | 'On Hold' | 'Cancelled';

export interface Gig {
  gig_id: number;
  client_id: number;
  title: string;
  category: string;
  rate: number;
  hours: number;
  start_date: string;
  due_date: string;
  status: GigStatus;
  notes: string;
  total_value?: number;
  client_name?: string;
  client_company?: string;
  invoice_count?: number;
}

export type InvoiceStatus = 'Paid' | 'Pending' | 'Overdue';

export interface Invoice {
  invoice_id: number;
  gig_id: number;
  client_id: number;
  invoice_number: string;
  amount: number;
  issue_date: string;
  due_date: string;
  status: InvoiceStatus;
  client_name?: string;
  client_company?: string;
  gig_title?: string;
  paid_amount?: number;
  balance_due?: number;
  payment_count?: number;
}

export interface Payment {
  payment_id: number;
  invoice_id: number;
  amount_paid: number;
  payment_date: string;
  payment_method: string;
  reference_note: string;
  invoice_number?: string;
  invoice_amount?: number;
  invoice_status?: InvoiceStatus;
  client_name?: string;
  client_company?: string;
  gig_title?: string;
}

export interface DashboardData {
  summary: {
    totalEarnings: number;
    totalPaymentsCount: number;
    avgPaymentAmount: number;
    totalBilled: number;
    totalInvoicesCount: number;
    avgInvoiceAmount: number;
    pendingAmount: number;
    pendingInvoicesCount: number;
    overdueAmount: number;
    overdueInvoicesCount: number;
    paidInvoicesCount: number;
    totalGigsCount: number;
    activeGigsCount: number;
    avgGigValue: number;
    totalHoursLogged: number;
    totalClientsCount: number;
  };
  monthlyEarnings: Array<{
    month: string;
    collected: number;
    billed: number;
    payment_count: number;
    invoice_count: number;
    avg_payment: number;
  }>;
  pendingReceivables: Array<Invoice & { paid_amount: number; balance_due: number }>;
  topClients: Array<{
    client_id: number;
    name: string;
    company: string;
    hourly_rate: number;
    gig_count: number;
    total_paid: number;
  }>;
}

export interface MonthlyReportData {
  months: Array<{
    month: string;
    collected_total: number;
    payment_count: number;
    avg_payment: number;
    billed_total: number;
    invoice_count: number;
    avg_invoice: number;
  }>;
  categoryBreakdown: Array<{
    category: string;
    gig_count: number;
    total_hours: number;
    avg_rate: number;
    projected_value: number;
  }>;
  availableYears: string[];
}

export interface PendingReportData {
  items: Array<
    Invoice & {
      days_past_due: number;
      client_email: string;
      paid_amount: number;
      balance_due: number;
    }
  >;
  totals: Array<{
    status: string;
    count: number;
    total_due: number;
    avg_due: number;
  }>;
  asOfDate: string;
}

export interface SearchResults {
  clients: Array<Pick<Client, 'client_id' | 'name' | 'company' | 'email' | 'hourly_rate'>>;
  gigs: Array<
    Pick<Gig, 'gig_id' | 'title' | 'category' | 'rate' | 'hours' | 'status' | 'due_date' | 'client_name' | 'client_company'>
  >;
  invoices: Array<
    Pick<Invoice, 'invoice_id' | 'invoice_number' | 'amount' | 'due_date' | 'status' | 'client_name' | 'client_company' | 'gig_title'>
  >;
  payments: Array<
    Pick<Payment, 'payment_id' | 'amount_paid' | 'payment_date' | 'payment_method' | 'reference_note' | 'invoice_number' | 'client_company'>
  >;
}
