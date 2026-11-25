import { Menu, LogOut } from "lucide-react";
import { useAuth } from "../context/AuthContext.jsx";

export default function Navbar({ onMenu }) {
  const { user, logout } = useAuth();

  return (
    <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200 bg-white/80 px-4 backdrop-blur lg:px-8">
      <div className="flex items-center gap-3">
        <button
          className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 lg:hidden"
          onClick={onMenu}
          aria-label="Open menu"
        >
          <Menu size={20} />
        </button>
        <p className="text-sm text-slate-500">
          Welcome back, <span className="font-semibold text-slate-800">{user?.full_name || user?.username}</span>
        </p>
      </div>
      <div className="flex items-center gap-3">
        <span className="badge-info hidden sm:inline-flex">Simulated payments</span>
        <button className="btn-secondary !px-3 !py-2" onClick={logout} title="Log out">
          <LogOut size={16} />
          <span className="hidden sm:inline">Logout</span>
        </button>
      </div>
    </header>
  );
}
