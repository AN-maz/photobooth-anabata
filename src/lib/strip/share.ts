/**
 * Client-side sharing for the Anabata booth — no server, no uploads.
 * The old LazyDazy share.ts uploaded strips/videos to Supabase Storage via
 * /api routes; here sharing goes straight through the Web Share API and falls
 * back to a plain download (see download.ts) when the browser can't share files.
 */

export interface ShareResult {
  /** "shared" = the share sheet completed, "downloaded" = fell back to a download, "cancelled" = user closed it. */
  outcome: "shared" | "downloaded" | "cancelled";
}

/**
 * Share a Blob through the Web Share API. Resolves "cancelled" when the user
 * dismisses the share sheet (AbortError). Throws only on real share failures
 * the caller may want to surface.
 */
export async function shareBlob(blob: Blob, filename: string, title: string): Promise<ShareResult> {
  const file = new File([blob], filename, { type: blob.type || "application/octet-stream" });

  // Files need canShare() — plain navigator.share({ files }) throws on unsupported browsers.
  const nav = typeof navigator !== "undefined" ? navigator : undefined;
  if (nav && typeof nav.canShare === "function" && nav.canShare({ files: [file] })) {
    try {
      await nav.share({ files: [file], title });
      return { outcome: "shared" };
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return { outcome: "cancelled" };
      throw err;
    }
  }

  // Browser can't share files — caller should fall back to saveBlob().
  return { outcome: "downloaded" };
}

/** True when this browser can put the given blob on a share sheet. */
export function canShareBlob(blob: Blob): boolean {
  try {
    const file = new File([blob], "probe", { type: blob.type || "application/octet-stream" });
    return (
      typeof navigator !== "undefined" &&
      typeof navigator.canShare === "function" &&
      navigator.canShare({ files: [file] })
    );
  } catch {
    return false;
  }
}
