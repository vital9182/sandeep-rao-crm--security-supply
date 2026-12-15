import { useEffect, useMemo, useState } from "react";
import { Check, Clock, Loader2, Mail, MessageCircle, Pencil, Phone, Trash2, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth";
import { useDeskLead, useLogActivity, useCalendarStatus, useUpdateDeskLead, useDeleteDeskLead, type DeskLead, type DeskActivity } from "@/lib/deskQueries";
import { fmtWhen, fmtDay, fmtTime, relative, toInput, fromInput, followUpPresets, suggestFollowUp, followUpState, TONE, STATUS_TONE, TEMP_TONE, waLink, telLink } from "@/lib/deskFormat";
import { DESK_STATUSES, DESK_TEMPS, DESK_OUTCOMES, DESK_KINDS, DESK_SOURCES, KIND_LABELS, STAGE_HELP, countsAsTouch, isClosed, isDemoHost, defaultNextStep, nextStepsFor, type DeskStatus } from "@shared/leadDesk";
import { perms } from "@shared/roles";
import { serverNow } from "@/lib/serverTime";

const useClock = (ms = 30_000) => { const [n, setN] = useState(serverNow()); useEffect(() => { const t = setInterval(() => setN(serverNow()), ms); return () => clearInterval(t); }, [ms]); return n; };

/** What happened, newest first. Every entry carries the time it was saved and who saved it. */
function Timeline({ items }: { items: DeskActivity[] }) {
  if (items.length === 0) return <p className="text-sm text-muted-foreground py-6 text-center" data-testid="timeline-empty">Nothing logged yet. The first call you log starts the history.</p>;
  return (
    <ol className="space-y-3" data-testid="timeline">
      {items.map((a) => (
        <li key={a.id} className="flex gap-3" data-testid="timeline-entry">
          <div className="flex flex-col items-center pt-1"><span className={cn("h-2.5 w-2.5 rounded-full", a.source === "import" ? "bg-muted-foreground/40" : "bg-primary")} /><span className="flex-1 w-px bg-border mt-1" /></div>
          <div className="min-w-0 flex-1 pb-3">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
              <span className="font-semibold text-foreground">{a.source === "import" ? fmtDay(a.at) : fmtWhen(a.at)}</span>{a.source === "import" && <span className="text-muted-foreground">(time not recorded)</span>}
              <span className="text-muted-foreground">{a.userName}</span>
              <Badge variant="outline" className="text-[10px] h-5">{a.source === "import" ? "Earlier note" : KIND_LABELS[a.kind] ?? a.kind}</Badge>
              {a.outcome && <Badge className="text-[10px] h-5 bg-primary/10 text-primary hover:bg-primary/10">{a.outcome}</Badge>}
              {a.statusAfter && a.source !== "import" && <span className="text-muted-foreground">→ {a.statusAfter}</span>}
            </div>
            {a.note && <p className="text-sm mt-1 whitespace-pre-wrap break-words">{a.note}</p>}
            {a.nextFollowUpAt && a.source !== "import" && <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1"><Clock className="h-3 w-3" />Next follow-up set for {fmtWhen(a.nextFollowUpAt)}</p>}
          </div>
        </li>
      ))}
    </ol>
  );
}

/** Where the lead is, in one slim line. */
function Journey({ status }: { status: string }) {
  const steps = [["New", "New"], ["Trying to Connect", "Trying"], ["Interested", "Interested"], ["Demo Booked", "Demo booked"], ["Demo Done", "Demo done"], ["Won", "Won"]] as const;
  if (status === "Not Interested") return <p className="text-xs font-medium text-muted-foreground" data-testid="journey">Closed: not interested</p>;
  const at = steps.findIndex(([s]) => s === status);
  return (
    <ol className="flex items-center gap-0.5 overflow-x-auto text-[11px] sm:text-xs" data-testid="journey" aria-label="Journey" title={STAGE_HELP[status as DeskStatus]}>
      {steps.map(([s, label], i) => (
        <li key={s} className="flex items-center gap-0.5 shrink-0" aria-current={i === at ? "step" : undefined}>
          {i > 0 && <span className="text-muted-foreground/40">›</span>}
          <span className={cn("rounded-full px-2 py-0.5", i === at ? "bg-primary text-primary-foreground font-semibold" : i < at ? "text-foreground/70" : "text-muted-foreground/60")}>{label}</span>
        </li>
      ))}
    </ol>
  );
}

const hostLabel = (u: any) => ((u.firstName || "").toLowerCase().startsWith("vital") ? "Vital" : `${u.firstName || ""} ${u.lastName || ""}`.trim());

/**
 * Log what happened, in the order the team thinks: what happened, what they said, where the lead is now,
 * (a demo: when and who gives it), what the next contact is for, and when. The time is stamped by the server when it is saved.
 */
function LogPanel({ lead, users, onSaved, hasNext }: { lead: DeskLead; users: any[]; onSaved: (saved: DeskLead, goNext: boolean) => void; hasNext: boolean }) {
  const { toast } = useToast();
  const log = useLogActivity(lead.id);
  const now = useClock();
  const hosts = useMemo(() => users.filter(isDemoHost), [users]);
  const { data: cal } = useCalendarStatus(true);
  const demoPassed = lead.status === "Demo Booked" && !!lead.demoAt && new Date(lead.demoAt).getTime() <= serverNow();
  const initialStatus = () => (demoPassed ? "Demo Done" : lead.status === "New" ? "Trying to Connect" : lead.status);
  const [kind, setKind] = useState<string>("call");
  const [outcome, setOutcome] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [status, setStatus] = useState<string>(initialStatus());
  const [touchedStatus, setTouchedStatus] = useState(false);
  const [temp, setTemp] = useState<string | null>(lead.temperature);
  const [nextStep, setNextStep] = useState<string>(defaultNextStep(initialStatus(), null));
  const [demoAt, setDemoAt] = useState<string>(lead.demoAt && new Date(lead.demoAt).getTime() > serverNow() ? toInput(lead.demoAt) : "");
  const [demoBy, setDemoBy] = useState<string>(lead.demoById ?? "");
  const [follow, setFollow] = useState<string>(toInput(suggestFollowUp(null)));
  const [touchedFollow, setTouchedFollow] = useState(false);
  const [error, setError] = useState("");

  // A new lead (or the same one after saving) starts with a clean form
  useEffect(() => {
    const s = initialStatus();
    setKind("call"); setOutcome(null); setNote(""); setStatus(s); setTouchedStatus(false); setTemp(lead.temperature); setNextStep(defaultNextStep(s, null));
    setDemoAt(lead.demoAt && new Date(lead.demoAt).getTime() > serverNow() ? toInput(lead.demoAt) : ""); setDemoBy(lead.demoById ?? "");
    setFollow(toInput(suggestFollowUp(null))); setTouchedFollow(false); setError("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lead.id, lead.frequency]);

  const closed = isClosed(status);
  const booking = status === "Demo Booked";
  // Before a demo the call that matters is the confirmation, an hour before it
  const confirmCallFor = (demoInput: string) => { const d = fromInput(demoInput); if (!d) return null; const t = Math.max(d.getTime() - 3_600_000, serverNow() + 5 * 60_000); return new Date(Math.min(t, d.getTime())); };

  const chooseStatus = (s: string, byUser = true) => {
    setStatus(s); if (byUser) setTouchedStatus(true);
    setNextStep(defaultNextStep(s, outcome));
    if (s === "Demo Booked" && !touchedFollow) { const c = confirmCallFor(demoAt); if (c) setFollow(toInput(c)); }
  };
  const pickOutcome = (o: string) => {
    const next = o === outcome ? null : o;
    setOutcome(next);
    if (!touchedFollow && !(booking && demoAt)) setFollow(toInput(suggestFollowUp(next)));
    // spoke to them while still "Trying to connect": they are now Interested, unless they choose otherwise
    if (!touchedStatus && next === "Connected" && lead.status === "Trying to Connect") { setStatus("Interested"); setNextStep(defaultNextStep("Interested", next)); }
    if (!touchedStatus || status === "Interested") setNextStep((cur) => (nextStepsFor(status).includes(cur) && cur !== defaultNextStep(status, outcome) ? cur : defaultNextStep(!touchedStatus && next === "Connected" && lead.status === "Trying to Connect" ? "Interested" : status, next)));
  };
  const changeDemo = (v: string) => { setDemoAt(v); if (!touchedFollow) { const c = confirmCallFor(v); if (c) setFollow(toInput(c)); } };

  const submit = (goNext: boolean) => {
    setError("");
    log.mutate({
      kind, outcome, note, status, temperature: temp, nextStep: closed ? null : nextStep,
      nextFollowUpAt: closed ? null : fromInput(follow)?.toISOString() ?? null,
      ...(booking ? { demoAt: fromInput(demoAt)?.toISOString() ?? null, demoById: demoBy || null } : {}),
    }, {
      onSuccess: ({ lead: saved, calendar }) => {
        const cal = calendar?.status === "added" ? " · added to the Google Calendar" : calendar?.status === "updated" ? " · calendar updated" : calendar?.status === "removed" ? " · taken off the calendar" : "";
        toast({ title: `Saved · touch #${saved.frequency}`, description: `${saved.name} · ${fmtWhen(serverNow())}${cal}` });
        if (calendar?.status === "failed") toast({ title: "Saved, but the demo is not on the calendar", description: calendar.message || "Add it by hand for now.", variant: "destructive" });
        onSaved(saved, goNext);
      },
      onError: (e: Error) => setError(e.message),
    });
  };
  const chip = (on: boolean) => cn("min-h-[32px] rounded-lg border px-2.5 text-xs font-medium transition-colors", on ? "bg-primary text-primary-foreground border-primary" : "bg-background hover:bg-muted border-border");

  return (
    <div className="rounded-2xl border bg-white/70 dark:bg-white/[0.06] p-3 sm:p-4 space-y-3" data-testid="log-panel">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold">Log what happened</h3>
        <span className="text-[11px] text-muted-foreground flex items-center gap-1 shrink-0" data-testid="punch-time"><Clock className="h-3 w-3" />Recorded at {fmtWhen(now)} (automatic)</span>
      </div>

      <div className="space-y-1">
        <Label className="text-xs font-semibold">What happened <span className="font-normal text-muted-foreground">(tap one)</span></Label>
        <div className="flex flex-wrap gap-1.5" data-testid="outcomes">
          {DESK_OUTCOMES.map((o) => <button key={o} type="button" aria-pressed={outcome === o} onClick={() => pickOutcome(o)} className={chip(outcome === o)} data-testid={`outcome-${o}`}>{o}</button>)}
        </div>
      </div>

      <div className="space-y-1">
        <Label htmlFor="desk-note" className="text-xs font-semibold">Note <span className="font-normal text-muted-foreground">(needed if you tapped nothing above)</span></Label>
        <Textarea id="desk-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What did they say?" data-testid="desk-note" className="min-h-[56px]" />
      </div>

      <div className="space-y-1.5">
        <Label className="text-xs font-semibold">Stage</Label>
        {demoPassed && <p className="text-xs rounded-lg bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-200 px-2 py-1.5" data-testid="demo-passed">The demo was set for {fmtWhen(lead.demoAt)}. Did it happen? Keep <b>Demo Done</b>, or choose <b>Demo Booked</b> with a new time.</p>}
        <div className="flex flex-wrap gap-1.5" data-testid="statuses">
          {DESK_STATUSES.filter((s) => s !== "New").map((s) => <button key={s} type="button" aria-pressed={status === s} onClick={() => chooseStatus(s)} className={chip(status === s)} title={STAGE_HELP[s]} data-testid={`status-${s}`}>{s}</button>)}
        </div>
        <div className="flex flex-wrap items-center gap-1.5" data-testid="temps">
          <span className="text-xs text-muted-foreground mr-0.5">Chance to buy</span>
          {DESK_TEMPS.map((t) => <button key={t} type="button" aria-pressed={temp === t} onClick={() => setTemp(temp === t ? null : t)} className={chip(temp === t)} data-testid={`temp-${t}`}><span className={cn("inline-block h-2 w-2 rounded-full mr-1.5", TEMP_TONE[t])} />{t}</button>)}
        </div>
      </div>

      {booking && (
        <div className="rounded-xl border-2 border-orange-300 dark:border-orange-500/50 bg-orange-50/60 dark:bg-orange-500/10 p-3 space-y-2" data-testid="demo-box">
          <p className="text-sm font-semibold">Demo <span className="font-normal text-xs text-muted-foreground">· date, time and who gives it are required. Reminders go out 1 hour, 15 minutes and 0 minutes before.{cal?.connected ? " It is added to the Agentix Google Calendar, and the demo giver and the salesperson get an invite." : ""}</span></p>
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="space-y-1"><Label htmlFor="demo-at" className="text-xs">Date and time</Label>
              <Input id="demo-at" type="datetime-local" value={demoAt} onChange={(e) => changeDemo(e.target.value)} className="h-9" data-testid="demo-at" />
              {demoAt && <p className="text-xs text-muted-foreground" data-testid="demo-picked">{fmtWhen(fromInput(demoAt))} · {relative(fromInput(demoAt), now)}</p>}</div>
            <div className="space-y-1"><Label className="text-xs">Given by</Label>
              <div className="flex flex-wrap gap-1.5" data-testid="demo-hosts">{hosts.map((h) => <button key={h.id} type="button" aria-pressed={demoBy === h.id} onClick={() => setDemoBy(h.id)} className={chip(demoBy === h.id)} data-testid={`host-${hostLabel(h)}`}>{hostLabel(h)}</button>)}</div></div>
          </div>
        </div>
      )}

      {!closed && (
        <div className="grid gap-3 md:grid-cols-2" data-testid="nextstep">
          <div className="space-y-1">
            <Label className="text-xs font-semibold">Next step</Label>
            <div className="flex flex-wrap gap-1.5">
              {nextStepsFor(status).map((s) => <button key={s} type="button" aria-pressed={nextStep === s} onClick={() => setNextStep(s)} className={chip(nextStep === s)} data-testid={`step-${s}`}>{s}</button>)}
            </div>
          </div>
          <div className="space-y-1" data-testid="followup">
            <Label htmlFor="desk-follow" className="text-xs font-semibold">Contact them on <span className="font-normal text-muted-foreground">(required)</span></Label>
            <div className="flex flex-wrap gap-1.5">
              {followUpPresets().map((p) => <button key={p.id} type="button" onClick={() => { setFollow(toInput(p.at)); setTouchedFollow(true); }} className={chip(follow === toInput(p.at))} data-testid={`preset-${p.id}`}>{p.label}</button>)}
            </div>
            <Input id="desk-follow" type="datetime-local" value={follow} onChange={(e) => { setFollow(e.target.value); setTouchedFollow(true); }} className="h-9 w-full sm:w-[220px]" data-testid="desk-follow" />
            {follow && <p className="text-xs text-muted-foreground" data-testid="followup-picked">Next contact: <b className="text-foreground">{fmtWhen(fromInput(follow))}</b> · {relative(fromInput(follow), now)}</p>}
            <p className="text-[11px] text-muted-foreground" data-testid="followup-now">Now: {fmtWhen(now)} (India time). The time above is only a suggestion.</p>
          </div>
        </div>
      )}
      {closed && <p className="text-xs text-muted-foreground">{status === "Won" ? "Won: no more follow-ups are needed." : "Not interested: no more follow-ups are needed."}</p>}

      <div className="flex flex-wrap items-center gap-1.5" data-testid="kind-row" role="tablist" aria-label="Type">
        <span className="text-xs text-muted-foreground mr-0.5">Via</span>
        {DESK_KINDS.map((k) => (
          <button key={k} type="button" role="tab" aria-selected={kind === k} onClick={() => setKind(k)} data-testid={`kind-${k}`}
            className={cn("px-2.5 min-h-[30px] rounded-lg border text-xs font-medium", kind === k ? "bg-foreground text-background border-foreground" : "bg-background hover:bg-muted border-border")}>{({ call: "Phone call", whatsapp: "WhatsApp", demo: "Demo meeting", note: "Just a note" } as Record<string, string>)[k]}</button>
        ))}
      </div>

      {error && <p role="alert" className="text-sm font-medium text-red-600 dark:text-red-300" data-testid="log-error">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => submit(true)} disabled={log.isPending} className="flex-1 sm:flex-none min-h-[44px] gap-2" data-testid="save-next">
          {log.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}{hasNext ? "Save & next lead" : "Save"}
        </Button>
        {hasNext && <Button variant="outline" onClick={() => submit(false)} disabled={log.isPending} className="min-h-[44px]" data-testid="save-stay">Save, stay here</Button>}
      </div>
    </div>
  );
}

function EditDialog({ lead, users, open, onOpenChange, onDeleted }: { lead: DeskLead; users: any[]; open: boolean; onOpenChange: (o: boolean) => void; onDeleted: () => void }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const update = useUpdateDeskLead(lead.id);
  const del = useDeleteDeskLead();
  const [f, setF] = useState({ name: lead.name, phone: lead.phone, altPhone: lead.altPhone || "", email: lead.email || "", company: lead.company || "", source: lead.source, campaign: lead.campaign || "", formAnswers: lead.formAnswers || "", ownerId: lead.ownerId || "" });
  const [error, setError] = useState("");
  useEffect(() => { if (open) { setF({ name: lead.name, phone: lead.phone, altPhone: lead.altPhone || "", email: lead.email || "", company: lead.company || "", source: lead.source, campaign: lead.campaign || "", formAnswers: lead.formAnswers || "", ownerId: lead.ownerId || "" }); setError(""); } }, [open, lead.id]);
  const owners = users.filter((u) => perms.leadDeskAccess(u) || u.team === "Sales" || u.team === "MIS");
  const set = (k: string) => (e: any) => setF((p) => ({ ...p, [k]: e.target.value }));
  const sources = Array.from(new Set([...DESK_SOURCES, f.source].filter(Boolean)));
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="macos-panel sm:max-w-lg">
        <DialogHeader><DialogTitle>Edit lead details</DialogTitle><DialogDescription>Fix a name or number, or hand the lead to someone else.</DialogDescription></DialogHeader>
        <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-1">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5"><Label htmlFor="e-name">Name</Label><Input id="e-name" value={f.name} onChange={set("name")} /></div>
            <div className="space-y-1.5"><Label htmlFor="e-phone">Phone</Label><Input id="e-phone" value={f.phone} onChange={set("phone")} inputMode="tel" /></div>
            <div className="space-y-1.5"><Label htmlFor="e-alt">Alt phone</Label><Input id="e-alt" value={f.altPhone} onChange={set("altPhone")} inputMode="tel" /></div>
            <div className="space-y-1.5"><Label htmlFor="e-email">Email</Label><Input id="e-email" value={f.email} onChange={set("email")} type="email" /></div>
          </div>
          <div className="space-y-1.5"><Label htmlFor="e-company">Business / company</Label><Input id="e-company" value={f.company} onChange={set("company")} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5"><Label htmlFor="e-source">Source</Label>
              <select id="e-source" value={f.source} onChange={set("source")} className="w-full h-10 rounded-md border border-input bg-transparent px-3 text-sm">{sources.map((s) => <option key={s}>{s}</option>)}</select></div>
            <div className="space-y-1.5"><Label htmlFor="e-campaign">Ad / campaign</Label><Input id="e-campaign" value={f.campaign} onChange={set("campaign")} /></div>
          </div>
          <div className="space-y-1.5"><Label htmlFor="e-owner">Owner</Label>
            <select id="e-owner" value={f.ownerId} onChange={set("ownerId")} className="w-full h-10 rounded-md border border-input bg-transparent px-3 text-sm" data-testid="edit-owner">
              <option value="">Nobody yet</option>{owners.map((u) => <option key={u.id} value={u.id}>{`${u.firstName || ""} ${u.lastName || ""}`.trim()}</option>)}</select></div>
          <div className="space-y-1.5"><Label htmlFor="e-form">What they filled in the form</Label><Textarea id="e-form" rows={2} value={f.formAnswers} onChange={set("formAnswers")} /></div>
        </div>
        {error && <p role="alert" className="text-sm font-medium text-red-600 dark:text-red-300">{error}</p>}
        <DialogFooter className="gap-2 sm:justify-between">
          {perms.manageTeam(user) ? (
            <Button variant="ghost" className="text-red-600 gap-1" onClick={() => { if (window.confirm(`Delete ${lead.name} and all their history? This cannot be undone.`)) del.mutate(lead.id, { onSuccess: () => { onOpenChange(false); onDeleted(); }, onError: (e: Error) => setError(e.message) }); }} data-testid="delete-lead"><Trash2 className="h-4 w-4" />Delete</Button>
          ) : <span />}
          <Button disabled={update.isPending} onClick={() => update.mutate({ name: f.name, phone: f.phone, altPhone: f.altPhone, email: f.email, company: f.company, source: f.source, campaign: f.campaign, formAnswers: f.formAnswers, ownerId: f.ownerId || null }, { onSuccess: () => { toast({ title: "Lead updated" }); onOpenChange(false); }, onError: (e: Error) => setError(e.message) })} data-testid="save-details">
            {update.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Save details
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** One lead, everything about it in one place: where it is in the journey, what happens next and why, how to reach them, how often it has been worked, the log form and the history. */
export function DeskLeadPanel({ lead, users, onSaved, onDeleted, hasNext }: { lead: DeskLead; users: any[]; onSaved: (saved: DeskLead, goNext: boolean) => void; onDeleted: () => void; hasNext: boolean }) {
  const { data } = useDeskLead(lead.id);
  const [editing, setEditing] = useState(false);
  const now = useClock(60_000);
  const fu = followUpState(lead, now);
  const activities = data?.activities ?? [];
  const mine = useMemo(() => activities.filter((a) => countsAsTouch(a.kind) && a.source !== "import"), [activities]);
  const lastTouch = mine[0];
  const open = !isClosed(lead.status);
  const notLifting = (lead.attemptsSinceConnect ?? 0) >= 2;
  const [showAll, setShowAll] = useState(false);
  const demoText = lead.demoAt ? `${fmtDay(lead.demoAt)}, ${fmtTime(lead.demoAt)}` : "";

  return (
    <div className="space-y-3" data-testid="lead-panel">
      <div className="rounded-2xl border bg-white/70 dark:bg-white/[0.06] p-3 sm:p-4 space-y-2.5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg sm:text-xl font-bold leading-tight break-words" data-testid="lead-name">{lead.name}</h2>
            {lead.company && <p className="text-xs text-muted-foreground break-words">{lead.company}</p>}
            <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
              <Badge className={cn("text-xs hover:opacity-100", STATUS_TONE[lead.status])} data-testid="lead-status">{lead.status}</Badge>
              {lead.temperature && <span className="inline-flex items-center gap-1 text-xs font-medium"><span className={cn("h-2.5 w-2.5 rounded-full", TEMP_TONE[lead.temperature])} />{lead.temperature}</span>}
              <span className="text-xs text-muted-foreground">{lead.source}{lead.campaign ? ` · ${lead.campaign}` : ""}</span>
            </div>
          </div>
          <Button variant="outline" size="icon" className="h-9 w-9 shrink-0" onClick={() => setEditing(true)} aria-label="Edit lead details" data-testid="edit-lead"><Pencil className="h-4 w-4" /></Button>
        </div>

        <div className="flex flex-wrap gap-2">
          <a href={telLink(lead.phone)} className="inline-flex items-center gap-2 rounded-lg bg-primary text-primary-foreground px-3.5 min-h-[40px] font-semibold text-sm" data-testid="call-link"><Phone className="h-4 w-4" />{lead.phone}</a>
          <a href={waLink(lead.phone)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-lg border px-3 min-h-[40px] text-sm font-medium" data-testid="wa-link"><MessageCircle className="h-4 w-4 text-green-600" />WhatsApp</a>
          {lead.altPhone && <a href={telLink(lead.altPhone)} className="inline-flex items-center gap-1.5 rounded-lg border px-3 min-h-[40px] text-sm"><Phone className="h-3.5 w-3.5" />{lead.altPhone}</a>}
          {lead.email && <a href={`mailto:${lead.email}`} className="inline-flex items-center gap-1.5 rounded-lg border px-3 min-h-[40px] text-sm break-all"><Mail className="h-3.5 w-3.5" />{lead.email}</a>}
        </div>

        <Journey status={lead.status} />

        {open && (
          <div className={cn("rounded-lg border px-3 py-2 flex flex-wrap items-center gap-x-3 gap-y-1", fu.tone === "red" ? "border-red-300 dark:border-red-500/50 bg-red-50/60 dark:bg-red-500/10" : fu.tone === "amber" ? "border-amber-300 dark:border-amber-500/50 bg-amber-50/60 dark:bg-amber-500/10" : "border-border bg-muted/30")} data-testid="next-box">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Next</span>
            <span className="text-sm font-semibold" data-testid="next-step">{lead.nextStep || "Not set yet"}</span>
            <span className={cn("inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold", TONE[fu.tone])} data-testid="lead-followup"><Clock className="h-3 w-3" />{fu.label}</span>
            {lead.nextFollowUpAt && <span className="text-xs text-muted-foreground" data-testid="next-when">{fmtWhen(lead.nextFollowUpAt)}</span>}
          </div>
        )}

        {(lead.status === "Demo Booked" || lead.status === "Demo Done") && (
          <p className="text-sm rounded-lg bg-orange-50/70 dark:bg-orange-500/10 border border-orange-200 dark:border-orange-500/40 px-3 py-1.5" data-testid="demo-info">
            <span className="font-semibold">{lead.status === "Demo Done" ? "Demo was" : "Demo"}: {demoText || <span className="text-red-600 dark:text-red-300">time not set</span>}</span>
            {lead.demoByName && <span className="text-muted-foreground"> given by <b className="text-foreground">{lead.demoByName}</b></span>}
            {lead.demoEventLink && <a href={lead.demoEventLink} target="_blank" rel="noreferrer" className="ml-2 text-xs text-primary underline whitespace-nowrap" data-testid="demo-calendar">On Google Calendar ↗</a>}
          </p>
        )}
        {notLifting && open && <p className={cn("text-xs rounded-lg px-3 py-1.5 font-medium", (lead.attemptsSinceConnect ?? 0) >= 3 ? "bg-red-100 dark:bg-red-500/20 text-red-700 dark:text-red-300" : "bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300")} data-testid="not-lifting">Not lifting: called {lead.attemptsSinceConnect} times in a row without getting through.</p>}

        <p className="text-xs text-muted-foreground flex flex-wrap gap-x-3 gap-y-0.5" data-testid="lead-stats">
          <span><b className="text-foreground tabular-nums" data-testid="lead-frequency">{lead.frequency}</b> touches</span>
          <span><b className="text-foreground tabular-nums" data-testid="lead-connected">{lead.connectedCount ?? 0}</b> connected</span>
          <span>last touch <b className="text-foreground" data-testid="lead-last">{lead.lastTouchAt ? relative(lead.lastTouchAt, now) : "never"}</b></span>
          <span>Owner <b className="text-foreground">{lead.ownerName || "nobody"}</b></span>
          {lead.receivedOn && <span>came {fmtDay(`${lead.receivedOn}T12:00:00+05:30`)}</span>}
        </p>
        {lastTouch && <p className="text-xs text-muted-foreground flex items-center gap-1" data-testid="lead-last-by"><User className="h-3 w-3" />last by {lastTouch.userName} · {fmtWhen(lastTouch.at)}{lastTouch.outcome ? ` · ${lastTouch.outcome}` : ""}</p>}
        {lead.formAnswers && <p className="text-xs rounded-lg bg-muted/40 p-2 break-words" data-testid="lead-form"><b>Form:</b> {lead.formAnswers}</p>}
      </div>

      <LogPanel lead={lead} users={users} onSaved={onSaved} hasNext={hasNext} />

      <div className="rounded-2xl border bg-white/70 dark:bg-white/[0.06] p-3 sm:p-4">
        <h3 className="font-semibold mb-2 text-sm">History <span className="font-normal text-muted-foreground">· {activities.length} {activities.length === 1 ? "entry" : "entries"}</span></h3>
        <Timeline items={showAll ? activities : activities.slice(0, 3)} />
        {activities.length > 3 && <button type="button" className="mt-1 text-sm text-primary underline min-h-[36px]" onClick={() => setShowAll((v) => !v)} data-testid="history-toggle">{showAll ? "Show fewer" : `Show all ${activities.length}`}</button>}
      </div>

      <EditDialog lead={lead} users={users} open={editing} onOpenChange={setEditing} onDeleted={onDeleted} />
    </div>
  );
}
