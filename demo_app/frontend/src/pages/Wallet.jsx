import { useEffect, useState } from "react";
import { Wallet as WalletIcon, PlusCircle, Ban, LoaderCircle } from "lucide-react";
import { useAuth } from "../context/AuthContext.jsx";
import { getProfile, listTransactions } from "../services/api";
import { formatCents, formatDateTime } from "../components/TransactionTable.jsx";

export default function Wallet() {
  const { user, refreshUser } = useAuth();
  const [balance, setBalance] = useState(user?.balance_cents);
  const [activity, setActivity] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [profile, txs] = await Promise.all([getProfile(), listTransactions()]);
        if (cancelled) return;
        setBalance(profile.balance_cents);
        setActivity(txs.filter((tx) => tx.owner_id === profile.id).sort((a, b) => b.id - a.id));
      } catch {
        /* balance falls back to the logged-in user snapshot */
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [refreshUser]);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Wallet</h1>
        <p className="text-sm text-slate-500">Your simulated balance and recent wallet activity.</p>
      </div>

      <div className="rounded-2xl bg-indigo-800 p-7 text-white shadow-lg">
        <div className="flex items-center gap-2 text-sm text-indigo-200">
          <WalletIcon size={16} /> Available balance
        </div>
        {loading ? (
          <LoaderCircle size={24} className="mt-3 animate-spin" />
        ) : (
          <p className="mt-2 text-4xl font-bold tracking-tight">{formatCents(balance)}</p>
        )}
        <p className="mt-2 text-xs text-indigo-200">Simulated funds · no real money is involved.</p>
      </div>

      <div className="card flex items-start gap-3 p-5">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
          <Ban size={18} />
        </div>
        <div>
          <p className="text-sm font-semibold text-slate-800">Add money is unavailable</p>
          <p className="mt-1 text-xs text-slate-500">
            The backend does not expose a wallet top-up endpoint, so this feature is intentionally not
            implemented. Balance only changes when you send a payment.
          </p>
        </div>
      </div>

      <div className="card">
        <div className="border-b border-slate-200 px-5 py-4">
          <h2 className="font-semibold text-slate-900">Wallet activity</h2>
        </div>
        {loading ? (
          <div className="flex justify-center py-12" role="status" aria-label="Loading activity">
            <LoaderCircle size={24} className="animate-spin text-indigo-600" />
          </div>
        ) : activity.length === 0 ? (
          <p className="py-12 text-center text-sm text-slate-500">No wallet activity yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {activity.map((tx) => (
              <li key={tx.id} className="flex items-center justify-between px-5 py-3.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-800">{tx.merchant}</p>
                  <p className="text-xs text-slate-400">{formatDateTime(tx.created_at)}</p>
                </div>
                <span className="text-sm font-semibold text-rose-600">-{formatCents(tx.amount_cents, tx.currency)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
