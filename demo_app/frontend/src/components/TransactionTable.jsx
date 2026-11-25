export function formatCents(cents, currency = "USD") {
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format((cents || 0) / 100);
}

export function formatDateTime(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  return isNaN(d) ? iso : d.toLocaleString();
}

export function StatusBadge({ status }) {
  const map = {
    completed: "badge-success",
    pending: "badge-warn",
    failed: "badge-danger",
  };
  return <span className={map[status] || "badge-info"}>{status || "unknown"}</span>;
}

export default function TransactionTable({ transactions, emptyText = "No transactions yet." }) {
  if (!transactions?.length) {
    return (
      <div className="py-12 text-center text-sm text-slate-500">
        <p className="font-medium">{emptyText}</p>
        <p className="mt-1 text-xs">New payments will appear here after the backend confirms them.</p>
      </div>
    );
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-xs tracking-wide text-slate-500 uppercase">
            <th className="px-4 py-3 font-semibold">ID</th>
            <th className="px-4 py-3 font-semibold">Merchant</th>
            <th className="px-4 py-3 font-semibold">Description</th>
            <th className="px-4 py-3 font-semibold">Amount</th>
            <th className="px-4 py-3 font-semibold">Status</th>
            <th className="px-4 py-3 font-semibold">Date</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {transactions.map((tx) => (
            <tr key={tx.id} className="transition hover:bg-slate-50">
              <td className="px-4 py-3 font-mono text-xs text-slate-500">#{tx.id}</td>
              <td className="px-4 py-3 font-medium text-slate-800">{tx.merchant}</td>
              <td className="max-w-[220px] truncate px-4 py-3 text-slate-600">{tx.description || "—"}</td>
              <td className="px-4 py-3 font-semibold text-slate-900">
                {formatCents(tx.amount_cents, tx.currency)}
              </td>
              <td className="px-4 py-3">
                <StatusBadge status={tx.status} />
              </td>
              <td className="px-4 py-3 text-slate-500">{formatDateTime(tx.created_at)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
