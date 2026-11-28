/** Ready-to-post captions for the finished strip (local pool, no AI). */
const CAPTIONS = [
  "✨ Soft Y2K Energy • LazyDazy Moments",
  "🌸 Korean Studio Vibe • Always Aesthetic",
  "💖 Bestie Dump • Captured with Love",
  "📸 Picture Perfect • Unforgettable Memories",
  "☕ Sunday Mood • Vintage Photobooth",
  "⚡ Cyber Pop Energy • Photobooth Memories",
  "🎀 Cute & Iconic • LazyDazy Photobooth",
  "🕊️ Soft Girl / Soft Boy Energy • Pure Vibe",
  "🫶 Satu strip, seribu cerita",
  "🎞️ Good photo, good mood",
  "🌈 Lazy day, dazy memories",
  "😎 Main character energy only",
];

/** Random caption, never the same as `previous`. */
export function pickCaption(previous?: string | null): string {
  const pool = CAPTIONS.filter((c) => c !== previous);
  return pool[Math.floor(Math.random() * pool.length)];
}
