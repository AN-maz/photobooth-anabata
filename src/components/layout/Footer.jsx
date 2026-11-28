import { Link } from "react-router-dom";

export default function Footer() {
  return (
    <footer className="relative z-10 border-t border-gold-300/15 bg-night-900/60 backdrop-blur-sm">
      <div className="mx-auto flex max-w-6xl flex-col items-center gap-3 px-5 py-8 text-center">
        <Link to="/" className="flex items-center gap-2">
          <span className="font-accent text-lg text-gold-400">七夕</span>
          <span className="font-display font-bold text-transparent bg-clip-text bg-gradient-to-r from-gold-300 to-gold-500">
            Photobooth Anabata
          </span>
        </Link>
        <p className="max-w-md text-sm text-paper/60">
          Photobooth online gratis dengan sentuhan langit festival — foto sepuasnya, unduh hasilnya, bagi ke dunia. ✦
        </p>
        <p className="text-xs text-paper/40">
          © {new Date().getFullYear()} Photobooth Anabata. Dibuat dengan penuh cinta di bawah langit Qixi.
        </p>
      </div>
    </footer>
  );
}
