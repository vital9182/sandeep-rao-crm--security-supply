import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { LocateFixed, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useQuery } from "@tanstack/react-query";
import { api, byId, Data, done, Me, isoDate, monthOf, niceDate, niceMonth, Row, showError, useData, useSave } from "../lib";
import { daysIn } from "@shared/erp/payroll";
import { Badge, Card, DataTable, FileInput, inputClass, Modal, Select } from "../ui";
import { monthOptions, Report } from "./report";
import { distanceMeters, DEFAULT_RADIUS, MAX_ACCURACY } from "@shared/erp/extras";
import { currentPosition, isLocalDemo, useTrailReporter } from "../offline";

const officersIn = (data: Data) => data.employees.filter((e) => e.designation === "Field Officer" && e.status !== "Left");
const byTime = (a: Row, b: Row) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`);
const nowTime = () => new Date().toTimeString().slice(0, 5);

function RouteMap({ points, trail = [] }: { points: { lat: number; lng: number; label: string }[]; trail?: [number, number][] }) {
  const ref = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  useEffect(() => {
    map.current = L.map(ref.current!).setView([28.46, 77.03], 11);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap contributors" }).addTo(map.current);
    layer.current = L.layerGroup().addTo(map.current);
    return () => { map.current?.remove(); map.current = null; };
  }, []);
  const key = JSON.stringify([points, trail.length, trail.at(-1)]);
  useEffect(() => {
    if (!map.current || !layer.current) return;
    layer.current.clearLayers();
    const coords = points.map((p) => [p.lat, p.lng] as [number, number]);
    points.forEach((p, i) => {
      const icon = L.divIcon({ className: "", iconSize: [28, 28], iconAnchor: [14, 14], html: `<div style="width:28px;height:28px;border-radius:99px;background:${i === points.length - 1 ? "#16a34a" : "#c2500a"};color:#fff;border:2px solid #fff;display:flex;align-items:center;justify-content:center;font:600 12px sans-serif;box-shadow:0 1px 4px #0006">${i + 1}</div>` });
      const tip = document.createElement("span");
      tip.textContent = p.label;
      L.marker(coords[i], { icon }).bindPopup(tip).addTo(layer.current!);
    });
    if (coords.length > 1) L.polyline(coords, { color: "#c2500a", weight: 4, dashArray: "8 6" }).addTo(layer.current);
    if (trail.length > 1) L.polyline(trail, { color: "#2563eb", weight: 3 }).bindPopup("Recorded location trail").addTo(layer.current);
    const all = [...coords, ...trail];
    if (all.length) map.current.fitBounds(L.latLngBounds(all).pad(0.2), { maxZoom: 15 });
  }, [key]);
  return <div ref={ref} className="relative z-0 h-[420px] w-full rounded-xl border" />;
}

export function Tracking() {
  const { data } = useData(["duty", "sites", "employees", "trails"]);
  const [date, setDate] = useState("");
  const [officer, setOfficer] = useState("");
  const latest = data.duty.map((d) => d.date as string).sort().at(-1) ?? isoDate();
  const day = date || latest;
  const officers = officersIn(data);
  const entries = data.duty.filter((d) => d.date === day).sort(byTime);
  const selected = officer || entries[0]?.employeeId || officers[0]?.id || "";
  const route = entries.filter((d) => d.employeeId === selected);
  const trailRec = data.trails.find((t) => t.employeeId === selected && t.date === day);
  const trail: [number, number][] = (trailRec?.points ?? []).map((p: Row) => [Number(p.lat), Number(p.lng)] as [number, number]);
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <input aria-label="Date" type="date" className={`${inputClass} w-44`} value={day} onChange={(e) => setDate(e.target.value)} />
        <span className="text-sm text-muted-foreground">{niceDate(day)}</span>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {officers.map((o) => {
          const mine = entries.filter((d) => d.employeeId === o.id);
          const last = mine.at(-1);
          const state = !last ? "Not started" : last.type === "End duty" ? "Ended" : "On duty";
          return (
            <button key={o.id} onClick={() => setOfficer(o.id)} className={`rounded-xl border bg-card p-3 text-left ${selected === o.id ? "border-primary ring-1 ring-primary" : ""}`}>
              <div className="flex items-center justify-between gap-2"><span className="truncate font-medium">{o.name}</span><Badge text={state} tone={state === "On duty" ? "green" : state === "Ended" ? "grey" : "amber"} /></div>
              <div className="text-sm text-muted-foreground">{last ? `${last.time} · ${byId(data.sites, last.siteId)?.name ?? "On the way"}` : "No entry"}</div>
              <div className="text-xs text-muted-foreground">{mine.filter((d) => d.type === "Site visit").length} site visits</div>
            </button>
          );
        })}
      </div>
      <div className="grid gap-3 lg:grid-cols-[1fr_320px]">
        <RouteMap points={route.filter((r) => r.lat && r.lng).map((r) => ({ lat: Number(r.lat), lng: Number(r.lng), label: `${r.time} ${r.type} - ${byId(data.sites, r.siteId)?.name ?? ""}` }))} trail={trail} />
        <Card className="max-h-[420px] overflow-y-auto p-4">
          <h3 className="mb-2 font-semibold">Full day activity</h3>
          <p className="mb-2 text-xs text-muted-foreground">{trail.length ? `Blue line: ${trail.length} recorded positions, last at ${trailRec?.points?.at(-1)?.t ?? ""}.` : "No location trail was recorded. A trail is only recorded while the officer keeps the app open on duty."}</p>
          <ol className="space-y-3 border-l-2 pl-4">
            {route.map((r, i) => (
              <li key={r.id} className="relative">
                <span className="absolute -left-[23px] top-1 h-3 w-3 rounded-full bg-primary" />
                <div className="text-sm font-medium">{i + 1}. {r.time} · {r.type}</div>
                <div className="text-sm text-muted-foreground">{byId(data.sites, r.siteId)?.name}{r.note ? ` — ${r.note}` : ""}</div>
              </li>
            ))}
            {!route.length && <li className="text-sm text-muted-foreground">No activity on this day.</li>}
          </ol>
        </Card>
      </div>
    </>
  );
}

export function MarkDuty() {
  const { data } = useData(["employees", "sites", "duty"]);
  const save = useSave();
  const [employeeId, setEmployee] = useState("");
  const [type, setType] = useState("Start duty");
  const [siteId, setSite] = useState("");
  const [photo, setPhoto] = useState("");
  const [note, setNote] = useState("");
  const [at, setAt] = useState<{ lat: number; lng: number; accuracy?: number; sample?: boolean } | null>(null);
  const officers = officersIn(data);
  const { data: me } = useQuery<Me>({ queryKey: ["me"], queryFn: () => api<Me>("GET", "/api/me") });
  const own = officers.find((o) => o.id === me?.employeeId);
  const officer = own?.id || employeeId || officers[0]?.id || "";
  const site = byId(data.sites, siteId) ?? data.sites[0];

  const todays = data.duty.filter((d) => d.date === isoDate() && d.employeeId === officer).sort(byTime);
  const onDuty = !!todays.length && todays.at(-1)!.type !== "End duty" && officer === me?.employeeId;
  useTrailReporter(onDuty); // positions are sent about once a minute while this page stays open

  const locate = async () => {
    try {
      const p = await currentPosition();
      setAt(p);
    } catch (e) {
      // A developer's computer has no GPS: only there may the site's own pin stand in, and it is marked as a sample
      if (isLocalDemo() && site?.lat) setAt({ lat: Number(site.lat), lng: Number(site.lng), sample: true, accuracy: 10 });
      else showError(e);
    }
  };
  const boundary = (): string => {
    if (!at || at.sample || !site?.lat || !site?.lng) return at?.sample ? "Sample location" : "No site pin";
    if ((at.accuracy ?? 0) > MAX_ACCURACY) return "Unclear location";
    return distanceMeters(at, { lat: Number(site.lat), lng: Number(site.lng) }) <= Number(site.radius || DEFAULT_RADIUS) ? "Inside site" : "Outside site";
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[420px_1fr]">
      <Card className="space-y-3 p-5">
        <div><div className="mb-1 text-sm font-medium">Field officer</div><Select label="Field officer" value={officer} onChange={setEmployee} options={(own ? [own] : officers).map((o) => ({ value: o.id, label: o.name }))} /></div>
        <div className="grid grid-cols-3 gap-2">{["Start duty", "Site visit", "End duty"].map((t) => <Button key={t} variant={type === t ? "default" : "outline"} onClick={() => setType(t)}>{t}</Button>)}</div>
        <div><div className="mb-1 text-sm font-medium">Site</div><Select label="Site" value={site?.id ?? ""} onChange={(v) => { setSite(v); setAt(null); }} options={data.sites.map((s) => ({ value: s.id, label: s.name }))} /></div>
        <div><div className="mb-1 text-sm font-medium">Photo</div><FileInput value={photo} onChange={setPhoto} photo capture /></div>
        <Button variant="outline" className="w-full" onClick={locate}><LocateFixed /> {at ? `${at.lat.toFixed(4)}, ${at.lng.toFixed(4)}${at.sample ? " (demo location: this computer has no GPS)" : ""}` : "Get my location"}</Button>
        <input aria-label="Note" className={inputClass} placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
        <Button className="h-12 w-full text-base" disabled={!officer || !photo || !at || save.isPending}
          onClick={() => save.mutate(
            { collection: "duty", record: { employeeId: officer, date: isoDate(), time: nowTime(), type, siteId: site!.id, lat: at!.lat, lng: at!.lng, accuracy: at!.accuracy, boundary: boundary(), photo, note, sampleLocation: at!.sample } },
            { onSuccess: () => { done(`${type} recorded at ${nowTime()}${boundary() === "Outside site" ? " (outside the site boundary: your supervisor will see this)" : ""}`); setPhoto(""); setAt(null); setNote(""); } },
          )}>Submit</Button>
        {(!photo || !at) && <p className="text-center text-xs text-muted-foreground">A photo and location are needed.</p>}
      </Card>
      <Card className="p-5">
        <h3 className="mb-2 font-semibold">Today</h3>
        {data.duty.filter((d) => d.date === isoDate() && d.employeeId === officer).sort(byTime).map((d) => (
          <div key={d.id} className="flex items-center gap-3 border-b py-2 last:border-0">
            {d.photo && <img src={d.photo} alt="" className="h-10 w-10 rounded object-cover" />}
            <div className="text-sm"><b>{d.time}</b> · {d.type} · {byId(data.sites, d.siteId)?.name}</div>
          </div>
        ))}
        {!data.duty.some((d) => d.date === isoDate() && d.employeeId === officer) && <p className="text-sm text-muted-foreground">Nothing recorded today.</p>}
      </Card>
    </div>
  );
}

export function DutyReports() {
  const { data } = useData(["duty", "sites", "employees"]);
  const [officer, setOfficer] = useState("");
  const rows = [...data.duty].sort(byTime).reverse().filter((d) => !officer || d.employeeId === officer);
  return (
    <DataTable name="Duty reports" rows={rows}
      toolbar={<Select label="Officer" className="w-52" value={officer} onChange={setOfficer} placeholder="All officers" options={officersIn(data).map((o) => ({ value: o.id, label: o.name }))} />}
      columns={[
        { label: "Photo", value: (r) => (r.photo ? "Yes" : "No"), render: (r) => (r.photo ? <a href={r.photo} target="_blank" rel="noreferrer"><img src={r.photo} alt="Duty" className="h-10 w-10 rounded object-cover" /></a> : <span className="text-muted-foreground">Sample</span>) },
        { label: "Date", value: (r) => niceDate(r.date) }, { label: "Time", value: (r) => r.time }, { label: "Officer", value: (r) => byId(data.employees, r.employeeId)?.name },
        { label: "Entry", value: (r) => r.type }, { label: "Site", value: (r) => byId(data.sites, r.siteId)?.name },
        { label: "Location", value: (r) => `${Number(r.lat).toFixed(4)}, ${Number(r.lng).toFixed(4)}`, render: (r) => <a className="text-primary underline" target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/?mlat=${r.lat}&mlon=${r.lng}#map=16/${r.lat}/${r.lng}`}>{Number(r.lat).toFixed(4)}, {Number(r.lng).toFixed(4)}</a> },
        { label: "At site?", value: (r) => r.boundary ?? "", render: (r) => (r.boundary ? <Badge text={r.boundary} tone={r.boundary === "Inside site" ? "green" : r.boundary === "Outside site" ? "red" : "amber"} /> : <span className="text-muted-foreground">—</span>) },
        { label: "Note", value: (r) => r.note },
      ]} />
  );
}

export function OfficerMuster() {
  const { data } = useData(["duty", "employees"]);
  const [month, setMonth] = useState(monthOf(0));
  const days = Array.from({ length: daysIn(month) }, (_, i) => String(i + 1).padStart(2, "0"));
  return <Report title={`Officer muster roll ${niceMonth(month)}`} total={false}
    toolbar={<Select label="Month" className="w-32" value={month} onChange={setMonth} options={monthOptions()} />}
    cols={[["Officer", "name"], ["Days on duty", "total", "num"], ...days.map((d) => [d, d] as [string, string])]}
    rows={officersIn(data).map((o) => {
      const marks = Object.fromEntries(days.map((d) => [d, data.duty.some((x) => x.employeeId === o.id && x.date === `${month}-${d}`) ? "P" : "–"]));
      return { name: o.name, total: Object.values(marks).filter((m) => m === "P").length, ...marks };
    })} />;
}

export function SiteReports() {
  const { data } = useData(["siteReports", "sites", "customers", "mappings", "questions"]);
  const save = useSave();
  const [adding, setAdding] = useState(false);
  const [viewing, setViewing] = useState<Row | null>(null);
  const [siteId, setSite] = useState("");
  const [by, setBy] = useState("");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const questions = (data.mappings.find((m) => m.siteId === siteId)?.questionIds ?? []).map((id: string) => byId(data.questions, id)).filter(Boolean) as Row[];
  const issues = (r: Row) => r.answers.filter((a: any) => a.answer === "No" || a.answer === "1" || a.answer === "2").length;
  return (
    <>
      <DataTable name="Site reports" rows={[...data.siteReports].reverse()}
        toolbar={<Button onClick={() => { setAdding(true); setAnswers({}); setSite(data.mappings[0]?.siteId ?? ""); }}><Plus /> New visit report</Button>}
        columns={[
          { label: "Date", value: (r) => niceDate(r.date) }, { label: "Site", value: (r) => byId(data.sites, r.siteId)?.name },
          { label: "Client", value: (r) => byId(data.customers, byId(data.sites, r.siteId)?.customerId)?.name }, { label: "Visited by", value: (r) => r.by },
          { label: "Questions", value: (r) => r.answers.length, right: true },
          { label: "Issues", value: (r) => issues(r), render: (r) => <Badge text={issues(r) ? `${issues(r)} to fix` : "All good"} tone={issues(r) ? "red" : "green"} /> },
        ]}
        actions={(r) => <Button size="sm" variant="outline" onClick={() => setViewing(r)}>View</Button>} />
      {viewing && (
        <Modal title={`Visit report - ${byId(data.sites, viewing.siteId)?.name}`} description={`${niceDate(viewing.date)} by ${viewing.by}`} onClose={() => setViewing(null)}>
          {viewing.answers.map((a: any, i: number) => <div key={i} className="border-b pb-2 text-sm"><div className="text-muted-foreground">{a.activity}: {a.question}</div><div className="font-medium">{a.answer}</div></div>)}
        </Modal>
      )}
      {adding && (
        <Modal title="New visit report" onClose={() => setAdding(false)}>
          <Select label="Site" value={siteId} onChange={(v) => { setSite(v); setAnswers({}); }} placeholder="Choose a site" options={data.sites.map((s) => ({ value: s.id, label: s.name }))} />
          <input aria-label="Visited by" className={inputClass} placeholder="Visited by" value={by} onChange={(e) => setBy(e.target.value)} />
          {siteId && !questions.length && <p className="text-sm text-muted-foreground">No questions for this site yet. Add them under “Map to Sites”.</p>}
          {questions.map((q) => (
            <div key={q.id}>
              <div className="mb-1 text-sm font-medium">{q.activity}: {q.question}</div>
              {q.answerType === "Text"
                ? <input aria-label={q.question} className={inputClass} value={answers[q.id] ?? ""} onChange={(e) => setAnswers((s) => ({ ...s, [q.id]: e.target.value }))} />
                : <div className="flex gap-2">{(q.answerType === "Yes / No" ? ["Yes", "No"] : ["1", "2", "3", "4", "5"]).map((o) => <Button key={o} type="button" size="sm" variant={answers[q.id] === o ? "default" : "outline"} onClick={() => setAnswers((s) => ({ ...s, [q.id]: o }))}>{o}</Button>)}</div>}
            </div>
          ))}
          <Button disabled={!questions.length || !by.trim() || questions.some((q) => !answers[q.id]) || save.isPending}
            onClick={() => save.mutate(
              { collection: "siteReports", record: { siteId, by, date: isoDate(), answers: questions.map((q) => ({ activity: q.activity, question: q.question, answer: answers[q.id] })) } },
              { onSuccess: () => { setAdding(false); done("Report saved"); } },
            )}>Save report</Button>
        </Modal>
      )}
    </>
  );
}
