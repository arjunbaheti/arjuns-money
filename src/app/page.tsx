import { db } from "@/lib/db";
import { status } from "@/lib/runner";
import { money, shortDate } from "@/lib/format";
import SyncPanel from "@/components/SyncPanel";

export const dynamic = "force-dynamic";

interface Row {
  id: string;
  created_at: string;
  description: string;
  amount_cents: number;
  status: string;
  transaction_type: string | null;
  transfer_account_id: string | null;
  category: string | null;
  account: string | null;
}

export default function Home() {
  const s = status();
  if (!s.tokenConfigured) return <Setup />;

  const rows = db().prepare(`
    SELECT t.id, t.created_at, t.description, t.amount_cents, t.status, t.transaction_type, t.transfer_account_id,
           c.name AS category, a.name AS account
    FROM transactions t
    LEFT JOIN categories c ON c.id = t.category_id
    LEFT JOIN accounts a ON a.id = t.account_id
    ORDER BY t.created_at DESC
    LIMIT 100`).all() as Row[];

  const balances = db().prepare("SELECT name, type, balance_cents FROM accounts ORDER BY type DESC, name").all() as
    { name: string; type: string; balance_cents: number }[];
  const total = balances.reduce((sum, a) => sum + a.balance_cents, 0);

  return (
    <main className="wrap">
      <header className="top">
        <div className="brand">Arjun&rsquo;s Money <span>· Up</span></div>
        <SyncPanel initial={s} />
      </header>

      <section className="stats">
        <Stat label="Total balance" value={money(total)} sub={`${balances.length} accounts`} />
        {balances.slice(0, 2).map((a) => (
          <Stat key={a.name} label={a.name} value={money(a.balance_cents)} sub={a.type === "SAVER" ? "Saver" : "Spending"} />
        ))}
        <Stat label="History" value={s.transactions.toLocaleString()} sub={s.oldest ? `since ${shortDate(s.oldest)}` : "not synced yet"} />
      </section>

      <div className="section-title">
        <h2>Latest transactions</h2>
        <span className="meta">{s.held > 0 ? `${s.held} pending` : ""}</span>
      </div>
      <div className="panel">
        {rows.length === 0 ? (
          <p className="muted" style={{ padding: 20, margin: 0 }}>No transactions yet. The first sync pulls your full history; it takes about half a minute.</p>
        ) : (
          <table className="tx">
            <thead>
              <tr><th>Date</th><th>Description</th><th>Category</th><th>Account</th><th className="amount">Amount</th></tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="muted tabular">{shortDate(r.created_at)}</td>
                  <td>
                    {r.description}
                    {r.status === "HELD" && <span className="chip held">Pending</span>}
                    {r.transfer_account_id && <span className="chip transfer">Between accounts</span>}
                  </td>
                  <td className="muted">{r.category ?? (r.transaction_type ?? "—")}</td>
                  <td className="muted">{r.account}</td>
                  <td className={`amount tabular ${r.amount_cents > 0 ? "in" : ""}`}>{money(r.amount_cents, { sign: r.amount_cents > 0 })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </main>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="panel stat">
      <div className="label">{label}</div>
      <div className="value tabular">{value}</div>
      {sub && <div className="sub">{sub}</div>}
    </div>
  );
}

function Setup() {
  return (
    <main className="wrap">
      <div className="panel setup">
        <h1>Connect your Up account</h1>
        <p className="muted">Arjun&rsquo;s Money reads your transactions with an Up personal access token. It stays on this Mac.</p>
        <ol>
          <li>Get a token in the Up app (or at <code>api.up.com.au</code>).</li>
          <li>In this project folder, copy <code>.env.example</code> to <code>.env</code>.</li>
          <li>Paste the token after <code>UP_API_TOKEN=</code>, save, and restart the app.</li>
        </ol>
      </div>
    </main>
  );
}
