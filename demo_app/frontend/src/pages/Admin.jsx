import { useEffect, useState } from "react";
import { ShieldCheck, LoaderCircle, AlertTriangle } from "lucide-react";
import { listAdminUsers, listTransactions } from "../services/api";
import { formatCents, formatDateTime } from "../components/TransactionTable.jsx";

export default function Admin() {
  const [users, setUsers] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [userList, txs] = await Promise.all([listAdminUsers(), listTransactions()]);
        if (cancelled) return;
        setUsers(userList);
        setTransactions(txs);
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Admin dashboard</h1>
        <p className="text-sm text-slate-500">User management and payment overview.</p>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700 ring-1 ring-rose-200" role="alert">
          <AlertTriangle size={16} /> {error}
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-16" role="status" aria-label="Loading admin data">
          <LoaderCircle size={28} className="animate-spin text-indigo-600" />
        </div>
      ) : (
        <>
          <div className="card">
            <div className="flex items-center gap-2 border-b border-slate-200 px-5 py-4">
              <ShieldCheck size={16} className="text-indigo-700" />
              <h2 className="font-semibold text-slate-900">Users ({users.length})</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs tracking-wide text-slate-500 uppercase">
                    <th className="px-4 py-3 font-semibold">ID</th>
                    <th className="px-4 py-3 font-semibold">Username</th>
                    <th className="px-4 py-3 font-semibold">Full name</th>
                    <th className="px-4 py-3 font-semibold">Email</th>
                    <th className="px-4 py-3 font-semibold">Role</th>
                    <th className="px-4 py-3 font-semibold">Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users.map((u) => (
                    <tr key={u.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono text-xs text-slate-500">#{u.id}</td>
                      <td className="px-4 py-3 font-medium text-slate-800">{u.username}</td>
                      <td className="px-4 py-3 text-slate-600">{u.full_name}</td>
                      <td className="px-4 py-3 text-slate-600">{u.email}</td>
                      <td className="px-4 py-3">
                        <span className={u.is_admin ? "badge-warn" : "badge-info"}>{u.role}</span>
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-800">{formatCents(u.balance_cents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card">
            <div className="border-b border-slate-200 px-5 py-4">
              <h2 className="font-semibold text-slate-900">All payments ({transactions.length})</h2>
            </div>
            <ul className="divide-y divide-slate-100">
              {[...transactions].sort((a, b) => b.id - a.id).map((tx) => (
                <li key={tx.id} className="flex items-center justify-between px-5 py-3.5">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-800">
                      #{tx.id} · {tx.merchant} <span className="text-slate-400">({tx.owner_username})</span>
                    </p>
                    <p className="text-xs text-slate-400">{formatDateTime(tx.created_at)}</p>
                  </div>
                  <span className="text-sm font-semibold text-slate-800">{formatCents(tx.amount_cents, tx.currency)}</span>
                </li>
              ))}
              {transactions.length === 0 && (
                <li className="py-10 text-center text-sm text-slate-500">No transactions in the store.</li>
              )}
            </ul>
          </div>
        </>
      )}
    </div>
  );
}
