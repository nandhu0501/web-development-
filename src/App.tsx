import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Briefcase,
  CreditCard,
  Database,
  FileText,
  LayoutDashboard,
  Menu,
  Plus,
  Search,
  Users,
  X,
} from 'lucide-react';
import { api } from './api';
import { ClientsView } from './components/ClientsView';
import { GigsView } from './components/GigsView';
import { InvoicesView } from './components/InvoicesView';
import { OverviewView } from './components/OverviewView';
import { PaymentsView } from './components/PaymentsView';
import { ReportsView } from './components/ReportsView';
import { SqlExplorerView } from './components/SqlExplorerView';
import type {
  Client,
  DashboardData,
  Gig,
  Invoice,
  NavSection,
  SearchResults,
} from './types';
import { formatCurrency } from './utils/format';

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'gigs', label: 'Gigs', icon: Briefcase },
  { id: 'clients', label: 'Clients', icon: Users },
  { id: 'invoices', label: 'Invoices', icon: FileText },
  { id: 'payments', label: 'Payments', icon: CreditCard },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
  { id: 'sql', label: 'SQLite Explorer', icon: Database },
];

const SECTION_TITLES: Record<NavSection, string> = {
  overview: 'Earnings Overview',
  gigs: 'Freelance Gigs',
  clients: 'Clients',
  invoices: 'Invoices',
  payments: 'Payments Ledger',
  reports: 'Monthly & Receivables Reports',
  sql: 'SQLite Schema & Query Explorer',
};

export default function App() {
  const [section, setSection] = useState<NavSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [gigs, setGigs] = useState<Gig[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loadingDash, setLoadingDash] = useState(true);
  const [dashError, setDashError] = useState<string | null>(null);
  const [refreshSignal, setRefreshSignal] = useState(0);

  // Cross-view creation triggers
  const [preselectedClientId, setPreselectedClientId] = useState<number | null>(null);
  const [openGigModalSignal, setOpenGigModalSignal] = useState(0);

  const [preselectedGig, setPreselectedGig] = useState<Gig | null>(null);
  const [openInvoiceModalSignal, setOpenInvoiceModalSignal] = useState(0);

  const [preselectedInvoice, setPreselectedInvoice] = useState<Invoice | null>(null);
  const [openPaymentModalSignal, setOpenPaymentModalSignal] = useState(0);

  // Global search
  const [globalQuery, setGlobalQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResults | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);

  const refreshCore = useCallback(async () => {
    setLoadingDash(true);
    setDashError(null);
    try {
      const [dashData, clientRows, gigRows, invoiceRows] = await Promise.all([
        api.getDashboard(),
        api.getClients(),
        api.getGigs(),
        api.getInvoices(),
      ]);
      setDashboard(dashData);
      setClients(clientRows);
      setGigs(gigRows);
      setInvoices(invoiceRows);
    } catch (err) {
      setDashError(err instanceof Error ? err.message : 'Failed to load data.');
    } finally {
      setLoadingDash(false);
    }
  }, []);

  useEffect(() => {
    refreshCore();
  }, [refreshCore, refreshSignal]);

  const triggerRefresh = () => setRefreshSignal((prev) => prev + 1);

  useEffect(() => {
    const q = globalQuery.trim();
    if (!q) {
      setSearchResults(null);
      return;
    }
    const timer = window.setTimeout(() => {
      api
        .searchAll(q)
        .then((res) => {
          setSearchResults(res);
          setSearchOpen(true);
        })
        .catch(() => {});
    }, 180);
    return () => window.clearTimeout(timer);
  }, [globalQuery]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleOpenNewGig = (clientId?: number) => {
    setPreselectedClientId(clientId ?? null);
    setSection('gigs');
    setOpenGigModalSignal((n) => n + 1);
  };

  const handleCreateInvoiceFromGig = (gig: Gig) => {
    setPreselectedGig(gig);
    setSection('invoices');
    setOpenInvoiceModalSignal((n) => n + 1);
  };

  const handleQuickRecordPayment = (invoice: Invoice) => {
    setPreselectedInvoice(invoice);
    setSection('payments');
    setOpenPaymentModalSignal((n) => n + 1);
  };

  const navigateTo = (target: NavSection) => {
    setSection(target);
    setMobileMenuOpen(false);
  };

  const totalSearchHits = searchResults
    ? searchResults.clients.length +
      searchResults.gigs.length +
      searchResults.invoices.length +
      searchResults.payments.length
    : 0;

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900 lg:flex">
      {/* Mobile Sidebar Overlay */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/40 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar Navigation (248px) */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-[248px] shrink-0 flex-col border-r border-slate-200 bg-white transition-transform duration-150 lg:static lg:translate-x-0 print:hidden ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5">
          <button
            type="button"
            onClick={() => navigateTo('overview')}
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            LedgerWork
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav aria-label="Primary navigation" className="flex-1 space-y-1 px-3 py-4">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Live SQLite Ledger Summary */}
        {dashboard && (
          <div className="border-t border-slate-200 px-5 py-4 text-xs">
            <div className="flex items-center justify-between text-slate-500">
              <span>Collected</span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {formatCurrency(dashboard.summary.totalEarnings)}
              </span>
            </div>
            <div className="mt-2 flex items-center justify-between text-slate-500">
              <span>Open Receivables</span>
              <span className="font-mono font-semibold text-[#D97706] tabular-nums">
                {formatCurrency(
                  dashboard.summary.pendingAmount + dashboard.summary.overdueAmount
                )}
              </span>
            </div>
          </div>
        )}
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Workspace Header */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6 lg:px-8 print:hidden">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-md p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm whitespace-nowrap truncate">
              <span className="hidden text-slate-400 sm:inline">LedgerWork</span>
              <span className="hidden text-slate-300 sm:inline" aria-hidden="true">
                /
              </span>
              <h1 className="truncate font-semibold text-slate-900">
                {SECTION_TITLES[section]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {/* Global Record Search */}
            <div ref={searchBoxRef} className="relative hidden md:block">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={globalQuery}
                onFocus={() => {
                  if (searchResults) setSearchOpen(true);
                }}
                onChange={(e) => setGlobalQuery(e.target.value)}
                placeholder="Search all records..."
                aria-label="Search all freelance records"
                className="w-64 rounded-lg border border-slate-300 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:bg-white focus:outline-none"
              />

              {searchOpen && searchResults && globalQuery.trim() !== '' && (
                <div className="absolute right-0 mt-2 w-96 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg">
                  <div className="border-b border-slate-100 bg-slate-50 px-4 py-2 text-[11px] font-medium text-slate-500">
                    {totalSearchHits} matching records
                  </div>
                  {totalSearchHits === 0 ? (
                    <p className="px-4 py-6 text-center text-xs text-slate-500">
                      No matching clients, gigs, invoices, or payments.
                    </p>
                  ) : (
                    <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto text-xs">
                      {searchResults.gigs.map((g) => (
                        <button
                          key={`g-${g.gig_id}`}
                          type="button"
                          onClick={() => {
                            setSearchOpen(false);
                            navigateTo('gigs');
                          }}
                          className="flex w-full items-center justify-between px-4 py-2.5 text-left hover:bg-slate-50"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-medium text-slate-900">{g.title}</p>
                            <p className="truncate text-[11px] text-slate-500">
                              Gig · {g.client_company} · {g.status}
                            </p>
                          </div>
                          <span className="ml-3 font-mono font-semibold text-slate-700 tabular-nums">
                            {formatCurrency(g.rate * g.hours)}
                          </span>
                        </button>
                      ))}

                      {searchResults.clients.map((c) => (
                        <button
                          key={`c-${c.client_id}`}
                          type="button"
                          onClick={() => {
                            setSearchOpen(false);
                            navigateTo('clients');
                          }}
                          className="flex w-full items-center justify-between px-4 py-2.5 text-left hover:bg-slate-50"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-medium text-slate-900">{c.company}</p>
                            <p className="truncate text-[11px] text-slate-500">
                              Client · {c.name}
                            </p>
                          </div>
                          <span className="ml-3 font-mono text-slate-600 tabular-nums">
                            {formatCurrency(c.hourly_rate)}/hr
                          </span>
                        </button>
                      ))}

                      {searchResults.invoices.map((inv) => (
                        <button
                          key={`i-${inv.invoice_id}`}
                          type="button"
                          onClick={() => {
                            setSearchOpen(false);
                            navigateTo('invoices');
                          }}
                          className="flex w-full items-center justify-between px-4 py-2.5 text-left hover:bg-slate-50"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-mono font-medium text-slate-900">
                              {inv.invoice_number}
                            </p>
                            <p className="truncate text-[11px] text-slate-500">
                              Invoice · {inv.client_company} · {inv.status}
                            </p>
                          </div>
                          <span className="ml-3 font-mono font-semibold text-slate-700 tabular-nums">
                            {formatCurrency(inv.amount)}
                          </span>
                        </button>
                      ))}

                      {searchResults.payments.map((p) => (
                        <button
                          key={`p-${p.payment_id}`}
                          type="button"
                          onClick={() => {
                            setSearchOpen(false);
                            navigateTo('payments');
                          }}
                          className="flex w-full items-center justify-between px-4 py-2.5 text-left hover:bg-slate-50"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-medium text-slate-900">
                              {p.invoice_number} · {p.payment_method}
                            </p>
                            <p className="truncate text-[11px] text-slate-500">
                              Payment · {p.client_company}
                            </p>
                          </div>
                          <span className="ml-3 font-mono font-semibold text-[#16A34A] tabular-nums">
                            {formatCurrency(p.amount_paid)}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => handleOpenNewGig()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New Gig</span>
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="mx-auto w-full max-w-[1360px] flex-1 p-4 sm:p-6 lg:p-8">
          {section === 'overview' && (
            <OverviewView
              data={dashboard}
              loading={loadingDash}
              error={dashError}
              onNavigate={navigateTo}
              onQuickRecordPayment={handleQuickRecordPayment}
              onOpenNewGig={() => handleOpenNewGig()}
            />
          )}

          {section === 'gigs' && (
            <GigsView
              clients={clients}
              refreshSignal={refreshSignal}
              preselectedClientId={preselectedClientId}
              openCreateSignal={openGigModalSignal}
              onMutated={triggerRefresh}
              onCreateInvoiceFromGig={handleCreateInvoiceFromGig}
            />
          )}

          {section === 'clients' && (
            <ClientsView
              refreshSignal={refreshSignal}
              onMutated={triggerRefresh}
              onAddGigForClient={(cid) => handleOpenNewGig(cid)}
            />
          )}

          {section === 'invoices' && (
            <InvoicesView
              gigs={gigs}
              refreshSignal={refreshSignal}
              preselectedGig={preselectedGig}
              openCreateSignal={openInvoiceModalSignal}
              onMutated={triggerRefresh}
              onRecordPaymentForInvoice={handleQuickRecordPayment}
            />
          )}

          {section === 'payments' && (
            <PaymentsView
              invoices={invoices}
              refreshSignal={refreshSignal}
              preselectedInvoice={preselectedInvoice}
              openCreateSignal={openPaymentModalSignal}
              onMutated={triggerRefresh}
            />
          )}

          {section === 'reports' && (
            <ReportsView
              refreshSignal={refreshSignal}
              onQuickRecordPayment={handleQuickRecordPayment}
            />
          )}

          {section === 'sql' && <SqlExplorerView />}
        </main>
      </div>
    </div>
  );
}
