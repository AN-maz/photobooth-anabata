import { useState } from "react";
import { Link, NavLink } from "react-router-dom";
import { Menu, X, Camera } from "lucide-react";
import { Button } from "../ui/Button.jsx";

const LINKS = [
  { to: "/", label: "Beranda" },
  { to: "/frames", label: "Frame" },
];

export default function Navbar() {
  const [open, setOpen] = useState(false);

  const linkCls = ({ isActive }) =>
    `font-display text-sm tracking-wide transition-colors ${
      isActive ? "text-gold-300" : "text-paper/70 hover:text-gold-300"
    }`;

  return (
    <header className="sticky top-0 z-40 border-b border-gold-300/15 bg-night-900/70 backdrop-blur-md">
      <nav className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-3">
        <Link to="/" className="flex items-center gap-2.5">
          <span className="font-accent text-xl leading-none text-gold-400">七夕</span>
          <span className="font-display text-lg font-bold tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-gold-300 via-gold-400 to-gold-500">
            Photobooth Anabata
          </span>
        </Link>

        {/* Desktop */}
        <div className="hidden items-center gap-7 md:flex">
          {LINKS.map((l) => (
            <NavLink key={l.to} to={l.to} end={l.to === "/"} className={linkCls}>
              {l.label}
            </NavLink>
          ))}
          <Button to="/booth" size="sm">
            <Camera size={16} /> Mulai Foto
          </Button>
        </div>

        {/* Mobile toggle */}
        <button
          className="rounded-lg p-2 text-gold-300 hover:bg-white/10 md:hidden"
          onClick={() => setOpen(!open)}
          aria-label={open ? "Tutup menu" : "Buka menu"}
          aria-expanded={open}
        >
          {open ? <X size={22} /> : <Menu size={22} />}
        </button>
      </nav>

      {/* Mobile menu */}
      {open && (
        <div className="border-t border-gold-300/10 bg-night-900/90 px-5 py-4 md:hidden">
          <div className="flex flex-col gap-4">
            {LINKS.map((l) => (
              <NavLink key={l.to} to={l.to} end={l.to === "/"} className={linkCls} onClick={() => setOpen(false)}>
                {l.label}
              </NavLink>
            ))}
            <Button to="/booth" size="sm" className="w-full" onClick={() => setOpen(false)}>
              <Camera size={16} /> Mulai Foto
            </Button>
          </div>
        </div>
      )}
    </header>
  );
}
