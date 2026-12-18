import { useEffect, useState } from 'react';
import { Play } from 'lucide-react';
import { api } from '../api';

const PRESET_QUERIES = [
  {
    label: 'Monthly Earnings (SUM, COUNT, AVG)',
    sql: `SELECT
  strftime('%Y-%m', p.payment_date) AS month,
  COUNT(p.payment_id) AS payment_count,
  SUM(p.amount_paid) AS total_collected,
  ROUND(AVG(p.amount_paid), 2) AS avg_payment
FROM Payments p
GROUP BY strftime('%Y-%m', p.payment_date)
ORDER BY month DESC;`,
  },
  {
    label: 'Pending & Overdue Invoices (JOIN + WHERE)',
    sql: `SELECT
  i.invoice_number,
  c.company AS client_company,
  g.title AS gig_title,
  i.due_date,
  i.status,
  i.amount AS billed,
  COALESCE(SUM(p.amount_paid), 0) AS paid,
  (i.amount - COALESCE(SUM(p.amount_paid), 0)) AS balance_due
FROM Invoices i
JOIN Clients c ON i.client_id = c.client_id
JOIN Gigs g ON i.gig_id = g.gig_id
LEFT JOIN Payments p ON i.invoice_id = p.invoice_id
WHERE i.status IN ('Pending', 'Overdue')
GROUP BY i.invoice_id
ORDER BY i.due_date ASC;`,
  },
  {
    label: 'Client Lifetime Earnings (LEFT JOIN + GROUP BY)',
    sql: `SELECT
  c.company,
  c.name AS contact,
  COUNT(DISTINCT g.gig_id) AS total_gigs,
  ROUND(AVG(g.rate * g.hours), 2) AS avg_gig_value,
  COALESCE(SUM(p.amount_paid), 0) AS total_collected
FROM Clients c
LEFT JOIN Gigs g ON c.client_id = g.client_id
LEFT JOIN Invoices i ON g.gig_id = i.gig_id
LEFT JOIN Payments p ON i.invoice_id = p.invoice_id
GROUP BY c.client_id
ORDER BY total_collected DESC;`,
  },
];

export function SqlExplorerView() {
  const [tables, setTables] = useState<Array<{ name: string; sql: string; rowCount: number }>>([]);
  const [sql, setSql] = useState(PRESET_QUERIES[0].sql);
  const [result, setResult] = useState<{
    columns: string[];
    rows: Array<Record<string, unknown>>;
    rowCount: number;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    api
      .getSqlSchema()
      .then((res) => setTables(res.tables))
      .catch(() => {});
    runQuery(PRESET_QUERIES[0].sql);
  }, []);

  const runQuery = async (queryText = sql) => {
    setRunning(true);
    setError(null);
    try {
      const data = await api.runSqlQuery(queryText);
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Query failed.');
      setResult(null);
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Schema Cards */}
      <section className="space-y-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            SQLite Relational Schema
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Four normalized tables enforcing PRIMARY KEY, FOREIGN KEY, and NOT NULL constraints
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {tables.map((t) => (
            <div key={t.name} className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="mb-2.5 flex items-center justify-between border-b border-slate-100 pb-2">
                <h3 className="font-mono text-sm font-semibold text-slate-900">{t.name}</h3>
                <span className="font-mono text-xs text-slate-500 tabular-nums">
                  {t.rowCount} rows
                </span>
              </div>
              <pre className="overflow-x-auto rounded-md bg-slate-50 p-3 font-mono text-[11px] leading-relaxed text-slate-700">
                {t.sql}
              </pre>
            </div>
          ))}
        </div>
      </section>

      {/* Interactive Read-Only SQL Console */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Read-Only SQL Query Runner
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Run SELECT queries with WHERE, JOIN, GROUP BY, SUM(), COUNT(), and AVG() against the live SQLite database
            </p>
          </div>
          <button
            type="button"
            onClick={() => runQuery(sql)}
            disabled={running}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <Play className="h-3.5 w-3.5" />
            <span>{running ? 'Running...' : 'Run Query'}</span>
          </button>
        </div>

        <div className="space-y-4 p-6">
          <div className="flex flex-wrap gap-2">
            {PRESET_QUERIES.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  setSql(preset.sql);
                  runQuery(preset.sql);
                }}
                className="rounded-md border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0"
              >
                {preset.label}
              </button>
            ))}
          </div>

          <textarea
            aria-label="SQL query editor"
            value={sql}
            onChange={(e) => setSql(e.target.value)}
            rows={7}
            spellCheck={false}
            className="w-full rounded-lg border border-slate-300 bg-slate-50 p-3.5 font-mono text-xs leading-relaxed text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
          />

          {error && (
            <div className="rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
              {error}
            </div>
          )}

          {result && (
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <div className="border-b border-slate-200 bg-slate-50 px-4 py-2 text-xs text-slate-600 tabular-nums">
                {result.rowCount} {result.rowCount === 1 ? 'row' : 'rows'} returned
              </div>
              {result.rows.length === 0 ? (
                <p className="px-4 py-6 text-center text-xs text-slate-500">
                  Query executed successfully and returned 0 rows.
                </p>
              ) : (
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 font-mono text-slate-600">
                      {result.columns.map((col) => (
                        <th key={col} className="px-4 py-2 font-semibold whitespace-nowrap">
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono">
                    {result.rows.map((row, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/70">
                        {result.columns.map((col) => (
                          <td
                            key={col}
                            className="px-4 py-2 text-slate-800 whitespace-nowrap tabular-nums"
                          >
                            {row[col] === null || row[col] === undefined ? 'NULL' : String(row[col])}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
