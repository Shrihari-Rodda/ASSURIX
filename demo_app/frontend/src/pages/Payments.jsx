import { useState } from "react";
import { Send, LoaderCircle, CheckCircle2, AlertTriangle } from "lucide-react";
import { useAuth } from "../context/AuthContext.jsx";
import { createPayment, getProfile } from "../services/api";
import { formatCents } from "../components/TransactionTable.jsx";

export default function Payments() {
  const { user, refreshUser } = useAuth();
  const [merchant, setMerchant] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [description, setDescription] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null); // {ok, title, lines[]}
  const [error, setError] = useState("");

  const amountCents = Math.round(parseFloat(amount || "0") * 100);
  const valid = merchant.trim().length > 0 && amountCents > 0 && currency.length === 3;

  const submit = async () => {
    setSubmitting(true);
    setError("");
    try {
      const payment = await createPayment({
        amount_cents: amountCents,
        currency: currency.toUpperCase(),
        merchant: merchant.trim(),
        description: description.trim(),
      });
      await refreshUser().catch(() => getProfile());
      setResult({
        ok: true,
        title: `Payment confirmed (#${payment.transaction_id})`,
        lines: [
          `Amount: ${formatCents(payment.amount_cents, payment.currency)}`,
          `Merchant: ${payment.merchant}`,
          `Status: ${payment.status}`,
          `New balance: ${formatCents(payment.balance_cents)}`,
        ],
      });
      setConfirming(false);
      setMerchant("");
      setAmount("");
      setDescription("");
    } catch (err) {
      setResult(null);
      setConfirming(false);
      setError(err.status === 400 && /insufficient/i.test(err.message)
        ? "Insufficient funds for this payment."
        : err.message || "Payment failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Send payment</h1>
        <p className="text-sm text-slate-500">Pay a merchant from your simulated balance.</p>
      </div>

      {result && (
        <div
          role="status"
          className={`rounded-xl px-4 py-3 text-sm ring-1 ${
            result.ok ? "bg-emerald-50 text-emerald-800 ring-emerald-200" : "bg-rose-50 text-rose-800 ring-rose-200"
          }`}
        >
          <div className="flex items-center gap-2 font-semibold">
            {result.ok ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
            {result.title}
          </div>
          <ul className="mt-1.5 space-y-0.5 text-xs">
            {result.lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      )}

      {error && (
        <div role="alert" className="flex items-center gap-2 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700 ring-1 ring-rose-200">
          <AlertTriangle size={16} /> {error}
        </div>
      )}

      <form
        className="card space-y-5 p-6"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) setConfirming(true);
        }}
        noValidate
      >
        <div>
          <label className="label" htmlFor="merchant">Merchant / recipient</label>
          <input id="merchant" className="input" value={merchant} onChange={(e) => setMerchant(e.target.value)} placeholder="Coffee Shop" />
        </div>
        <div className="grid grid-cols-3 gap-4">
          <div className="col-span-2">
            <label className="label" htmlFor="amount">Amount (USD)</label>
            <input
              id="amount"
              className="input"
              type="number"
              min="0.01"
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="12.50"
            />
          </div>
          <div>
            <label className="label" htmlFor="currency">Currency</label>
            <input id="currency" className="input" maxLength={3} value={currency} onChange={(e) => setCurrency(e.target.value.toUpperCase())} />
          </div>
        </div>
        <div>
          <label className="label" htmlFor="description">Payment note</label>
          <input id="description" className="input" maxLength={200} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Lunch with team" />
        </div>
        <p className="text-xs text-slate-500">
          Available balance: <span className="font-semibold text-slate-700">{formatCents(user?.balance_cents)}</span> · payments are simulated and confirmed by the backend only.
        </p>
        <button className="btn-primary w-full" type="submit" disabled={!valid || submitting}>
          {submitting ? <LoaderCircle size={16} className="animate-spin" /> : <Send size={16} />}
          Review payment
        </button>
      </form>

      {confirming && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 px-4" role="dialog" aria-modal="true" aria-labelledby="confirm-title">
          <div className="card w-full max-w-sm p-6">
            <h2 id="confirm-title" className="text-lg font-semibold text-slate-900">Confirm payment</h2>
            <dl className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-slate-500">Merchant</dt><dd className="font-medium">{merchant}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">Amount</dt><dd className="font-semibold">{formatCents(amountCents, currency)}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">Note</dt><dd className="font-medium">{description || "—"}</dd></div>
            </dl>
            <div className="mt-6 flex gap-3">
              <button className="btn-secondary flex-1" onClick={() => setConfirming(false)} disabled={submitting}>Cancel</button>
              <button className="btn-primary flex-1" onClick={submit} disabled={submitting}>
                {submitting && <LoaderCircle size={16} className="animate-spin" />}
                {submitting ? "Paying…" : "Pay now"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
