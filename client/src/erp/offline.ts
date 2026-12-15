// Things recorded on a phone with no signal are kept here and sent when the network returns.
import { useEffect, useState } from "react";

const KEY = "erp_offline_queue";
type Item = { url: string; body: Record<string, unknown>; label: string };

const read = (): Item[] => { try { return JSON.parse(localStorage.getItem(KEY) ?? "[]"); } catch { return []; } };
const write = (items: Item[]) => { try { localStorage.setItem(KEY, JSON.stringify(items.slice(-200))); } catch { /* storage full or blocked */ } };

export const pendingCount = () => read().length;

export function enqueue(url: string, body: Record<string, unknown>, label: string) {
  write([...read(), { url, body, label }]);
  window.dispatchEvent(new Event("erp-queue"));
}

/** Sends what is waiting. Items the server refuses are dropped and reported; network failures stay queued. */
export async function flush(): Promise<{ sent: number; refused: string[] }> {
  const items = read();
  const keep: Item[] = [], refused: string[] = [];
  let sent = 0, offline = false;
  for (const item of items) {
    if (offline) { keep.push(item); continue; }
    try {
      const res = await fetch(item.url, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(item.body) });
      if (res.ok) sent++;
      else if (res.status >= 500 || res.status === 401) keep.push(item);
      else refused.push(`${item.label}: ${(await res.json().catch(() => null))?.message ?? res.statusText}`);
    } catch { offline = true; keep.push(item); }
  }
  write(keep);
  window.dispatchEvent(new Event("erp-queue"));
  return { sent, refused };
}

/** Number of items waiting to be sent; retries every 30 seconds and when the network comes back. */
export function useOfflineQueue() {
  const [count, setCount] = useState(pendingCount());
  useEffect(() => {
    const update = () => setCount(pendingCount());
    const retry = () => { if (pendingCount()) flush(); };
    window.addEventListener("erp-queue", update);
    window.addEventListener("online", retry);
    const timer = window.setInterval(retry, 30_000);
    retry();
    return () => { window.removeEventListener("erp-queue", update); window.removeEventListener("online", retry); window.clearInterval(timer); };
  }, []);
  return count;
}

/** Where is this device right now? Rejects with a plain-language reason. */
export function currentPosition(): Promise<{ lat: number; lng: number; accuracy: number }> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error("This device cannot give its location."));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy) }),
      (e) => reject(new Error(e.code === 1 ? "Location is switched off for this page. Allow location in the browser and try again." : "Could not get your location. Move to an open area and try again.")),
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 0 },
    );
  });
}

export const isLocalDemo = () => ["localhost", "127.0.0.1"].includes(window.location.hostname);

/** While `active`, sends the device position about once a minute. Works only while the page stays open. */
export function useTrailReporter(active: boolean) {
  useEffect(() => {
    if (!active || !navigator.geolocation) return;
    let buffer: { lat: number; lng: number; accuracy: number; at: string }[] = [];
    let lastAt = 0;
    const id = navigator.geolocation.watchPosition(
      (p) => {
        const now = Date.now();
        if (now - lastAt < 60_000) return;
        lastAt = now;
        buffer.push({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy), at: new Date(now).toISOString() });
      },
      () => { /* permission or signal lost: keep what we have */ },
      { enableHighAccuracy: true, maximumAge: 20_000 },
    );
    const send = async () => {
      if (!buffer.length) return;
      const points = buffer; buffer = [];
      enqueue("/api/me/trail", { points }, "Location trail");
      await flush();
    };
    const timer = window.setInterval(send, 120_000);
    return () => { navigator.geolocation.clearWatch(id); window.clearInterval(timer); void send(); };
  }, [active]);
}
