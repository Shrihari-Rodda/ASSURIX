import { NavLink } from "react-router-dom";
import {
  LayoutDashboard,
  Send,
  Wallet,
  ReceiptText,
  Package,
  UserRound,
  ShieldCheck,
} from "lucide-react";
import { useAuth } from "../context/AuthContext.jsx";

const base =
  "flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium text-slate-600 transition hover:bg-indigo-50 hover:text-indigo-800";
const active = "bg-indigo-700 text-white shadow-sm hover:bg-indigo-700 hover:text-white";

export default function Sidebar({ open, onClose }) {
  const { user } = useAuth();

  const items = [
    { to: "/", label: "Dashboard", icon: LayoutDashboard },
    { to: "/payments", label: "Send Payment", icon: Send },
    { to: "/wallet", label: "Wallet", icon: Wallet },
    { to: "/transactions", label: "Transactions", icon: ReceiptText },
    { to: "/orders", label: "Orders", icon: Package },
    { to: "/profile", label: "Profile", icon: UserRound },
  ];
  if (user?.is_admin) items.push({ to: "/admin", label: "Admin", icon: ShieldCheck });

  return (
    <>
      {open && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 transform bg-white shadow-lg ring-1 ring-slate-200 transition-transform duration-200 lg:static lg:translate-x-0 ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
        aria-label="Main navigation"
      >
        <div className="flex h-16 items-center gap-2.5 border-b border-slate-200 px-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-700 text-white">
            <ShieldCheck size={20} />
          </div>
          <div>
            <p className="text-sm font-bold tracking-tight text-slate-900">ASSURIX Pay</p>
            <p className="text-[11px] text-slate-400">Simulated · demo data only</p>
          </div>
        </div>
        <nav className="space-y-1 p-3">
          {items.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === "/"}
              className={({ isActive }) => `${base} ${isActive ? active : ""}`}
              onClick={onClose}
            >
              <Icon size={18} />
              {label}
            </NavLink>
          ))}
        </nav>
        <p className="absolute bottom-4 px-5 text-[11px] leading-relaxed text-slate-400">
          Security-testing target. All payments are simulated and never real.
        </p>
      </aside>
    </>
  );
}
