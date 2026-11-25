import { Package } from "lucide-react";

export default function Orders() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Orders</h1>
        <p className="text-sm text-slate-500">Order management would live here.</p>
      </div>
      <div className="card flex flex-col items-center gap-3 py-16 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
          <Package size={24} />
        </div>
        <p className="text-sm font-semibold text-slate-700">Orders are not available</p>
        <p className="max-w-sm text-xs text-slate-500">
          The backend (demo_app/main.py) does not expose any order endpoints, so this page cannot
          show real data. No fake orders are displayed by design.
        </p>
      </div>
    </div>
  );
}
