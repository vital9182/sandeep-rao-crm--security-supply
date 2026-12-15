// Puts booked demos on the Agentix Google Calendar. The keys come from the server's environment only (never from the repo):
//   GCAL_CLIENT_ID, GCAL_CLIENT_SECRET, GCAL_REFRESH_TOKEN, and optionally GCAL_CALENDAR_ID (default "primary").
// Without them the feature is simply off and demos are saved as usual.
const TOKEN_URL = process.env.GCAL_TOKEN_URL || "https://oauth2.googleapis.com/token"; // the two can be pointed at a pretend Google in tests
const API = process.env.GCAL_API_BASE || "https://www.googleapis.com/calendar/v3";
export const DEMO_MINUTES = 45;

const cfg = () => ({ id: process.env.GCAL_CLIENT_ID, secret: process.env.GCAL_CLIENT_SECRET, refresh: process.env.GCAL_REFRESH_TOKEN, calendar: process.env.GCAL_CALENDAR_ID || "primary" });
export const calendarConfigured = () => { const c = cfg(); return !!(c.id && c.secret && c.refresh); };

let cached: { token: string; until: number } | null = null;
async function accessToken(): Promise<string> {
  if (cached && cached.until > Date.now() + 60_000) return cached.token;
  const c = cfg();
  const r = await fetch(TOKEN_URL, {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, signal: AbortSignal.timeout(8000),
    body: new URLSearchParams({ client_id: c.id!, client_secret: c.secret!, refresh_token: c.refresh!, grant_type: "refresh_token" }),
  });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error(j.error === "invalid_grant" ? "Google Calendar access has expired: it must be connected again." : `Google sign-in failed (${j.error_description || j.error || r.status})`);
  cached = { token: j.access_token, until: Date.now() + (Number(j.expires_in) || 3600) * 1000 };
  return cached.token;
}

async function api(method: string, path: string, body?: unknown, query: Record<string, string> = {}): Promise<any> {
  const url = `${API}/calendars/${encodeURIComponent(cfg().calendar)}${path}?${new URLSearchParams(query)}`;
  const r = await fetch(url, { method, headers: { authorization: `Bearer ${await accessToken()}`, ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(10_000) });
  if (r.status === 204) return null;
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) { const e: any = new Error(`Google Calendar said: ${j?.error?.message || r.status}`); e.status = r.status; throw e; }
  return j;
}

export type DemoEventInput = {
  leadId: string; name: string; company?: string | null; phone: string; email?: string | null; source?: string | null; formAnswers?: string | null; lastNote?: string | null;
  ownerName?: string | null; ownerEmail?: string | null; hostName: string; hostEmail?: string | null; startsAt: Date; crmUrl: string;
};

export function buildDemoEvent(d: DemoEventInput) {
  const end = new Date(d.startsAt.getTime() + DEMO_MINUTES * 60_000);
  const lines = [
    `Demo with ${d.name}${d.company ? ` (${d.company})` : ""}`,
    "",
    `Phone: ${d.phone}`, d.email ? `Email: ${d.email}` : "", d.source ? `Lead source: ${d.source}` : "",
    `Salesperson: ${d.ownerName || "not assigned"}`, `Demo given by: ${d.hostName}`,
    d.formAnswers ? `\nWhat they told us in the form:\n${d.formAnswers}` : "", d.lastNote ? `\nLatest note:\n${d.lastNote}` : "",
    `\nOpen the lead in the CRM: ${d.crmUrl}`,
    "\nBefore the demo: the salesperson confirms with the lead 1 hour before so they are ready.",
  ].filter((l, i, a) => l !== "" || a[i - 1] !== "");
  const emails = Array.from(new Set([d.hostEmail, d.ownerEmail].filter((e): e is string => !!e)));
  return {
    summary: `Demo: ${d.name}${d.company ? ` (${d.company})` : ""} · AGENTiX`,
    description: lines.join("\n"),
    start: { dateTime: d.startsAt.toISOString(), timeZone: "Asia/Kolkata" }, end: { dateTime: end.toISOString(), timeZone: "Asia/Kolkata" },
    attendees: emails.map((email) => ({ email })),
    reminders: { useDefault: false, overrides: [{ method: "popup", minutes: 60 }, { method: "popup", minutes: 15 }] },
    transparency: "opaque", visibility: "default", guestsCanModify: false,
    extendedProperties: { private: { crmLeadId: d.leadId } },
  };
}

/** Creates the event (or moves the existing one). Returns the event's id and its link. */
export async function upsertDemoEvent(existingId: string | null, d: DemoEventInput): Promise<{ id: string; link: string | null; meet: string | null; created: boolean }> {
  const body = buildDemoEvent(d);
  if (existingId) {
    try {
      const j = await api("PATCH", `/events/${encodeURIComponent(existingId)}`, body, { sendUpdates: "all" });
      return { id: j.id, link: j.htmlLink ?? null, meet: j.hangoutLink ?? null, created: false };
    } catch (e: any) { if (e.status !== 404 && e.status !== 410) throw e; /* deleted in Google meanwhile: make a new one */ }
  }
  const withMeet = { ...body, conferenceData: { createRequest: { requestId: `demo-${d.leadId}-${Date.now()}`, conferenceSolutionKey: { type: "hangoutsMeet" } } } };
  let j: any;
  try { j = await api("POST", "/events", withMeet, { sendUpdates: "all", conferenceDataVersion: "1" }); }
  catch (e: any) { if (e.status === 400 && /conference/i.test(e.message)) j = await api("POST", "/events", body, { sendUpdates: "all" }); else throw e; }
  return { id: j.id, link: j.htmlLink ?? null, meet: j.hangoutLink ?? null, created: true };
}

/** Takes the demo off the calendar (and tells the people invited). */
export async function deleteDemoEvent(id: string): Promise<void> {
  try { await api("DELETE", `/events/${encodeURIComponent(id)}`, undefined, { sendUpdates: "all" }); }
  catch (e: any) { if (e.status !== 404 && e.status !== 410) throw e; }
}
