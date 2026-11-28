/**
 * Naming of a session's files in the public `strips` bucket. Everything is keyed
 * by the transaction id, which is unguessable and doubles as the share-page id:
 *   <txId>.jpeg        — the photo strip
 *   <txId>.live.mp4    — the Live Strip video (or .webm)
 * All of it is deleted by the daily cleanup cron after 24h.
 */

export const STRIP_IMAGE_EXTS = ["jpeg", "jpg", "png", "webp"] as const;
export const LIVE_VIDEO_EXTS = ["mp4", "webm"] as const;

export function liveVideoPath(txId: string, ext: (typeof LIVE_VIDEO_EXTS)[number]): string {
  return `${txId}.live.${ext}`;
}

export function sanitizeShareId(id: string): string {
  return id.replace(/[^a-z0-9_-]/gi, "_");
}

/** Splits a bucket filename into its share id and kind, or null if it isn't a strip file. */
export function parseStripFilename(
  name: string,
): { id: string; kind: "image" | "video"; ext: string } | null {
  const video = /^(.+)\.live\.(mp4|webm)$/.exec(name);
  if (video) return { id: video[1], kind: "video", ext: video[2] };
  const image = /^(.+)\.(jpeg|jpg|png|webp)$/.exec(name);
  if (image) return { id: image[1], kind: "image", ext: image[2] };
  return null;
}
