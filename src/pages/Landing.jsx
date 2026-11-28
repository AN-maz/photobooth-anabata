import {
  Camera,
  Sparkles,
  Timer,
  Zap,
  Clapperboard,
  ImageUp,
  Download,
  Share2,
  ChevronDown,
  Wand2,
} from "lucide-react";
import { Button } from "../components/ui/Button.jsx";
import { Card } from "../components/ui/Card.jsx";
import { Mascot } from "../components/ui/Mascot.jsx";
import FrameCard from "../components/catalog/FrameCard.jsx";
import { getCatalogFrames } from "../components/catalog/frameData.js";
import heroImg from "../assets/hero.png";

const STEPS = [
  {
    icon: Wand2,
    title: "1. Pilih Frame",
    desc: "Milih-milih dulu: photostrip, grid 2x2, atau polaroid. Ada banyak gaya, tinggal cocok-cocokin sama vibe kamu.",
  },
  {
    icon: Camera,
    title: "2. Foto & Posen",
    desc: "Boleh pakai webcam laptop atau kamera HP. Ada efek kamera, timer, motion trigger — tinggal strike a pose!",
  },
  {
    icon: Download,
    title: "3. Download & Bagi",
    desc: "Strip HD langsung ke galeri kamu, lengkap sama timelapse sesinya. Share ke IG story? Gas.",
  },
];

const FEATURES = [
  { icon: Sparkles, title: "Efek Kamera", desc: "Filter & efek real-time biar tiap jepretan langsung estetik." },
  { icon: Timer, title: "Timer", desc: "Countdown biar kamu sempat beresin pose tanpa buru-buru." },
  { icon: Zap, title: "Motion Trigger", desc: "Kamera auto-jepret pas kamu gerak — nggak perlu neken apa-apa." },
  { icon: Clapperboard, title: "Timelapse", desc: "Seluruh sesi fotomu dirangkum jadi video kecil yang lucu." },
  { icon: ImageUp, title: "Upload Foto", desc: "Nggak mau motret? Upload foto dari galeri aja, tetap bisa." },
];

const FAQ = [
  {
    q: "Berapa harganya?",
    a: "Gratis! Serius, nggak ada biaya sesekali pun. Buka booth, foto sepuasnya.",
  },
  {
    q: "Butuh install aplikasi?",
    a: "Nggak perlu. Semuanya jalan langsung di browser HP atau laptop — cukup izinkan akses kamera.",
  },
  {
    q: "Bisa retake kalau hasilnya jelek?",
    a: "Bisa banget. Retake sampai kamu puas, ganti frame juga boleh kapan aja.",
  },
  {
    q: "Hasil fotonya disimpan di mana?",
    a: "Langsung ke kamu — download strip HD + timelapse sesi. Photobooth Anabata nggak nyimpen fotomu.",
  },
];

export default function Landing() {
  const frames = getCatalogFrames();
  const featured = frames.slice(0, 4);

  return (
    <div className="flex flex-col">
      {/* ============ HERO ============ */}
      <section className="relative overflow-hidden px-5 pb-20 pt-16 sm:pt-24">
        <div
          className="pointer-events-none absolute left-1/2 top-0 h-[500px] w-[900px] max-w-none -translate-x-1/2 opacity-60"
          style={{
            background:
              "radial-gradient(ellipse at center, rgba(134,65,145,0.5), transparent 65%)",
          }}
          aria-hidden
        />

        <div className="relative mx-auto grid max-w-6xl items-center gap-12 md:grid-cols-[1.2fr_0.8fr]">
          <div className="text-center md:text-left">
            <span className="inline-flex items-center gap-2 rounded-full border border-gold-300/30 bg-white/5 px-4 py-1.5 font-display text-xs uppercase tracking-[0.2em] text-gold-300">
              <Sparkles size={14} /> Festival{" "}
              <span className="font-accent text-sm normal-case tracking-normal">七夕 · Qixi</span> Edition
            </span>

            <h1 className="mt-5 font-display text-4xl font-bold leading-[1.05] sm:text-5xl lg:text-6xl">
              Abadikan Momenmu
              <br />
              di Bawah Langit{" "}
              <span className="font-accent text-transparent bg-clip-text bg-gradient-to-r from-gold-300 via-gold-400 to-gold-500">
                七夕
              </span>
            </h1>

            <p className="mx-auto mt-5 max-w-xl text-base leading-relaxed text-paper/70 md:mx-0 lg:text-lg">
              Photobooth online gratis — pilih frame favoritmu, foto lewat webcam, lalu unduh
              strip HD + timelapse-nya. Semua seru, semua gratis, tanpa aplikasi. ✦
            </p>

            <div className="mt-8 flex flex-wrap items-center justify-center gap-4 md:justify-start">
              <Button to="/booth" size="lg">
                <Camera size={20} /> Mulai Foto
              </Button>
              <Button to="/frames" variant="secondary" size="lg">
                Lihat Frame
              </Button>
            </div>

            <p className="mt-4 inline-flex items-center gap-2 text-sm text-paper/50">
              <Share2 size={14} className="text-gold-400" /> Gratis tanpa daftar — langsung foto!
            </p>
          </div>

          {/* Hero visual */}
          <div className="relative mx-auto flex max-w-sm items-center justify-center">
            <div className="glow-gold absolute inset-6 rounded-full bg-nebula-500/30 blur-3xl" aria-hidden />
            <img
              src={heroImg}
              alt="Ilustrasi langit festival Anabata"
              className="relative w-full rounded-2xl border border-gold-300/20 drop-shadow-[0_10px_40px_rgba(134,65,145,0.5)]"
            />
            <div className="absolute -bottom-4 -left-4 rotate-[-8deg]">
              <Mascot pose={1} size={96} />
            </div>
            <div className="absolute -right-2 -top-4 rotate-[10deg]">
              <Mascot pose={2} size={72} />
            </div>
          </div>
        </div>

        <div className="mt-14 flex justify-center text-gold-400/60">
          <ChevronDown size={28} className="animate-bounce" aria-hidden />
        </div>
      </section>

      {/* ============ CARA KERJA ============ */}
      <section id="cara-kerja" className="px-5 py-20">
        <div className="mx-auto max-w-6xl">
          <div className="mb-12 text-center">
            <span className="font-display text-xs font-bold uppercase tracking-[0.25em] text-gold-400">Cara Kerja</span>
            <h2 className="mt-2 font-display text-3xl font-bold sm:text-4xl">Cuma 3 Langkah, Gampang Banget</h2>
            <p className="mx-auto mt-3 max-w-lg text-paper/60">
              Dari milih frame sampai hasilnya ada di galeri — kurang dari lima menit.
            </p>
          </div>

          <div className="grid gap-6 md:grid-cols-3">
            {STEPS.map((s) => (
              <Card key={s.title} className="text-center transition hover:-translate-y-1 hover:glow-gold">
                <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-nebula-400/60 to-nebula-500/60 text-gold-300">
                  <s.icon size={26} />
                </div>
                <h3 className="mb-2 font-display text-lg font-semibold text-gold-300">{s.title}</h3>
                <p className="text-sm leading-relaxed text-paper/70">{s.desc}</p>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* ============ FITUR ============ */}
      <section className="px-5 py-20">
        <div className="mx-auto max-w-6xl">
          <div className="mb-12 text-center">
            <span className="font-display text-xs font-bold uppercase tracking-[0.25em] text-gold-400">Fitur</span>
            <h2 className="mt-2 font-display text-3xl font-bold sm:text-4xl">Bukan Sekadar Jepret-Jepret</h2>
          </div>

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-5">
            {FEATURES.map((f) => (
              <Card key={f.title} className="text-center transition hover:border-gold-400/40">
                <f.icon size={24} className="mx-auto mb-3 text-gold-400" />
                <h3 className="mb-1.5 font-display text-sm font-semibold">{f.title}</h3>
                <p className="text-xs leading-relaxed text-paper/60">{f.desc}</p>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* ============ PREVIEW FRAME ============ */}
      <section className="px-5 py-20">
        <div className="mx-auto max-w-6xl">
          <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
            <div>
              <span className="font-display text-xs font-bold uppercase tracking-[0.25em] text-gold-400">Frame</span>
              <h2 className="mt-2 font-display text-3xl font-bold sm:text-4xl">Pilih Vibe Kamu</h2>
              <p className="mt-2 text-paper/60">Beberapa frame andalan kita — masih ada yang lain di halaman frame.</p>
            </div>
            <Button to="/frames" variant="secondary" size="sm">
              Lihat Semua Frame →
            </Button>
          </div>

          <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-4">
            {featured.map((frame) => (
              <FrameCard key={frame.id} frame={frame} />
            ))}
          </div>
        </div>
      </section>

      {/* ============ CTA BANNER ============ */}
      <section className="px-5 py-16">
        <div className="card-surface glow-gold mx-auto max-w-4xl overflow-hidden px-6 py-14 text-center">
          <span className="font-accent text-3xl text-gold-400">七夕</span>
          <h2 className="mt-3 font-display text-3xl font-bold sm:text-4xl">
            Siap Foto? Booth-nya Udah{" "}
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-gold-300 to-gold-500">Nungguin</span>
          </h2>
          <p className="mx-auto mt-3 max-w-md text-paper/70">
            Gratis, nggak perlu daftar, tinggal buka kamera. Yuk, jangan biarkan momennya lewat!
          </p>
          <div className="mt-7">
            <Button to="/booth" size="lg">
              <Camera size={20} /> Mulai Foto Sekarang
            </Button>
          </div>
        </div>
      </section>

      {/* ============ FAQ ============ */}
      <section className="px-5 pb-24 pt-8">
        <div className="mx-auto max-w-3xl">
          <h2 className="mb-8 text-center font-display text-2xl font-bold sm:text-3xl">Sering Ditanya</h2>
          <div className="flex flex-col gap-3">
            {FAQ.map((item) => (
              <details key={item.q} className="card-surface group px-5 py-4">
                <summary className="cursor-pointer list-none font-display text-sm font-semibold text-gold-300">
                  <span className="mr-2 inline-block text-gold-400 transition group-open:rotate-90">›</span>
                  {item.q}
                </summary>
                <p className="mt-3 pl-5 text-sm leading-relaxed text-paper/70">{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
