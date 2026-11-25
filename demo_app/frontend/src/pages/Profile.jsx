import { useState } from "react";
import { LoaderCircle, CheckCircle2, AlertTriangle } from "lucide-react";
import { useAuth } from "../context/AuthContext.jsx";
import { updateProfile } from "../services/api";
import { formatCents } from "../components/TransactionTable.jsx";

export default function Profile() {
  const { user, refreshUser } = useAuth();
  const [fullName, setFullName] = useState(user?.full_name || "");
  const [email, setEmail] = useState(user?.email || "");
  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState("");
  const [error, setError] = useState("");

  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

  const onSubmit = async (e) => {
    e.preventDefault();
    setSuccess("");
    setError("");
    if (!fullName.trim()) return setError("Full name is required.");
    if (!emailValid) return setError("Please enter a valid email address.");
    setSaving(true);
    try {
      const updated = await updateProfile({ full_name: fullName.trim(), email: email.trim() });
      setSuccess("Profile updated successfully.");
      // Keep context in sync; do not trust a stale snapshot.
      refreshUser().catch(() => undefined);
      if (updated?.role !== user?.role) {
        setError("Note: the server returned a different role than expected.");
      }
    } catch (err) {
      setError(err.message || "Could not update profile.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Profile</h1>
        <p className="text-sm text-slate-500">Your account details.</p>
      </div>

      {success && (
        <div role="status" className="flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700 ring-1 ring-emerald-200">
          <CheckCircle2 size={16} /> {success}
        </div>
      )}
      {error && (
        <div role="alert" className="flex items-center gap-2 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700 ring-1 ring-rose-200">
          <AlertTriangle size={16} /> {error}
        </div>
      )}

      <div className="card p-6">
        <div className="flex items-center gap-4">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-100 text-lg font-bold text-indigo-700">
            {(user?.full_name || user?.username || "?").charAt(0).toUpperCase()}
          </div>
          <div>
            <p className="font-semibold text-slate-900">{user?.full_name}</p>
            <p className="text-sm text-slate-500">@{user?.username}</p>
            <div className="mt-1 flex gap-2">
              <span className="badge-info">{user?.role}</span>
              {user?.is_admin && <span className="badge-warn">admin</span>}
            </div>
          </div>
        </div>
        <dl className="mt-6 grid grid-cols-2 gap-4 border-t border-slate-200 pt-5 text-sm">
          <div>
            <dt className="text-xs font-semibold tracking-wide text-slate-500 uppercase">User ID</dt>
            <dd className="mt-0.5 font-mono text-slate-800">#{user?.id}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold tracking-wide text-slate-500 uppercase">Balance</dt>
            <dd className="mt-0.5 font-semibold text-slate-800">{formatCents(user?.balance_cents)}</dd>
          </div>
        </dl>
      </div>

      <form className="card space-y-5 p-6" onSubmit={onSubmit} noValidate>
        <h2 className="font-semibold text-slate-900">Edit profile</h2>
        <p className="text-xs text-slate-500">
          The backend only accepts full_name and email changes. Role, admin flag and balance are
          server-managed.
        </p>
        <div>
          <label className="label" htmlFor="fullName">Full name</label>
          <input id="fullName" className="input" maxLength={100} value={fullName} onChange={(e) => setFullName(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input id="email" className="input" type="email" maxLength={100} value={email} onChange={(e) => setEmail(e.target.value)} />
          {!emailValid && <p className="mt-1 text-xs text-rose-600">Enter a valid email address.</p>}
        </div>
        <button className="btn-primary" type="submit" disabled={saving || !emailValid}>
          {saving && <LoaderCircle size={16} className="animate-spin" />}
          {saving ? "Saving…" : "Save changes"}
        </button>
      </form>
    </div>
  );
}
