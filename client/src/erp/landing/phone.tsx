// The phone side of the product: a picture of how check-in works, and the real app running inside a phone frame.
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, Redirect, useLocation } from "wouter";
import { ArrowLeft, CheckCircle2, MapPin, Smartphone, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { api, Me, showError } from "../lib";
import { Card, inputClass } from "../ui";
import { DEMO_PASSWORD, roleById, ROLES } from "./roles";

export const Android = ({ children }: { children: React.ReactNode }) => (
  <div className="mx-auto w-[340px] max-w-full rounded-[2.6rem] border-[10px] border-neutral-900 bg-neutral-900 shadow-2xl">
    <div className="relative flex h-7 items-center justify-between rounded-t-[1.9rem] bg-card px-5 text-[11px] font-semibold">
      <span>9:00</span><span className="absolute left-1/2 top-1.5 h-3.5 w-3.5 -translate-x-1/2 rounded-full bg-neutral-900" /><span>4G ▮</span>
    </div>
    <div className="h-[min(640px,calc(100dvh-7.5rem))] min-h-[460px] overflow-hidden bg-background">{children}</div>
    <div className="flex h-7 items-center justify-center rounded-b-[1.9rem] bg-card"><span className="h-1 w-24 rounded-full bg-neutral-500" /></div>
  </div>
);

/** A drawing of the rule the server applies: inside the circle around the site is "present", outside goes to the supervisor. */
export function CheckInDemo() {
  const [inside, setInside] = useState(true);
  const [pressed, setPressed] = useState(false);
  const pick = (v: boolean) => { setInside(v); setPressed(false); };
  return (
    <div className="grid items-start gap-6 md:grid-cols-[1fr_auto]">
      <div className="space-y-3">
        <h3 className="text-lg font-semibold">How can a phone prove the guard is at work?</h3>
        <ol className="space-y-2 text-sm">
          {["The office puts a pin on the map for each site and draws a circle around it (for example 200 metres).", "The guard opens the link on an Android phone and presses Check In. The phone asks permission to use location.", "The phone sends its GPS position. The server measures the distance to the pin.", "Inside the circle: marked present. Outside, or location unclear: saved, and the supervisor decides.", "No signal? The check-in is kept on the phone and sent later, with the time the button was pressed."].map((t, i) => (
            <li key={i} className="flex gap-2"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground">{i + 1}</span><span>{t}</span></li>
          ))}
        </ol>
        <div className="flex flex-wrap gap-2 text-sm">
          <span className="font-medium">Try it:</span>
          {[["Guard is at the gate", true], ["Guard is still at home", false]].map(([label, v]) => <button key={String(label)} onClick={() => pick(v as boolean)} aria-pressed={inside === v} className={cn("rounded-full border px-3 py-1", inside === v ? "border-primary bg-primary text-primary-foreground" : "hover:border-primary")}>{label}</button>)}
        </div>
        <p className="text-xs text-muted-foreground">It works in the phone's browser, so there is nothing to install from the Play Store. Location can be faked by special apps, so the optional selfie and supervisor review stay as checks.</p>
      </div>
      <Android>
        <div className="flex h-full flex-col items-center gap-4 p-4">
          <div className="text-center"><div className="text-sm text-muted-foreground">Good morning, Ramu</div><div className="font-semibold">Zenith Mall, Sector 29</div></div>
          <div className="relative h-56 w-full overflow-hidden rounded-xl border bg-emerald-50 dark:bg-emerald-950" aria-label={inside ? "The phone is inside the site circle" : "The phone is outside the site circle"} role="img">
            <div className="absolute inset-0 opacity-30 [background-image:linear-gradient(#94a3b8_1px,transparent_1px),linear-gradient(90deg,#94a3b8_1px,transparent_1px)] [background-size:28px_28px]" />
            <div className="absolute left-1/2 top-1/2 h-32 w-32 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-dashed border-emerald-600 bg-emerald-400/25" />
            <MapPin className="absolute left-1/2 top-1/2 h-7 w-7 -translate-x-1/2 -translate-y-full text-emerald-700" />
            <span className="absolute h-4 w-4 rounded-full border-2 border-white bg-blue-600 transition-all duration-700" style={inside ? { left: "57%", top: "58%" } : { left: "8%", top: "10%" }}><span className="absolute inset-0 animate-ping rounded-full bg-blue-500 opacity-60 motion-reduce:hidden" /></span>
          </div>
          <Button className="h-14 w-full text-lg" onClick={() => setPressed(true)}>Check In</Button>
          {pressed && (inside
            ? <p role="status" className="flex gap-2 rounded-lg bg-emerald-100 p-3 text-sm text-emerald-900"><CheckCircle2 className="h-5 w-5 shrink-0" /> 40 m from the site. Marked present for today.</p>
            : <p role="status" className="flex gap-2 rounded-lg bg-amber-100 p-3 text-sm text-amber-900"><TriangleAlert className="h-5 w-5 shrink-0" /> 6.2 km from the site. Saved, waiting for the supervisor to decide.</p>)}
        </div>
      </Android>
    </div>
  );
}

/** The real app, signed in as the chosen person, inside a phone frame. */
export function PhoneView({ me }: { me: Me | null | undefined }) {
  const qc = useQueryClient();
  const [, go] = useLocation();
  const role = roleById(me?.userId);
  const [path, setPath] = useState("");
  const [busy, setBusy] = useState(false);
  const signIn = async (id: string) => {
    setBusy(true);
    try { await api("POST", "/api/login", { userId: id, password: DEMO_PASSWORD }); setPath(""); await qc.resetQueries(); go("/phone"); } catch (e) { showError(e); }
    setBusy(false);
  };
  const current = path || role?.phone[0]?.path || "/";
  // On a real phone there is no need for a drawing of a phone: go straight to the app, the same place as on a laptop
  if (window.matchMedia("(max-width: 639px)").matches) return me === undefined ? null : <Redirect to={me ? "/" : "/login"} />;
  return (
    <div className="min-h-dvh bg-muted/40 px-4 py-3">
      <div className="mx-auto max-w-4xl space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link href="/about" className="flex items-center gap-1 text-sm font-medium text-primary hover:underline"><ArrowLeft className="h-4 w-4" /> Back to the overview</Link>
          {me && <Link href="/" className="text-sm font-medium text-primary hover:underline">Open the full desktop view</Link>}
        </div>
        <div className="grid items-start gap-8 lg:grid-cols-[1fr_340px]">
          <div className="space-y-3">
            <h1 className="flex items-center gap-2 text-2xl font-bold"><Smartphone className="h-6 w-6 text-primary" /> Mobile view</h1>
            <p className="text-sm text-muted-foreground">This is the live app, not a picture. What you press here is saved for real, in sample data.</p>
            <label className="block max-w-sm text-sm font-medium">Show the phone of
              <select className={inputClass} value={role?.id ?? ""} disabled={busy} onChange={(e) => e.target.value && signIn(e.target.value)}>
                <option value="">Choose a role…</option>
                {ROLES.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}
              </select>
            </label>
            {role && <div className="grid gap-2">{role.phone.map((p) => (
              <button key={p.path} onClick={() => setPath(p.path)} aria-pressed={current === p.path} className={cn("rounded-xl border bg-card px-3 py-2 text-left transition-colors", current === p.path ? "border-primary ring-2 ring-primary/30" : "hover:border-primary")}>
                <div className="font-semibold">{p.label}</div><div className="text-xs text-muted-foreground">{p.what}</div>
              </button>
            ))}</div>}
            <Card className="p-3 text-sm text-muted-foreground">To try it on a real Android phone: open this website's address in Chrome on the phone and sign in. Chrome's menu has "Add to Home screen", which puts an icon like an app.</Card>
          </div>
          <Android>
            {me ? <iframe key={`${me.userId}${current}`} title="The app on a phone" src={current} allow="geolocation; camera; microphone" className="h-full w-full border-0" />
              : <div className="flex h-full items-center justify-center p-6 text-center text-sm text-muted-foreground">Choose a role to switch the phone on.</div>}
          </Android>
        </div>
      </div>
    </div>
  );
}
