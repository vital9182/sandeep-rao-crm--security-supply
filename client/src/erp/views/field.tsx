// Staff marking their own attendance (with the site boundary check) and the supervisor's review of it.
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, LogIn, LogOut, MapPin, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Screen } from "@shared/erp/modules";
import { api, byId, done, isoDate, niceDate, niceMonth, Row, showError, useData } from "../lib";
import { Badge, Card, DataTable, FileInput, Select } from "../ui";
import { currentPosition, enqueue, flush, isLocalDemo, useOfflineQueue } from "../offline";
import { t, useLang } from "../lang";

type Mine = {
  employee: { id: string; name: string; code: string };
  site: { id: string; name: string; lat: number | null; lng: number | null; radius: number } | null;
  checkins: Row[];
  marks: Record<string, string>;
  today: string;
};

const TONE: Record<string, "green" | "amber" | "red" | "grey"> = { Verified: "green", Accepted: "green", "Outside site": "red", "Unclear location": "amber", "Site has no map pin": "amber" };
export const CheckinBadge = ({ status }: { status: string }) => <Badge text={status} tone={TONE[status] ?? "grey"} />;

const isNetworkError = (e: unknown) => !navigator.onLine || e instanceof TypeError;

/** Check in / check out from the phone. Location is read from the device, never typed. */
export function MyAttendance(_: { screen: Screen }) {
  const qc = useQueryClient();
  const queued = useOfflineQueue();
  const lang = useLang();
  const tr = (s: string) => t(s, lang);
  const { data: mine, error, isLoading } = useQuery<Mine>({ queryKey: ["myAttendance"], queryFn: () => api<Mine>("GET", "/api/me/attendance"), refetchInterval: 60_000 });
  const [busy, setBusy] = useState(false);
  const [photo, setPhoto] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [demoSpot, setDemoSpot] = useState(false);

  if (isLoading) return <Card className="p-6 text-muted-foreground">Loading…</Card>;
  if (error || !mine) return <Card className="p-6 text-destructive">{(error as Error)?.message ?? "Could not load."} This page is for staff who have an employee record linked to their login.</Card>;

  const today = mine.checkins.filter((c) => c.date === mine.today).sort((a, b) => String(a.at).localeCompare(String(b.at)));
  const last = today.at(-1);
  const isIn = last?.type === "In";
  const next = isIn ? "Out" : "In";

  const go = async () => {
    setBusy(true);
    setMessage(null);
    try {
      let pos: { lat: number; lng: number; accuracy: number };
      try { pos = await currentPosition(); }
      catch (e) {
        // Only on a developer's own machine, where there is no GPS: use the site's pin so the demo can be tried
        if ((isLocalDemo() || window.self !== window.top) && mine.site?.lat != null && mine.site?.lng != null) { pos = { lat: mine.site.lat, lng: mine.site.lng, accuracy: 10 }; setDemoSpot(true); }
        else throw e;
      }
      const body = { type: next, ...pos, at: new Date().toISOString(), photo: photo || undefined };
      try {
        const r = await api<{ status: string; distance: number | null; radius: number; present: boolean; time: string }>("POST", "/api/me/checkin", body);
        const far = r.distance != null ? ` You are ${Math.round(r.distance)} m from the site (allowed ${r.radius} m).` : "";
        setMessage(r.status === "Verified"
          ? { ok: true, text: `Checked ${next === "In" ? "in" : "out"} at ${r.time}.${r.present && next === "In" ? " Marked present for today." : ""}${far}` }
          : { ok: false, text: `Saved at ${r.time}, but not verified: ${r.status}.${far} Your supervisor will review it before you are marked present.` });
        setPhoto("");
        await qc.invalidateQueries({ queryKey: ["myAttendance"] });
        await qc.invalidateQueries({ queryKey: ["data"] });
      } catch (e) {
        if (!isNetworkError(e)) throw e;
        enqueue("/api/me/checkin", body, `Check ${next.toLowerCase()} ${new Date().toTimeString().slice(0, 5)}`);
        setMessage({ ok: false, text: "No network. Your check-in is saved on this phone and will be sent as soon as the signal returns, with the time you pressed the button. Keep this page open or come back to it." });
      }
    } catch (e) { showError(e); }
    setBusy(false);
  };

  const month = mine.today.slice(0, 7);
  const marks = Object.entries(mine.marks).sort((a, b) => Number(b[0]) - Number(a[0])).slice(0, 14);

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <Card className="space-y-4 p-5 text-center">
        <div>
          <p className="text-sm text-muted-foreground">{mine.employee.name} · {mine.employee.code}</p>
          <p className="text-lg font-semibold">{mine.site?.name ?? "No site assigned"}</p>
          {mine.site && mine.site.lat == null && <p className="text-sm text-amber-700">This site has no map pin yet, so check-ins cannot be verified. Ask your office to add it.</p>}
          {mine.site && mine.site.lat != null && <p className="text-xs text-muted-foreground"><MapPin className="inline h-3 w-3" /> {tr("You must be within")} {mine.site.radius} m {tr("of the site")}</p>}
        </div>
        <p className="text-sm">{last ? `Last entry today: ${last.type} at ${last.time}` : tr("You have not checked in today.")}</p>
        <Button size="lg" className="h-16 w-full text-lg" disabled={busy || !mine.site} onClick={go}>
          {next === "In" ? <LogIn /> : <LogOut />} {busy ? tr("Getting your location…") : tr(`Check ${next === "In" ? "In" : "Out"}`)}
        </Button>
        <div className="flex justify-center"><FileInput photo capture value={photo} onChange={setPhoto} /></div>
        <p className="text-xs text-muted-foreground">{tr("Optional selfie. Your phone will ask permission to use your location.")}</p>
        {demoSpot && <p className="text-xs text-amber-700">Demo only: no GPS here, so the site's own pin was used.</p>}
        {message && <p className={`rounded-md p-3 text-sm ${message.ok ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"}`}>{message.ok ? <CheckCircle2 className="mr-1 inline h-4 w-4" /> : null}{message.text}</p>}
        {queued > 0 && (
          <p className="flex items-center justify-center gap-2 text-sm text-amber-700"><WifiOff className="h-4 w-4" /> {queued} entr{queued === 1 ? "y" : "ies"} waiting to be sent
            <Button size="sm" variant="outline" onClick={async () => { const r = await flush(); r.refused.forEach((m) => showError(new Error(m))); if (r.sent) done(`${r.sent} sent`); qc.invalidateQueries({ queryKey: ["myAttendance"] }); }}>Send now</Button></p>
        )}
      </Card>

      <Card className="p-4">
        <p className="mb-2 text-sm font-medium">{tr("Today")}</p>
        {today.length === 0 ? <p className="text-sm text-muted-foreground">{tr("Nothing yet.")}</p> : (
          <ul className="space-y-1 text-sm">{today.map((c, i) => <li key={i} className="flex items-center justify-between"><span>{c.type} · {c.time}</span><CheckinBadge status={c.status} /></li>)}</ul>
        )}
      </Card>

      <Card className="p-4">
        <p className="mb-2 text-sm font-medium">{tr("Your attendance")}, {niceMonth(month)}</p>
        {marks.length === 0 ? <p className="text-sm text-muted-foreground">No marks yet this month.</p> : (
          <div className="flex flex-wrap gap-2">{marks.map(([d, m]) => <span key={d} className="rounded-md border px-2 py-1 text-xs">{d}: <b>{m}</b></span>)}</div>
        )}
      </Card>
    </div>
  );
}

/** Supervisor's list of check-ins, with the ones that failed the boundary check first. */
export function CheckinReview(_: { screen: Screen }) {
  const { data } = useData(["checkins", "employees", "sites", "customers"]);
  const qc = useQueryClient();
  const [status, setStatus] = useState("Needs review");
  const [day, setDay] = useState(isoDate());
  const [busy, setBusy] = useState("");
  const rows = [...data.checkins].filter((c) => (!day || c.date === day) && (status === "All" ? true : status === "Needs review" ? !["Verified", "Accepted"].includes(c.status) : c.status === status))
    .sort((a, b) => String(b.at).localeCompare(String(a.at)));
  const accept = async (id: string) => {
    setBusy(id);
    try { await api("POST", `/api/checkins/${id}/accept`); await qc.invalidateQueries({ queryKey: ["data"] }); done("Accepted and marked present"); } catch (e) { showError(e); }
    setBusy("");
  };
  return (
    <DataTable name="Check-ins" rows={rows} empty="No check-ins match."
      toolbar={<>
        <input type="date" aria-label="Day" className="h-10 rounded-md border bg-card px-3 text-sm" value={day} onChange={(e) => setDay(e.target.value)} />
        <Select label="Status" className="w-44" value={status} onChange={setStatus} options={["Needs review", "All", "Verified", "Accepted", "Outside site", "Unclear location", "Site has no map pin"]} />
      </>}
      columns={[
        { label: "Photo", value: (r) => (r.photo ? "Yes" : "No"), render: (r) => (r.photo ? <a href={r.photo} target="_blank" rel="noreferrer"><img src={r.photo} alt="Selfie" className="h-10 w-10 rounded object-cover" /></a> : <span className="text-muted-foreground">—</span>) },
        { label: "Date", value: (r) => niceDate(r.date) }, { label: "Time", value: (r) => r.time },
        { label: "Employee", value: (r) => byId(data.employees, r.employeeId)?.name }, { label: "Site", value: (r) => byId(data.sites, r.siteId)?.name },
        { label: "Entry", value: (r) => r.type },
        { label: "From site", value: (r) => (r.distance == null ? "" : Math.round(r.distance)), render: (r) => (r.distance == null ? "—" : `${Math.round(r.distance)} m of ${r.radius} m`), right: true },
        { label: "Status", value: (r) => r.status, render: (r) => <CheckinBadge status={r.status} /> },
        { label: "Map", value: (r) => `${Number(r.lat).toFixed(4)}, ${Number(r.lng).toFixed(4)}`, render: (r) => <a className="text-primary underline" target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/?mlat=${r.lat}&mlon=${r.lng}#map=17/${r.lat}/${r.lng}`}>{Number(r.lat).toFixed(4)}, {Number(r.lng).toFixed(4)}</a> },
      ]}
      actions={(r) => r.type === "In" && !["Verified", "Accepted"].includes(r.status) ? <Button size="sm" disabled={busy === r.id} onClick={() => accept(r.id)}>Accept</Button> : null} />
  );
}
