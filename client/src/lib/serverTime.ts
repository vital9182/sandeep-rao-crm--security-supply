// The time on the server is the real time. A phone or PC with a wrong clock must not skew "overdue", "due today",
// the suggested follow-up or the "recorded at" shown on the Lead Desk. We learn the difference once and keep it fresh.
let offset = 0;

/** The real current time in milliseconds (the server's clock). */
export const serverNow = () => Date.now() + offset;

/** Ask the server what time it is (the HTTP Date header, whole seconds) and remember how far this device is off. */
export async function syncServerTime(): Promise<void> {
  try {
    const t0 = Date.now();
    const r = await fetch("/api/health", { cache: "no-store" });
    const h = r.headers.get("date");
    if (!h) return;
    const t1 = Date.now();
    const server = new Date(h).getTime();
    if (Number.isFinite(server)) offset = server + 500 - (t0 + t1) / 2; // the header is cut to the second, so add half of one
  } catch { /* keep the last known difference */ }
}
