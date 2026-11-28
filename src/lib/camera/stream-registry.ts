// Module-level registry of every active MediaStream produced by getUserMedia
// in the app. Belt-and-suspenders for cases where a component's own cleanup
// doesn't fire (fast route swap, StrictMode double-invoke, unmount during
// getUserMedia pending, etc). Any surface that starts a camera should
// registerStream() on success, and unregisterStream() before stopping.
// Callers that navigate away from the capture flow can stopAllStreams() as
// a hard kill switch — the browser's red "camera on" indicator turns off.

const active = new Set<MediaStream>();

export function registerStream(stream: MediaStream) {
  active.add(stream);
}

export function unregisterStream(stream: MediaStream) {
  active.delete(stream);
}

export function stopAllStreams() {
  active.forEach((stream) => {
    stream.getTracks().forEach((t) => {
      try { t.stop(); } catch {}
    });
  });
  active.clear();
}
