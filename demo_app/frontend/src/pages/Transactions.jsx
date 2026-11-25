import { useEffect, useMemo, useState } from "react";
import { Search, LoaderCircle, AlertTriangle } from "lucide-react";
import { listTransactions } from "../services/api";
import { useAuth } from "../context/AuthContext.jsx";
import TransactionTable from "../components/TransactionTable.jsx";

export default function Transactions() {
  const { user } = useAuth();
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [scope, setScope] = useState("mine"); // mine | all (BOLA visible in vulnerable mode)

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const txs = await listTransactions();
        if (!cancelled) setTransactions(txs);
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

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return transactions
      .filter((tx) => (scope === "mine" ? tx.owner_id === user?.id : true))
      .filter((tx) => (statusFilter === "all" ? true : tx.status === statusFilter))
      .filter((tx) =>
        !q ||
        tx.merchant?.toLowerCase().includes(q) ||
        tx.description?.toLowerCase().includes(q) ||
        String(tx.id) === q
      );
  }, [transactions, query, statusFilter, scope, user]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Transactions</h1>
        <p className="text-sm text-slate-500">
          Loaded by walking GET /transactions/&#123;id&#125; — the backend has no list endpoint.
        </p>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700 ring-1 ring-rose-200" role="alert">
          <AlertTriangle size={16} /> {error}
        </div>
      )}

      <div className="card p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search size={16} className="absolute top-1/2 left-3 -translate-y-1/2 text-slate-400" />
            <input
              className="input pl-9"
              placeholder="Search merchant, description or #id"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search transactions"
            />
          </div>
          <select
            className="input sm:w-40"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by status"
          >
            <option value="all">All statuses</option>
            <option value="completed">Completed</option>
            <option value="pending">Pending</option>
            <option value="failed">Failed</option>
          </select>
          <select
            className="input sm:w-44"
            value={scope}
            onChange={(e) => setScope(e.target.value)}
            aria-label="Ownership scope"
          >
            <option value="mine">My transactions</option>
            <option value="all">All transactions (scope probe)</option>
          </select>
        </div>
      </div>

      <div className="card">
        {loading ? (
          <div className="flex justify-center py-16" role="status" aria-label="Loading transactions">
            <LoaderCircle size={28} className="animate-spin text-indigo-600" />
          </div>
        ) : (
          <TransactionTable transactions={filtered} emptyText="No transactions match your filters." />
        )}
      </div>
    </div>
  );
}
