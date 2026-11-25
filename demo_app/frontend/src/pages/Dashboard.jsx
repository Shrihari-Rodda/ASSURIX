import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Wallet, ReceiptText, Send, TrendingUp, AlertTriangle, LoaderCircle } from "lucide-react";
import { useAuth } from "../context/AuthContext.jsx";
import { getProfile, listTransactions } from "../services/api";
import StatCard from "../components/StatCard.jsx";
import TransactionTable, { formatCents, formatDateTime } from "../components/TransactionTable.jsx";

export default function Dashboard() {
  const { user } = useAuth();
  const [profile, setProfile] = useState(user);
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [freshProfile, txs] = await Promise.all([getProfile(), listTransactions()]);
        if (cancelled) return;
        setProfile(freshProfile);
        setTransactions(txs.filter((tx) => tx.owner_id === freshProfile.id));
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

  const mine = transactions;
  const totalSpent = mine.reduce((sum, tx) => sum + (tx.amount_cents || 0), 0);
  const recent = [...mine].sort((a, b) => b.id - a.id).slice(0, 5);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Dashboard</h1>
        <p className="text-sm text-slate-500">Overview of your simulated payment activity.</p>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700 ring-1 ring-rose-200" role="alert">
          <AlertTriangle size={16} /> {error}
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-16" role="status" aria-label="Loading dashboard">
          <LoaderCircle size={28} className="animate-spin text-indigo-600" />
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard icon={Wallet} label="Wallet balance" value={formatCents(profile?.balance_cents)} sub="Simulated funds" tone="indigo" />
            <StatCard icon={ReceiptText} label="Total transactions" value={mine.length} sub="Confirmed by backend" tone="emerald" />
            <StatCard icon={TrendingUp} label="Total spent" value={formatCents(totalSpent)} sub="Sum of your payments" tone="amber" />
            <StatCard icon={Send} label="Quick action" value="Send a payment" sub="POST /payments" tone="slate" />
          </div>

          <div className="flex flex-wrap gap-3">
            <Link to="/payments" className="btn-primary">
              <Send size={16} /> Send payment
            </Link>
            <Link to="/transactions" className="btn-secondary">
              <ReceiptText size={16} /> View all transactions
            </Link>
          </div>

          <div className="card">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <h2 className="font-semibold text-slate-900">Recent transactions</h2>
              <Link to="/transactions" className="text-sm font-medium text-indigo-700 hover:underline">
                View all
              </Link>
            </div>
            <TransactionTable transactions={recent} emptyText="You have no transactions yet." />
          </div>

          <p className="text-xs text-slate-400">
            Last refreshed {formatDateTime(new Date().toISOString())} · all amounts are simulated.
          </p>
        </>
      )}
    </div>
  );
}
