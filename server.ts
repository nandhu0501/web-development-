import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {
  db,
  getReadonlyDb,
  initDatabase,
  recalculateInvoiceStatus,
  syncOverdueInvoices,
  todayIsoDate,
} from './server/db.ts';

initDatabase();

const app = express();
const PORT = 3000;

app.use(express.json({ limit: '1mb' }));

function isNonEmptyString(val: unknown): val is string {
  return typeof val === 'string' && val.trim().length > 0;
}

function isPositiveNumber(val: unknown): val is number {
  return typeof val === 'number' && Number.isFinite(val) && val > 0;
}

function isNonNegativeNumber(val: unknown): val is number {
  return typeof val === 'number' && Number.isFinite(val) && val >= 0;
}

function isIsoDate(val: unknown): val is string {
  return typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val);
}

function parseId(raw: string | string[] | undefined): number | null {
  if (typeof raw !== 'string') return null;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

// Health check
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, today: todayIsoDate() });
});

// Dashboard summary + analytics (SUM, COUNT, AVG, GROUP BY, JOIN, ORDER BY)
app.get('/api/dashboard', (_req: Request, res: Response) => {
  syncOverdueInvoices();

  const earningsAgg = db
    .prepare(
      `SELECT
         COALESCE(SUM(amount_paid), 0) AS totalEarnings,
         COUNT(payment_id) AS totalPaymentsCount,
         COALESCE(AVG(amount_paid), 0) AS avgPaymentAmount
       FROM Payments`
    )
    .get() as {
    totalEarnings: number;
    totalPaymentsCount: number;
    avgPaymentAmount: number;
  };

  const invoicesAgg = db
    .prepare(
      `SELECT
         COALESCE(SUM(amount), 0) AS totalBilled,
         COUNT(invoice_id) AS totalInvoicesCount,
         COALESCE(AVG(amount), 0) AS avgInvoiceAmount
       FROM Invoices`
    )
    .get() as {
    totalBilled: number;
    totalInvoicesCount: number;
    avgInvoiceAmount: number;
  };

  const receivablesByStatus = db
    .prepare(
      `SELECT
         i.status,
         COUNT(DISTINCT i.invoice_id) AS invoice_count,
         COALESCE(SUM(inv_balance.balance_due), 0) AS balance_sum
       FROM Invoices i
       JOIN (
         SELECT
           inv.invoice_id,
           MAX(inv.amount - COALESCE(SUM(p.amount_paid), 0), 0) AS balance_due
         FROM Invoices inv
         LEFT JOIN Payments p ON inv.invoice_id = p.invoice_id
         GROUP BY inv.invoice_id
       ) inv_balance ON i.invoice_id = inv_balance.invoice_id
       GROUP BY i.status`
    )
    .all() as Array<{ status: string; invoice_count: number; balance_sum: number }>;

  let pendingAmount = 0;
  let pendingInvoicesCount = 0;
  let overdueAmount = 0;
  let overdueInvoicesCount = 0;
  let paidInvoicesCount = 0;

  for (const row of receivablesByStatus) {
    if (row.status === 'Pending') {
      pendingAmount = row.balance_sum;
      pendingInvoicesCount = row.invoice_count;
    } else if (row.status === 'Overdue') {
      overdueAmount = row.balance_sum;
      overdueInvoicesCount = row.invoice_count;
    } else if (row.status === 'Paid') {
      paidInvoicesCount = row.invoice_count;
    }
  }

  const gigsAgg = db
    .prepare(
      `SELECT
         COUNT(gig_id) AS totalGigsCount,
         SUM(CASE WHEN status = 'Active' THEN 1 ELSE 0 END) AS activeGigsCount,
         COALESCE(AVG(rate * hours), 0) AS avgGigValue,
         COALESCE(SUM(hours), 0) AS totalHoursLogged
       FROM Gigs`
    )
    .get() as {
    totalGigsCount: number;
    activeGigsCount: number;
    avgGigValue: number;
    totalHoursLogged: number;
  };

  const clientsAgg = db
    .prepare(`SELECT COUNT(client_id) AS totalClientsCount FROM Clients`)
    .get() as { totalClientsCount: number };

  const monthlyCollected = db
    .prepare(
      `SELECT
         strftime('%Y-%m', payment_date) AS month,
         COALESCE(SUM(amount_paid), 0) AS collected,
         COUNT(payment_id) AS payment_count,
         COALESCE(AVG(amount_paid), 0) AS avg_payment
       FROM Payments
       GROUP BY strftime('%Y-%m', payment_date)
       ORDER BY month ASC`
    )
    .all() as Array<{
    month: string;
    collected: number;
    payment_count: number;
    avg_payment: number;
  }>;

  const monthlyBilled = db
    .prepare(
      `SELECT
         strftime('%Y-%m', issue_date) AS month,
         COALESCE(SUM(amount), 0) AS billed,
         COUNT(invoice_id) AS invoice_count
       FROM Invoices
       GROUP BY strftime('%Y-%m', issue_date)
       ORDER BY month ASC`
    )
    .all() as Array<{ month: string; billed: number; invoice_count: number }>;

  const monthMap = new Map<
    string,
    {
      month: string;
      collected: number;
      billed: number;
      payment_count: number;
      invoice_count: number;
      avg_payment: number;
    }
  >();

  for (const row of monthlyBilled) {
    monthMap.set(row.month, {
      month: row.month,
      collected: 0,
      billed: row.billed,
      payment_count: 0,
      invoice_count: row.invoice_count,
      avg_payment: 0,
    });
  }

  for (const row of monthlyCollected) {
    const existing = monthMap.get(row.month);
    if (existing) {
      existing.collected = row.collected;
      existing.payment_count = row.payment_count;
      existing.avg_payment = row.avg_payment;
    } else {
      monthMap.set(row.month, {
        month: row.month,
        collected: row.collected,
        billed: 0,
        payment_count: row.payment_count,
        invoice_count: 0,
        avg_payment: row.avg_payment,
      });
    }
  }

  const monthlyEarnings = Array.from(monthMap.values()).sort((a, b) =>
    a.month.localeCompare(b.month)
  );

  const pendingReceivables = db
    .prepare(
      `SELECT
         i.invoice_id,
         i.invoice_number,
         i.amount,
         i.issue_date,
         i.due_date,
         i.status,
         c.client_id,
         c.name AS client_name,
         c.company AS client_company,
         g.gig_id,
         g.title AS gig_title,
         COALESCE(SUM(p.amount_paid), 0) AS paid_amount,
         MAX(i.amount - COALESCE(SUM(p.amount_paid), 0), 0) AS balance_due
       FROM Invoices i
       JOIN Clients c ON i.client_id = c.client_id
       JOIN Gigs g ON i.gig_id = g.gig_id
       LEFT JOIN Payments p ON i.invoice_id = p.invoice_id
       WHERE i.status IN ('Pending', 'Overdue')
       GROUP BY i.invoice_id
       ORDER BY i.due_date ASC`
    )
    .all();

  const topClients = db
    .prepare(
      `SELECT
         c.client_id,
         c.name,
         c.company,
         c.hourly_rate,
         COUNT(DISTINCT g.gig_id) AS gig_count,
         COALESCE(SUM(p.amount_paid), 0) AS total_paid
       FROM Clients c
       LEFT JOIN Gigs g ON c.client_id = g.client_id
       LEFT JOIN Invoices i ON g.gig_id = i.gig_id
       LEFT JOIN Payments p ON i.invoice_id = p.invoice_id
       GROUP BY c.client_id
       ORDER BY total_paid DESC, gig_count DESC`
    )
    .all();

  res.json({
    summary: {
      totalEarnings: earningsAgg.totalEarnings,
      totalPaymentsCount: earningsAgg.totalPaymentsCount,
      avgPaymentAmount: earningsAgg.avgPaymentAmount,
      totalBilled: invoicesAgg.totalBilled,
      totalInvoicesCount: invoicesAgg.totalInvoicesCount,
      avgInvoiceAmount: invoicesAgg.avgInvoiceAmount,
      pendingAmount,
      pendingInvoicesCount,
      overdueAmount,
      overdueInvoicesCount,
      paidInvoicesCount,
      totalGigsCount: gigsAgg.totalGigsCount,
      activeGigsCount: gigsAgg.activeGigsCount ?? 0,
      avgGigValue: gigsAgg.avgGigValue,
      totalHoursLogged: gigsAgg.totalHoursLogged,
      totalClientsCount: clientsAgg.totalClientsCount,
    },
    monthlyEarnings,
    pendingReceivables,
    topClients,
  });
});

// Global search across Clients, Gigs, Invoices, Payments
app.get('/api/search', (req: Request, res: Response) => {
  syncOverdueInvoices();
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (!q) {
    res.json({ clients: [], gigs: [], invoices: [], payments: [] });
    return;
  }
  const like = `%${q}%`;

  const clients = db
    .prepare(
      `SELECT client_id, name, company, email, hourly_rate
       FROM Clients
       WHERE name LIKE ? OR company LIKE ? OR email LIKE ?
       ORDER BY name ASC
       LIMIT 10`
    )
    .all(like, like, like);

  const gigs = db
    .prepare(
      `SELECT g.gig_id, g.title, g.category, g.rate, g.hours, g.status, g.due_date,
              c.name AS client_name, c.company AS client_company
       FROM Gigs g
       JOIN Clients c ON g.client_id = c.client_id
       WHERE g.title LIKE ? OR g.category LIKE ? OR g.notes LIKE ? OR c.name LIKE ? OR c.company LIKE ?
       ORDER BY g.start_date DESC
       LIMIT 10`
    )
    .all(like, like, like, like, like);

  const invoices = db
    .prepare(
      `SELECT i.invoice_id, i.invoice_number, i.amount, i.due_date, i.status,
              c.name AS client_name, c.company AS client_company, g.title AS gig_title
       FROM Invoices i
       JOIN Clients c ON i.client_id = c.client_id
       JOIN Gigs g ON i.gig_id = g.gig_id
       WHERE i.invoice_number LIKE ? OR c.name LIKE ? OR c.company LIKE ? OR g.title LIKE ?
       ORDER BY i.issue_date DESC
       LIMIT 10`
    )
    .all(like, like, like, like);

  const payments = db
    .prepare(
      `SELECT p.payment_id, p.amount_paid, p.payment_date, p.payment_method, p.reference_note,
              i.invoice_number, c.company AS client_company
       FROM Payments p
       JOIN Invoices i ON p.invoice_id = i.invoice_id
       JOIN Clients c ON i.client_id = c.client_id
       WHERE p.payment_method LIKE ? OR p.reference_note LIKE ? OR i.invoice_number LIKE ? OR c.company LIKE ?
       ORDER BY p.payment_date DESC
       LIMIT 10`
    )
    .all(like, like, like, like);

  res.json({ clients, gigs, invoices, payments });
});

// ==================== CLIENTS CRUD ====================
app.get('/api/clients', (req: Request, res: Response) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const whereClause = search
    ? 'WHERE c.name LIKE ? OR c.company LIKE ? OR c.email LIKE ?'
    : '';
  const params = search ? [`%${search}%`, `%${search}%`, `%${search}%`] : [];

  const rows = db
    .prepare(
      `SELECT
         c.*,
         COUNT(DISTINCT g.gig_id) AS gig_count,
         COUNT(DISTINCT i.invoice_id) AS invoice_count,
         COALESCE(SUM(p.amount_paid), 0) AS total_paid
       FROM Clients c
       LEFT JOIN Gigs g ON c.client_id = g.client_id
       LEFT JOIN Invoices i ON c.client_id = i.client_id
       LEFT JOIN Payments p ON i.invoice_id = p.invoice_id
       ${whereClause}
       GROUP BY c.client_id
       ORDER BY c.created_at DESC, c.client_id DESC`
    )
    .all(...params);

  res.json(rows);
});

app.post('/api/clients', (req: Request, res: Response) => {
  const { name, company, email, phone, hourly_rate, created_at } = req.body ?? {};
  if (!isNonEmptyString(name) || !isNonEmptyString(company) || !isNonEmptyString(email)) {
    res.status(400).json({ error: 'Name, company, and email are required.' });
    return;
  }
  const rateNum = Number(hourly_rate);
  if (!isPositiveNumber(rateNum)) {
    res.status(400).json({ error: 'Hourly rate must be a positive number.' });
    return;
  }
  const dateVal = isIsoDate(created_at) ? created_at : todayIsoDate();
  const phoneVal = typeof phone === 'string' ? phone.trim() : '';

  const info = db
    .prepare(
      `INSERT INTO Clients (name, company, email, phone, hourly_rate, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(name.trim(), company.trim(), email.trim(), phoneVal, rateNum, dateVal);

  const created = db
    .prepare('SELECT * FROM Clients WHERE client_id = ?')
    .get(Number(info.lastInsertRowid));
  res.status(201).json(created);
});

app.put('/api/clients/:id', (req: Request, res: Response) => {
  const id = parseId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid client ID.' });
    return;
  }
  const { name, company, email, phone, hourly_rate } = req.body ?? {};
  if (!isNonEmptyString(name) || !isNonEmptyString(company) || !isNonEmptyString(email)) {
    res.status(400).json({ error: 'Name, company, and email are required.' });
    return;
  }
  const rateNum = Number(hourly_rate);
  if (!isPositiveNumber(rateNum)) {
    res.status(400).json({ error: 'Hourly rate must be a positive number.' });
    return;
  }
  const phoneVal = typeof phone === 'string' ? phone.trim() : '';

  const info = db
    .prepare(
      `UPDATE Clients
       SET name = ?, company = ?, email = ?, phone = ?, hourly_rate = ?
       WHERE client_id = ?`
    )
    .run(name.trim(), company.trim(), email.trim(), phoneVal, rateNum, id);

  if (info.changes === 0) {
    res.status(404).json({ error: 'Client not found.' });
    return;
  }
  const updated = db.prepare('SELECT * FROM Clients WHERE client_id = ?').get(id);
  res.json(updated);
});

app.delete('/api/clients/:id', (req: Request, res: Response) => {
  const id = parseId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid client ID.' });
    return;
  }
  try {
    const info = db.prepare('DELETE FROM Clients WHERE client_id = ?').run(id);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Client not found.' });
      return;
    }
    res.json({ deleted: true, client_id: id });
  } catch (err) {
    const message = err instanceof Error ? err.message : '';
    if (message.includes('FOREIGN KEY')) {
      res.status(409).json({
        error:
          'Cannot delete a client with existing gigs or invoices. Remove linked gigs first.',
      });
      return;
    }
    res.status(500).json({ error: 'Failed to delete client.' });
  }
});

// ==================== GIGS CRUD ====================
app.get('/api/gigs', (req: Request, res: Response) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
  const clientId =
    typeof req.query.client_id === 'string' && req.query.client_id !== ''
      ? parseId(req.query.client_id)
      : null;

  const conditions: string[] = [];
  const params: Array<string | number> = [];

  if (search) {
    conditions.push(
      '(g.title LIKE ? OR g.category LIKE ? OR g.notes LIKE ? OR c.name LIKE ? OR c.company LIKE ?)'
    );
    const like = `%${search}%`;
    params.push(like, like, like, like, like);
  }
  if (status && status !== 'All') {
    conditions.push('g.status = ?');
    params.push(status);
  }
  if (clientId) {
    conditions.push('g.client_id = ?');
    params.push(clientId);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const rows = db
    .prepare(
      `SELECT
         g.*,
         (g.rate * g.hours) AS total_value,
         c.name AS client_name,
         c.company AS client_company,
         COUNT(DISTINCT i.invoice_id) AS invoice_count
       FROM Gigs g
       JOIN Clients c ON g.client_id = c.client_id
       LEFT JOIN Invoices i ON g.gig_id = i.gig_id
       ${whereClause}
       GROUP BY g.gig_id
       ORDER BY g.start_date DESC, g.gig_id DESC`
    )
    .all(...params);

  res.json(rows);
});

const VALID_GIG_STATUSES = new Set(['Active', 'Completed', 'On Hold', 'Cancelled']);

app.post('/api/gigs', (req: Request, res: Response) => {
  const { client_id, title, category, rate, hours, start_date, due_date, status, notes } =
    req.body ?? {};

  const cid = Number(client_id);
  const rateNum = Number(rate);
  const hoursNum = Number(hours);

  if (!Number.isInteger(cid) || cid <= 0) {
    res.status(400).json({ error: 'A valid client is required.' });
    return;
  }
  if (!isNonEmptyString(title) || !isNonEmptyString(category)) {
    res.status(400).json({ error: 'Gig title and category are required.' });
    return;
  }
  if (!isPositiveNumber(rateNum) || !isPositiveNumber(hoursNum)) {
    res.status(400).json({ error: 'Rate and hours must be positive numbers.' });
    return;
  }
  if (!isIsoDate(start_date) || !isIsoDate(due_date)) {
    res.status(400).json({ error: 'Valid start_date and due_date (YYYY-MM-DD) are required.' });
    return;
  }
  const gigStatus = VALID_GIG_STATUSES.has(status) ? status : 'Active';
  const notesVal = typeof notes === 'string' ? notes.trim() : '';

  const clientExists = db
    .prepare('SELECT client_id FROM Clients WHERE client_id = ?')
    .get(cid);
  if (!clientExists) {
    res.status(404).json({ error: 'Selected client does not exist.' });
    return;
  }

  const info = db
    .prepare(
      `INSERT INTO Gigs (client_id, title, category, rate, hours, start_date, due_date, status, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      cid,
      title.trim(),
      category.trim(),
      rateNum,
      hoursNum,
      start_date,
      due_date,
      gigStatus,
      notesVal
    );

  const created = db
    .prepare(
      `SELECT g.*, (g.rate * g.hours) AS total_value, c.name AS client_name, c.company AS client_company
       FROM Gigs g JOIN Clients c ON g.client_id = c.client_id
       WHERE g.gig_id = ?`
    )
    .get(Number(info.lastInsertRowid));
  res.status(201).json(created);
});

app.put('/api/gigs/:id', (req: Request, res: Response) => {
  const id = parseId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid gig ID.' });
    return;
  }
  const { client_id, title, category, rate, hours, start_date, due_date, status, notes } =
    req.body ?? {};
  const cid = Number(client_id);
  const rateNum = Number(rate);
  const hoursNum = Number(hours);

  if (!Number.isInteger(cid) || cid <= 0) {
    res.status(400).json({ error: 'A valid client is required.' });
    return;
  }
  if (!isNonEmptyString(title) || !isNonEmptyString(category)) {
    res.status(400).json({ error: 'Gig title and category are required.' });
    return;
  }
  if (!isPositiveNumber(rateNum) || !isPositiveNumber(hoursNum)) {
    res.status(400).json({ error: 'Rate and hours must be positive numbers.' });
    return;
  }
  if (!isIsoDate(start_date) || !isIsoDate(due_date)) {
    res.status(400).json({ error: 'Valid start_date and due_date (YYYY-MM-DD) are required.' });
    return;
  }
  const gigStatus = VALID_GIG_STATUSES.has(status) ? status : 'Active';
  const notesVal = typeof notes === 'string' ? notes.trim() : '';

  const info = db
    .prepare(
      `UPDATE Gigs
       SET client_id = ?, title = ?, category = ?, rate = ?, hours = ?,
           start_date = ?, due_date = ?, status = ?, notes = ?
       WHERE gig_id = ?`
    )
    .run(
      cid,
      title.trim(),
      category.trim(),
      rateNum,
      hoursNum,
      start_date,
      due_date,
      gigStatus,
      notesVal,
      id
    );

  if (info.changes === 0) {
    res.status(404).json({ error: 'Gig not found.' });
    return;
  }

  const updated = db
    .prepare(
      `SELECT g.*, (g.rate * g.hours) AS total_value, c.name AS client_name, c.company AS client_company
       FROM Gigs g JOIN Clients c ON g.client_id = c.client_id
       WHERE g.gig_id = ?`
    )
    .get(id);
  res.json(updated);
});

app.delete('/api/gigs/:id', (req: Request, res: Response) => {
  const id = parseId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid gig ID.' });
    return;
  }
  const info = db.prepare('DELETE FROM Gigs WHERE gig_id = ?').run(id);
  if (info.changes === 0) {
    res.status(404).json({ error: 'Gig not found.' });
    return;
  }
  res.json({ deleted: true, gig_id: id });
});

// ==================== INVOICES CRUD ====================
app.get('/api/invoices', (req: Request, res: Response) => {
  syncOverdueInvoices();
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';

  const conditions: string[] = [];
  const params: Array<string | number> = [];

  if (search) {
    conditions.push(
      '(i.invoice_number LIKE ? OR c.name LIKE ? OR c.company LIKE ? OR g.title LIKE ?)'
    );
    const like = `%${search}%`;
    params.push(like, like, like, like);
  }
  if (status && status !== 'All') {
    conditions.push('i.status = ?');
    params.push(status);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const rows = db
    .prepare(
      `SELECT
         i.*,
         c.name AS client_name,
         c.company AS client_company,
         g.title AS gig_title,
         COALESCE(SUM(p.amount_paid), 0) AS paid_amount,
         MAX(i.amount - COALESCE(SUM(p.amount_paid), 0), 0) AS balance_due,
         COUNT(p.payment_id) AS payment_count
       FROM Invoices i
       JOIN Clients c ON i.client_id = c.client_id
       JOIN Gigs g ON i.gig_id = g.gig_id
       LEFT JOIN Payments p ON i.invoice_id = p.invoice_id
       ${whereClause}
       GROUP BY i.invoice_id
       ORDER BY i.issue_date DESC, i.invoice_id DESC`
    )
    .all(...params);

  res.json(rows);
});

const VALID_INVOICE_STATUSES = new Set(['Paid', 'Pending', 'Overdue']);

function nextInvoiceNumber(): string {
  const year = new Date().getFullYear();
  const row = db
    .prepare('SELECT COUNT(*) AS cnt FROM Invoices')
    .get() as { cnt: number };
  let seq = row.cnt + 1;
  while (true) {
    const candidate = `INV-${year}-${String(seq).padStart(3, '0')}`;
    const existing = db
      .prepare('SELECT 1 FROM Invoices WHERE invoice_number = ?')
      .get(candidate);
    if (!existing) return candidate;
    seq += 1;
  }
}

app.post('/api/invoices', (req: Request, res: Response) => {
  const { gig_id, invoice_number, amount, issue_date, due_date, status } = req.body ?? {};
  const gid = Number(gig_id);
  const amt = Number(amount);

  if (!Number.isInteger(gid) || gid <= 0) {
    res.status(400).json({ error: 'A valid gig is required.' });
    return;
  }
  if (!isPositiveNumber(amt)) {
    res.status(400).json({ error: 'Invoice amount must be a positive number.' });
    return;
  }
  if (!isIsoDate(issue_date) || !isIsoDate(due_date)) {
    res.status(400).json({ error: 'Valid issue_date and due_date (YYYY-MM-DD) are required.' });
    return;
  }

  const gig = db
    .prepare('SELECT gig_id, client_id FROM Gigs WHERE gig_id = ?')
    .get(gid) as { gig_id: number; client_id: number } | undefined;
  if (!gig) {
    res.status(404).json({ error: 'Selected gig does not exist.' });
    return;
  }

  const invNum = isNonEmptyString(invoice_number)
    ? invoice_number.trim()
    : nextInvoiceNumber();

  let invStatus = VALID_INVOICE_STATUSES.has(status) ? status : 'Pending';
  if (invStatus === 'Pending' && due_date < todayIsoDate()) {
    invStatus = 'Overdue';
  }

  try {
    const info = db
      .prepare(
        `INSERT INTO Invoices (gig_id, client_id, invoice_number, amount, issue_date, due_date, status)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(gid, gig.client_id, invNum, amt, issue_date, due_date, invStatus);

    const createdId = Number(info.lastInsertRowid);
    const created = db
      .prepare(
        `SELECT i.*, c.name AS client_name, c.company AS client_company, g.title AS gig_title,
                0 AS paid_amount, i.amount AS balance_due
         FROM Invoices i
         JOIN Clients c ON i.client_id = c.client_id
         JOIN Gigs g ON i.gig_id = g.gig_id
         WHERE i.invoice_id = ?`
      )
      .get(createdId);
    res.status(201).json(created);
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('UNIQUE')) {
      res.status(409).json({ error: `Invoice number "${invNum}" already exists.` });
      return;
    }
    res.status(500).json({ error: 'Failed to create invoice.' });
  }
});

app.put('/api/invoices/:id', (req: Request, res: Response) => {
  const id = parseId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid invoice ID.' });
    return;
  }
  const { gig_id, invoice_number, amount, issue_date, due_date, status } = req.body ?? {};
  const gid = Number(gig_id);
  const amt = Number(amount);

  if (!Number.isInteger(gid) || gid <= 0) {
    res.status(400).json({ error: 'A valid gig is required.' });
    return;
  }
  if (!isNonEmptyString(invoice_number)) {
    res.status(400).json({ error: 'Invoice number is required.' });
    return;
  }
  if (!isPositiveNumber(amt)) {
    res.status(400).json({ error: 'Invoice amount must be a positive number.' });
    return;
  }
  if (!isIsoDate(issue_date) || !isIsoDate(due_date)) {
    res.status(400).json({ error: 'Valid issue_date and due_date (YYYY-MM-DD) are required.' });
    return;
  }

  const gig = db
    .prepare('SELECT gig_id, client_id FROM Gigs WHERE gig_id = ?')
    .get(gid) as { gig_id: number; client_id: number } | undefined;
  if (!gig) {
    res.status(404).json({ error: 'Selected gig does not exist.' });
    return;
  }

  let invStatus = VALID_INVOICE_STATUSES.has(status) ? status : 'Pending';
  if (invStatus === 'Pending' && due_date < todayIsoDate()) {
    invStatus = 'Overdue';
  }

  try {
    const info = db
      .prepare(
        `UPDATE Invoices
         SET gig_id = ?, client_id = ?, invoice_number = ?, amount = ?,
             issue_date = ?, due_date = ?, status = ?
         WHERE invoice_id = ?`
      )
      .run(gid, gig.client_id, invoice_number.trim(), amt, issue_date, due_date, invStatus, id);

    if (info.changes === 0) {
      res.status(404).json({ error: 'Invoice not found.' });
      return;
    }

    // Keep invoice status consistent if payments already exist
    const payAgg = db
      .prepare('SELECT COALESCE(SUM(amount_paid), 0) AS total_paid FROM Payments WHERE invoice_id = ?')
      .get(id) as { total_paid: number };
    if (payAgg.total_paid > 0) {
      recalculateInvoiceStatus(id);
    }

    const updated = db
      .prepare(
        `SELECT i.*, c.name AS client_name, c.company AS client_company, g.title AS gig_title,
                COALESCE(SUM(p.amount_paid), 0) AS paid_amount,
                MAX(i.amount - COALESCE(SUM(p.amount_paid), 0), 0) AS balance_due
         FROM Invoices i
         JOIN Clients c ON i.client_id = c.client_id
         JOIN Gigs g ON i.gig_id = g.gig_id
         LEFT JOIN Payments p ON i.invoice_id = p.invoice_id
         WHERE i.invoice_id = ?
         GROUP BY i.invoice_id`
      )
      .get(id);
    res.json(updated);
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('UNIQUE')) {
      res.status(409).json({ error: `Invoice number "${invoice_number}" already exists.` });
      return;
    }
    res.status(500).json({ error: 'Failed to update invoice.' });
  }
});

app.delete('/api/invoices/:id', (req: Request, res: Response) => {
  const id = parseId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid invoice ID.' });
    return;
  }
  const info = db.prepare('DELETE FROM Invoices WHERE invoice_id = ?').run(id);
  if (info.changes === 0) {
    res.status(404).json({ error: 'Invoice not found.' });
    return;
  }
  res.json({ deleted: true, invoice_id: id });
});

// ==================== PAYMENTS CRUD ====================
app.get('/api/payments', (req: Request, res: Response) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const method = typeof req.query.method === 'string' ? req.query.method.trim() : '';

  const conditions: string[] = [];
  const params: Array<string | number> = [];

  if (search) {
    conditions.push(
      '(i.invoice_number LIKE ? OR c.name LIKE ? OR c.company LIKE ? OR p.reference_note LIKE ? OR g.title LIKE ?)'
    );
    const like = `%${search}%`;
    params.push(like, like, like, like, like);
  }
  if (method && method !== 'All') {
    conditions.push('p.payment_method = ?');
    params.push(method);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const rows = db
    .prepare(
      `SELECT
         p.*,
         i.invoice_number,
         i.amount AS invoice_amount,
         i.status AS invoice_status,
         c.name AS client_name,
         c.company AS client_company,
         g.title AS gig_title
       FROM Payments p
       JOIN Invoices i ON p.invoice_id = i.invoice_id
       JOIN Clients c ON i.client_id = c.client_id
       JOIN Gigs g ON i.gig_id = g.gig_id
       ${whereClause}
       ORDER BY p.payment_date DESC, p.payment_id DESC`
    )
    .all(...params);

  res.json(rows);
});

app.post('/api/payments', (req: Request, res: Response) => {
  const { invoice_id, amount_paid, payment_date, payment_method, reference_note } =
    req.body ?? {};
  const iid = Number(invoice_id);
  const amt = Number(amount_paid);

  if (!Number.isInteger(iid) || iid <= 0) {
    res.status(400).json({ error: 'A valid invoice is required.' });
    return;
  }
  if (!isPositiveNumber(amt)) {
    res.status(400).json({ error: 'Payment amount must be a positive number.' });
    return;
  }
  if (!isIsoDate(payment_date)) {
    res.status(400).json({ error: 'Valid payment_date (YYYY-MM-DD) is required.' });
    return;
  }
  if (!isNonEmptyString(payment_method)) {
    res.status(400).json({ error: 'Payment method is required.' });
    return;
  }

  const inv = db.prepare('SELECT invoice_id FROM Invoices WHERE invoice_id = ?').get(iid);
  if (!inv) {
    res.status(404).json({ error: 'Selected invoice does not exist.' });
    return;
  }

  const noteVal = typeof reference_note === 'string' ? reference_note.trim() : '';

  const tx = db.transaction(() => {
    const info = db
      .prepare(
        `INSERT INTO Payments (invoice_id, amount_paid, payment_date, payment_method, reference_note)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(iid, amt, payment_date, payment_method.trim(), noteVal);
    recalculateInvoiceStatus(iid);
    return Number(info.lastInsertRowid);
  });

  const newId = tx();
  const created = db
    .prepare(
      `SELECT p.*, i.invoice_number, i.status AS invoice_status,
              c.name AS client_name, c.company AS client_company, g.title AS gig_title
       FROM Payments p
       JOIN Invoices i ON p.invoice_id = i.invoice_id
       JOIN Clients c ON i.client_id = c.client_id
       JOIN Gigs g ON i.gig_id = g.gig_id
       WHERE p.payment_id = ?`
    )
    .get(newId);

  res.status(201).json(created);
});

app.put('/api/payments/:id', (req: Request, res: Response) => {
  const id = parseId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid payment ID.' });
    return;
  }
  const { invoice_id, amount_paid, payment_date, payment_method, reference_note } =
    req.body ?? {};
  const iid = Number(invoice_id);
  const amt = Number(amount_paid);

  if (!Number.isInteger(iid) || iid <= 0) {
    res.status(400).json({ error: 'A valid invoice is required.' });
    return;
  }
  if (!isPositiveNumber(amt)) {
    res.status(400).json({ error: 'Payment amount must be a positive number.' });
    return;
  }
  if (!isIsoDate(payment_date)) {
    res.status(400).json({ error: 'Valid payment_date (YYYY-MM-DD) is required.' });
    return;
  }
  if (!isNonEmptyString(payment_method)) {
    res.status(400).json({ error: 'Payment method is required.' });
    return;
  }

  const existing = db
    .prepare('SELECT invoice_id FROM Payments WHERE payment_id = ?')
    .get(id) as { invoice_id: number } | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Payment not found.' });
    return;
  }

  const noteVal = typeof reference_note === 'string' ? reference_note.trim() : '';

  const tx = db.transaction(() => {
    db.prepare(
      `UPDATE Payments
       SET invoice_id = ?, amount_paid = ?, payment_date = ?, payment_method = ?, reference_note = ?
       WHERE payment_id = ?`
    ).run(iid, amt, payment_date, payment_method.trim(), noteVal, id);

    recalculateInvoiceStatus(existing.invoice_id);
    if (existing.invoice_id !== iid) {
      recalculateInvoiceStatus(iid);
    }
  });
  tx();

  const updated = db
    .prepare(
      `SELECT p.*, i.invoice_number, i.status AS invoice_status,
              c.name AS client_name, c.company AS client_company, g.title AS gig_title
       FROM Payments p
       JOIN Invoices i ON p.invoice_id = i.invoice_id
       JOIN Clients c ON i.client_id = c.client_id
       JOIN Gigs g ON i.gig_id = g.gig_id
       WHERE p.payment_id = ?`
    )
    .get(id);
  res.json(updated);
});

app.delete('/api/payments/:id', (req: Request, res: Response) => {
  const id = parseId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid payment ID.' });
    return;
  }
  const existing = db
    .prepare('SELECT invoice_id FROM Payments WHERE payment_id = ?')
    .get(id) as { invoice_id: number } | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Payment not found.' });
    return;
  }

  const tx = db.transaction(() => {
    db.prepare('DELETE FROM Payments WHERE payment_id = ?').run(id);
    recalculateInvoiceStatus(existing.invoice_id);
  });
  tx();

  res.json({ deleted: true, payment_id: id });
});

// ==================== REPORTS ====================
app.get('/api/reports/monthly', (req: Request, res: Response) => {
  syncOverdueInvoices();
  const year = typeof req.query.year === 'string' && /^\d{4}$/.test(req.query.year) ? req.query.year : null;

  const payWhere = year ? `WHERE strftime('%Y', p.payment_date) = ?` : '';
  const invWhere = year ? `WHERE strftime('%Y', i.issue_date) = ?` : '';
  const payParams = year ? [year] : [];
  const invParams = year ? [year] : [];

  const collectedByMonth = db
    .prepare(
      `SELECT
         strftime('%Y-%m', p.payment_date) AS month,
         COALESCE(SUM(p.amount_paid), 0) AS collected_total,
         COUNT(p.payment_id) AS payment_count,
         COALESCE(AVG(p.amount_paid), 0) AS avg_payment
       FROM Payments p
       ${payWhere}
       GROUP BY strftime('%Y-%m', p.payment_date)
       ORDER BY month DESC`
    )
    .all(...payParams) as Array<{
    month: string;
    collected_total: number;
    payment_count: number;
    avg_payment: number;
  }>;

  const billedByMonth = db
    .prepare(
      `SELECT
         strftime('%Y-%m', i.issue_date) AS month,
         COALESCE(SUM(i.amount), 0) AS billed_total,
         COUNT(i.invoice_id) AS invoice_count,
         COALESCE(AVG(i.amount), 0) AS avg_invoice
       FROM Invoices i
       ${invWhere}
       GROUP BY strftime('%Y-%m', i.issue_date)
       ORDER BY month DESC`
    )
    .all(...invParams) as Array<{
    month: string;
    billed_total: number;
    invoice_count: number;
    avg_invoice: number;
  }>;

  const map = new Map<
    string,
    {
      month: string;
      collected_total: number;
      payment_count: number;
      avg_payment: number;
      billed_total: number;
      invoice_count: number;
      avg_invoice: number;
    }
  >();

  for (const b of billedByMonth) {
    map.set(b.month, {
      month: b.month,
      collected_total: 0,
      payment_count: 0,
      avg_payment: 0,
      billed_total: b.billed_total,
      invoice_count: b.invoice_count,
      avg_invoice: b.avg_invoice,
    });
  }
  for (const c of collectedByMonth) {
    const row = map.get(c.month);
    if (row) {
      row.collected_total = c.collected_total;
      row.payment_count = c.payment_count;
      row.avg_payment = c.avg_payment;
    } else {
      map.set(c.month, {
        month: c.month,
        collected_total: c.collected_total,
        payment_count: c.payment_count,
        avg_payment: c.avg_payment,
        billed_total: 0,
        invoice_count: 0,
        avg_invoice: 0,
      });
    }
  }

  const months = Array.from(map.values()).sort((a, b) => b.month.localeCompare(a.month));

  const categoryBreakdown = db
    .prepare(
      `SELECT
         g.category,
         COUNT(DISTINCT g.gig_id) AS gig_count,
         COALESCE(SUM(g.hours), 0) AS total_hours,
         COALESCE(AVG(g.rate), 0) AS avg_rate,
         COALESCE(SUM(g.rate * g.hours), 0) AS projected_value
       FROM Gigs g
       GROUP BY g.category
       ORDER BY projected_value DESC`
    )
    .all();

  const availableYears = db
    .prepare(
      `SELECT DISTINCT substr(d, 1, 4) AS year
       FROM (
         SELECT payment_date AS d FROM Payments
         UNION
         SELECT issue_date AS d FROM Invoices
       )
       ORDER BY year DESC`
    )
    .all() as Array<{ year: string }>;

  res.json({
    months,
    categoryBreakdown,
    availableYears: availableYears.map((y) => y.year),
  });
});

app.get('/api/reports/pending', (_req: Request, res: Response) => {
  syncOverdueInvoices();
  const today = todayIsoDate();

  const items = db
    .prepare(
      `SELECT
         i.invoice_id,
         i.invoice_number,
         i.amount,
         i.issue_date,
         i.due_date,
         i.status,
         CAST(julianday(?) - julianday(i.due_date) AS INTEGER) AS days_past_due,
         c.client_id,
         c.name AS client_name,
         c.company AS client_company,
         c.email AS client_email,
         g.gig_id,
         g.title AS gig_title,
         COALESCE(SUM(p.amount_paid), 0) AS paid_amount,
         MAX(i.amount - COALESCE(SUM(p.amount_paid), 0), 0) AS balance_due
       FROM Invoices i
       JOIN Clients c ON i.client_id = c.client_id
       JOIN Gigs g ON i.gig_id = g.gig_id
       LEFT JOIN Payments p ON i.invoice_id = p.invoice_id
       WHERE i.status IN ('Pending', 'Overdue')
       GROUP BY i.invoice_id
       ORDER BY i.due_date ASC`
    )
    .all(today);

  const totals = db
    .prepare(
      `SELECT
         i.status,
         COUNT(i.invoice_id) AS count,
         COALESCE(SUM(sub.balance_due), 0) AS total_due,
         COALESCE(AVG(sub.balance_due), 0) AS avg_due
       FROM Invoices i
       JOIN (
         SELECT inv.invoice_id, MAX(inv.amount - COALESCE(SUM(p.amount_paid), 0), 0) AS balance_due
         FROM Invoices inv
         LEFT JOIN Payments p ON inv.invoice_id = p.invoice_id
         GROUP BY inv.invoice_id
       ) sub ON i.invoice_id = sub.invoice_id
       WHERE i.status IN ('Pending', 'Overdue')
       GROUP BY i.status`
    )
    .all();

  res.json({ items, totals, asOfDate: today });
});

// ==================== SQL SCHEMA & READ-ONLY QUERY EXPLORER ====================
app.get('/api/sql/schema', (_req: Request, res: Response) => {
  const tables = db
    .prepare(
      `SELECT name, sql
       FROM sqlite_master
       WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
       ORDER BY name ASC`
    )
    .all() as Array<{ name: string; sql: string }>;

  const rowCounts = tables.map((t) => {
    const countRow = db
      .prepare(`SELECT COUNT(*) AS count FROM "${t.name.replace(/"/g, '""')}"`)
      .get() as { count: number };
    return { name: t.name, sql: t.sql, rowCount: countRow.count };
  });

  res.json({ tables: rowCounts });
});

app.post('/api/sql/query', (req: Request, res: Response) => {
  const rawSql = typeof req.body?.sql === 'string' ? req.body.sql.trim() : '';
  if (!rawSql) {
    res.status(400).json({ error: 'SQL query cannot be empty.' });
    return;
  }

  // Strip trailing single semicolon
  const cleaned = rawSql.replace(/;+\s*$/, '');
  if (cleaned.includes(';')) {
    res.status(400).json({ error: 'Only a single read-only SQL statement is allowed.' });
    return;
  }

  if (!/^(SELECT|WITH|PRAGMA\s+table_info)/i.test(cleaned)) {
    res.status(400).json({
      error: 'Only SELECT, WITH, or PRAGMA table_info queries are permitted in the SQL Explorer.',
    });
    return;
  }

  const ro = getReadonlyDb();
  try {
    const stmt = ro.prepare(cleaned);
    const rows = stmt.all();
    const columns =
      rows.length > 0 && typeof rows[0] === 'object' && rows[0] !== null
        ? Object.keys(rows[0] as Record<string, unknown>)
        : stmt.columns().map((c) => c.name);
    res.json({ columns, rows, rowCount: rows.length });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'SQL execution failed.';
    res.status(400).json({ error: msg });
  } finally {
    ro.close();
  }
});

// ==================== VITE / STATIC SERVING ====================
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build not found. Run npm run build.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`LedgerWork server listening on http://localhost:${PORT}`);
  });
}

startServer();
