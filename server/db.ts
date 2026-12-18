import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'freelance_tracker.db');

fs.mkdirSync(DATA_DIR, { recursive: true });

export const db = new Database(DB_PATH);
db.pragma('foreign_keys = ON');
db.pragma('journal_mode = WAL');

export function getReadonlyDb() {
  const ro = new Database(DB_PATH, { readonly: true });
  return ro;
}

export function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS Clients (
      client_id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      company TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      hourly_rate REAL NOT NULL,
      created_at DATE NOT NULL
    );

    CREATE TABLE IF NOT EXISTS Gigs (
      gig_id INTEGER PRIMARY KEY AUTOINCREMENT,
      client_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      rate REAL NOT NULL,
      hours REAL NOT NULL,
      start_date DATE NOT NULL,
      due_date DATE NOT NULL,
      status TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      FOREIGN KEY (client_id) REFERENCES Clients(client_id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS Invoices (
      invoice_id INTEGER PRIMARY KEY AUTOINCREMENT,
      gig_id INTEGER NOT NULL,
      client_id INTEGER NOT NULL,
      invoice_number TEXT NOT NULL UNIQUE,
      amount REAL NOT NULL,
      issue_date DATE NOT NULL,
      due_date DATE NOT NULL,
      status TEXT NOT NULL,
      FOREIGN KEY (gig_id) REFERENCES Gigs(gig_id) ON DELETE CASCADE,
      FOREIGN KEY (client_id) REFERENCES Clients(client_id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS Payments (
      payment_id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_id INTEGER NOT NULL,
      amount_paid REAL NOT NULL,
      payment_date DATE NOT NULL,
      payment_method TEXT NOT NULL,
      reference_note TEXT NOT NULL DEFAULT '',
      FOREIGN KEY (invoice_id) REFERENCES Invoices(invoice_id) ON DELETE CASCADE
    );
  `);

  const countRow = db.prepare('SELECT COUNT(*) AS count FROM Clients').get() as { count: number };
  if (countRow.count === 0) {
    seedInitialData();
  }
  syncOverdueInvoices();
}

export function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function syncOverdueInvoices(): void {
  const today = todayIsoDate();
  db.prepare(
    `UPDATE Invoices
     SET status = 'Overdue'
     WHERE status = 'Pending' AND due_date < ?`
  ).run(today);
}

export function recalculateInvoiceStatus(invoiceId: number): void {
  const inv = db
    .prepare('SELECT invoice_id, amount, due_date FROM Invoices WHERE invoice_id = ?')
    .get(invoiceId) as { invoice_id: number; amount: number; due_date: string } | undefined;

  if (!inv) return;

  const payAgg = db
    .prepare('SELECT COALESCE(SUM(amount_paid), 0) AS total_paid FROM Payments WHERE invoice_id = ?')
    .get(invoiceId) as { total_paid: number };

  const today = todayIsoDate();
  let nextStatus = 'Pending';
  if (payAgg.total_paid >= inv.amount - 0.005) {
    nextStatus = 'Paid';
  } else if (inv.due_date < today) {
    nextStatus = 'Overdue';
  }

  db.prepare('UPDATE Invoices SET status = ? WHERE invoice_id = ?').run(nextStatus, invoiceId);
}

function seedInitialData() {
  const insertClient = db.prepare(
    `INSERT INTO Clients (name, company, email, phone, hourly_rate, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  );
  const insertGig = db.prepare(
    `INSERT INTO Gigs (client_id, title, category, rate, hours, start_date, due_date, status, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertInvoice = db.prepare(
    `INSERT INTO Invoices (gig_id, client_id, invoice_number, amount, issue_date, due_date, status)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );
  const insertPayment = db.prepare(
    `INSERT INTO Payments (invoice_id, amount_paid, payment_date, payment_method, reference_note)
     VALUES (?, ?, ?, ?, ?)`
  );

  const seedTx = db.transaction(() => {
    const c1 = Number(
      insertClient.run(
        'Elena Rostova',
        'Northstar Logistics',
        'elena@northstarlogistics.io',
        '+1 (415) 890-2314',
        145,
        '2026-05-12'
      ).lastInsertRowid
    );
    const c2 = Number(
      insertClient.run(
        'Marcus Vance',
        'Meridian Health Labs',
        'mvance@meridianlabs.com',
        '+1 (212) 644-0981',
        160,
        '2026-06-03'
      ).lastInsertRowid
    );
    const c3 = Number(
      insertClient.run(
        'Claire Takahashi',
        'Kestrel Architecture Studio',
        'claire@kestrelstudio.co',
        '+1 (312) 701-5520',
        130,
        '2026-07-18'
      ).lastInsertRowid
    );
    const c4 = Number(
      insertClient.run(
        'Devon Alverez',
        'Veridian Commerce',
        'devon@veridian.shop',
        '+1 (646) 518-4490',
        150,
        '2026-08-29'
      ).lastInsertRowid
    );
    const c5 = Number(
      insertClient.run(
        'Nadia Okafor',
        'Harborline Civic',
        'n.okafor@harborline.org',
        '+1 (206) 442-8873',
        125,
        '2026-10-04'
      ).lastInsertRowid
    );

    const g1 = Number(
      insertGig.run(
        c1,
        'Fleet Telemetry Dashboard v2',
        'Web Engineering',
        145,
        42,
        '2026-06-02',
        '2026-06-28',
        'Completed',
        'Real-time dispatch queue and route efficiency metrics.'
      ).lastInsertRowid
    );
    const g2 = Number(
      insertGig.run(
        c2,
        'Clinical Trial Intake Portal',
        'Full-Stack',
        160,
        36,
        '2026-07-08',
        '2026-08-05',
        'Completed',
        'Patient screening flow with audit export.'
      ).lastInsertRowid
    );
    const g3 = Number(
      insertGig.run(
        c3,
        'Studio Portfolio & Spec Archive',
        'UI Architecture',
        130,
        28,
        '2026-08-14',
        '2026-09-12',
        'Completed',
        'Interactive material library and project sheets.'
      ).lastInsertRowid
    );
    const g4 = Number(
      insertGig.run(
        c4,
        'Checkout Reconciliation API',
        'Backend & SQL',
        150,
        32,
        '2026-09-18',
        '2026-10-16',
        'Completed',
        'Automated settlement ledger and payout webhooks.'
      ).lastInsertRowid
    );
    const g5 = Number(
      insertGig.run(
        c1,
        'Warehouse Manifest Sync Engine',
        'Data Pipeline',
        145,
        26,
        '2026-10-20',
        '2026-11-15',
        'Completed',
        'Incremental SKU inventory reconciliation across 4 hubs.'
      ).lastInsertRowid
    );
    const g6 = Number(
      insertGig.run(
        c5,
        'Public Transit Accessibility Audit',
        'Design System',
        125,
        30,
        '2026-11-10',
        '2026-12-22',
        'Active',
        'WCAG AA contrast verification and component tokens.'
      ).lastInsertRowid
    );
    const g7 = Number(
      insertGig.run(
        c2,
        'Lab Assay Analytics Reporting',
        'Web Engineering',
        160,
        24,
        '2026-12-01',
        '2027-01-10',
        'Active',
        'Monthly cohort summary tables and PDF-ready exports.'
      ).lastInsertRowid
    );

    const i1 = Number(
      insertInvoice.run(g1, c1, 'INV-2026-001', 6090, '2026-06-29', '2026-07-14', 'Paid').lastInsertRowid
    );
    const i2 = Number(
      insertInvoice.run(g2, c2, 'INV-2026-002', 5760, '2026-08-06', '2026-08-21', 'Paid').lastInsertRowid
    );
    const i3 = Number(
      insertInvoice.run(g3, c3, 'INV-2026-003', 3640, '2026-09-14', '2026-09-29', 'Paid').lastInsertRowid
    );
    const i4 = Number(
      insertInvoice.run(g4, c4, 'INV-2026-004', 4800, '2026-10-17', '2026-11-01', 'Paid').lastInsertRowid
    );
    const i5 = Number(
      insertInvoice.run(g5, c1, 'INV-2026-005', 3770, '2026-11-16', '2026-12-01', 'Overdue').lastInsertRowid
    );
    const i6 = Number(
      insertInvoice.run(g6, c5, 'INV-2026-006', 3750, '2026-12-05', '2026-12-28', 'Pending').lastInsertRowid
    );
    const i7 = Number(
      insertInvoice.run(g7, c2, 'INV-2026-007', 3840, '2026-12-12', '2027-01-05', 'Pending').lastInsertRowid
    );

    insertPayment.run(i1, 6090, '2026-07-10', 'Bank Transfer', 'ACH Ref #NS-7712');
    insertPayment.run(i2, 5760, '2026-08-19', 'Wire', 'Meridian AP Batch 08');
    insertPayment.run(i3, 3640, '2026-09-25', 'Stripe', 'Stripe Payout ch_3Qx9');
    insertPayment.run(i4, 4800, '2026-10-30', 'Bank Transfer', 'Veridian Settlement #409');
    insertPayment.run(i5, 1200, '2026-11-28', 'PayPal', 'Partial milestone deposit');
    insertPayment.run(i6, 1500, '2026-12-11', 'Bank Transfer', 'Initial 40% kickoff retainer');
  });

  seedTx();
}
