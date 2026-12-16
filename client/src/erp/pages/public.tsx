import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CANDIDATE_FIELDS } from "@shared/erp/modules";
import { api, done, Me, showError, useData, useSave } from "../lib";
import { Badge, Card, inputClass, RecordForm } from "../ui";

// For showing the demo: pick a role and its sign-in details are filled in. Every demo login has the same password.
const DEMO_ROLES: [string, string][] = [
  ["ceo", "Chief Executive Officer (Devendra Rathore)"], ["admin", "Managing Director (Vikram Malhotra)"], ["ad", "Associate Director (Neha Sethi)"],
  ["bm", "Branch Manager, Gurugram and Noida (Sanjay Yadav)"], ["bmbhiwadi", "Branch Manager, Bhiwadi (Mahender Chauhan)"], ["field", "Field Officer (Rajesh Kumar)"],
  ["supervisor", "Site Supervisor"], ["guard", "Security Guard"], ["hr", "HR Manager (Swathi Nair)"], ["accounts", "Accounts Manager (Ritesh Agarwal)"],
  ["crm", "CRM and Support (Pooja Arora)"], ["bd", "Business Development (Amit Bansal)"], ["marketing", "Digital Marketing (Isha Verma)"], ["gem", "GeM and Tenders (Manoj Gupta)"],
];

export function Login() {
  const qc = useQueryClient();
  const [userId, setUserId] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex min-h-dvh items-center justify-center bg-muted/40 p-4">
      <Card className="w-full max-w-sm p-6">
        <div className="mb-5 text-center">
          <ShieldCheck className="mx-auto h-10 w-10 text-primary" />
          <h1 className="mt-2 text-xl font-bold">Workforce Suite</h1>
          <p className="text-sm text-muted-foreground">Sign in with your user ID and password</p>
          <a href="/about" className="text-sm font-medium text-primary hover:underline">What does this app do?</a>
        </div>
        <form className="space-y-3" onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true); setError("");
          try {
            await api("POST", "/api/login", { userId, password });
            await qc.resetQueries();
          } catch (err) { setError((err as Error).message); }
          setBusy(false);
        }}>
          <label className="block text-sm font-medium">Demo role
            <select aria-label="Demo role" className={inputClass} value={DEMO_ROLES.some(([id]) => id === userId) ? userId : ""} onChange={(e) => { setUserId(e.target.value); setPassword(e.target.value ? "Demo@2026" : ""); }}>
              <option value="">Choose a role to fill in the sign-in…</option>
              {DEMO_ROLES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
          <label className="block text-sm font-medium">User ID<input className={inputClass} autoComplete="username" autoCapitalize="none" value={userId} onChange={(e) => setUserId(e.target.value)} required /></label>
          <label className="block text-sm font-medium">Password<input className={inputClass} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button className="h-11 w-full" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</Button>
        </form>
      </Card>
    </div>
  );
}

/** The "mobile app": a phone-sized page to enrol a candidate from anywhere. */
export function MobileEnrol({ me }: { me: Me }) {
  const { data } = useData(["candidates", "sites"]);
  const save = useSave();
  const [round, setRound] = useState(0);
  const allowed = me.access.includes("recruitment.mobile") || me.access.includes("recruitment.candidates");
  return (
    <div className="mx-auto min-h-dvh max-w-md space-y-4 bg-background p-3">
      <header className="flex items-center justify-between rounded-xl bg-primary p-3 text-primary-foreground">
        <div><div className="font-semibold">Enrol employee</div><div className="text-xs opacity-90">{me.name}</div></div>
        <Button variant="secondary" size="sm" onClick={async () => { await api("POST", "/api/logout"); window.location.reload(); }}>Sign out</Button>
      </header>
      {!allowed ? <Card className="p-4">Your login cannot enrol employees.</Card> : <>
        <Card className="p-4">
          <RecordForm key={round} fields={CANDIDATE_FIELDS} data={data} submitLabel="Submit for approval" busy={save.isPending}
            onSubmit={(v) => save.mutate({ collection: "candidates", record: { ...v, status: "Pending", enrolledBy: me.name, channel: "Mobile" } }, { onSuccess: () => { done("Sent to admin for approval"); setRound((n) => n + 1); } })} />
          <p className="mt-2 text-xs text-muted-foreground">Fill each tab, then submit. Fields marked * are needed.</p>
        </Card>
        <Card className="p-4">
          <h2 className="mb-2 text-sm font-semibold">Recent enrolments</h2>
          {[...data.candidates].reverse().slice(0, 5).map((c) => (
            <div key={c.id} className="flex items-center justify-between border-b py-2 text-sm last:border-0"><span>{c.name}</span><Badge text={c.status ?? "Pending"} /></div>
          ))}
        </Card>
      </>}
    </div>
  );
}

export function EnquiryForm() {
  const [v, setV] = useState<Record<string, string>>({});
  const [sent, setSent] = useState(false);
  const field = (key: string, label: string, required = false, type = "text") => (
    <label className="block text-sm font-medium">{label}{required && " *"}<input className={inputClass} type={type} required={required} value={v[key] ?? ""} onChange={(e) => setV({ ...v, [key]: e.target.value })} /></label>
  );
  return (
    <div className="flex min-h-dvh items-center justify-center bg-muted/40 p-4">
      <Card className="w-full max-w-md p-6">
        {sent ? (
          <div className="space-y-3 text-center"><CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" /><h1 className="text-lg font-semibold">Thank you</h1><p className="text-muted-foreground">Our team will call you shortly.</p><Button variant="outline" onClick={() => { setV({}); setSent(false); }}>Send another</Button></div>
        ) : (
          <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); try { await api("POST", "/api/public/enquiry", v); setSent(true); } catch (err) { showError(err); } }}>
            <h1 className="text-xl font-bold">Request security or housekeeping staff</h1>
            {field("name", "Your name", true)}
            {field("organisation", "Organisation")}
            {field("phone", "Phone", true, "tel")}
            {field("email", "Email", false, "email")}
            {field("city", "City")}
            <label className="block text-sm font-medium">What do you need?<textarea className={`${inputClass} h-24 py-2`} value={v.requirement ?? ""} onChange={(e) => setV({ ...v, requirement: e.target.value })} /></label>
            <Button className="h-11 w-full">Send enquiry</Button>
          </form>
        )}
      </Card>
    </div>
  );
}
