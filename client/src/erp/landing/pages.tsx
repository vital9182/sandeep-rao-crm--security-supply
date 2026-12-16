// What a visitor sees before signing in: what the product does, then one page for each role with a moving flow chart.
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import { ArrowDown, ArrowLeft, ArrowRight, Pause, Play, ShieldCheck, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { api, showError } from "../lib";
import { Card, inputClass } from "../ui";
import { DEMO_PASSWORD, roleById, ROLES, Role, Step } from "./roles";
import { CheckInDemo } from "./phone";

/** Boxes and arrows that light up one after another. Click a box to stop there. */
function Flow({ steps }: { steps: Step[] }) {
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(() => !window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => { setAt(0); }, [steps]);
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => setAt((i) => (i + 1) % steps.length), 2600);
    return () => clearInterval(id);
  }, [playing, steps]);
  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="text-sm text-muted-foreground">{`Step ${at + 1} of ${steps.length}`}</span>
        <Button variant="outline" size="sm" onClick={() => setPlaying(!playing)}>{playing ? <><Pause /> Pause</> : <><Play /> Play</>}</Button>
      </div>
      <ol className="flex flex-col items-stretch gap-1 lg:flex-row">
        {steps.map((s, i) => (
          <li key={i} className="flex flex-1 flex-col items-center gap-1 lg:flex-row">
            <button onClick={() => { setAt(i); setPlaying(false); }} aria-current={i === at ? "step" : undefined}
              className={cn("h-full w-full rounded-xl border-2 bg-card p-3 text-left transition-all duration-500", i === at ? "border-primary shadow-lg lg:-translate-y-1" : i < at ? "border-primary/40" : "border-border opacity-60")}>
              <div className={cn("mb-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold", i <= at ? "bg-primary text-primary-foreground" : "bg-muted")}>{s.who}</div>
              <div className="text-sm font-semibold">{s.does}</div>
              {s.note && <div className="mt-1 text-xs text-muted-foreground">{s.note}</div>}
            </button>
            {i < steps.length - 1 && <><ArrowDown className={cn("h-4 w-4 shrink-0 lg:hidden", i < at ? "text-primary" : "text-muted-foreground")} /><ArrowRight className={cn("hidden h-4 w-4 shrink-0 lg:block", i < at ? "animate-pulse text-primary" : "text-muted-foreground")} /></>}
          </li>
        ))}
      </ol>
    </div>
  );
}

const JOURNEY: Step[] = [
  { who: "Sales", does: "A company asks for guards", note: "Enquiry becomes a client and a contract" },
  { who: "HR", does: "Guards are hired", note: "Photo, ID, police verification" },
  { who: "Guard", does: "Checks in by phone", note: "Location proves attendance" },
  { who: "Payroll", does: "Salary is calculated", note: "From the same attendance" },
  { who: "Accounts", does: "Client is billed", note: "For the duty actually done" },
  { who: "Management", does: "Money is collected and reviewed", note: "Dashboards, forecast, performance" },
];

const PROBLEMS: [string, string][] = [
  ["Attendance on paper can be faked", "Check-in is matched with the site's location"],
  ["Salary takes days and has mistakes", "Calculated from attendance, with PF, ESIC and minimum wage checks"],
  ["Bills go late and money is forgotten", "Bills made from duty done; overdue money listed oldest first"],
  ["A guard's police verification expires unnoticed", "Warnings before anything expires"],
  ["Requests get lost in phone calls", "Each request has a route, a time limit and moves up if late"],
  ["Nobody knows who is really working well", "Performance score from checked work, with next actions"],
];

const Header = ({ back }: { back?: boolean }) => (
  <header className="sticky top-0 z-20 border-b bg-card/95 backdrop-blur">
    <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-4">
      <Link href="/about" className="flex items-center gap-2 font-bold text-primary">{back ? <ArrowLeft className="h-4 w-4" /> : <ShieldCheck className="h-5 w-5" />} Workforce Suite</Link>
      <nav className="flex items-center gap-2"><Link href="/phone" className="hidden sm:inline-block"><Button variant="ghost" size="sm"><Smartphone /> Mobile view</Button></Link><Link href="/login"><Button size="sm">Sign in</Button></Link></nav>
    </div>
  </header>
);

export function Landing() {
  return (
    <div className="min-h-dvh bg-muted/30">
      <Header />
      <main className="mx-auto max-w-6xl space-y-10 px-4 py-8">
        <section className="text-center">
          <p className="text-sm font-semibold uppercase tracking-wide text-primary">Working prototype with sample data</p>
          <h1 className="mx-auto mt-2 max-w-3xl text-3xl font-bold sm:text-4xl">Run a security and housekeeping company from one place</h1>
          <p className="mx-auto mt-3 max-w-2xl text-muted-foreground">From the day a client asks for guards to the day the money reaches your bank: hiring, attendance on the phone, salary, billing, compliance and staff performance.</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <a href="#roles"><Button size="lg">Choose a role to explore</Button></a>
            <Link href="/phone" className="hidden sm:inline-block"><Button size="lg" variant="outline"><Smartphone /> Preview the phone screen</Button></Link>
          </div>
        </section>

        <Card className="p-4 sm:p-6"><h2 className="mb-1 text-xl font-bold">The whole journey in six steps</h2><p className="mb-4 text-sm text-muted-foreground">Information is entered once and moves forward by itself.</p><Flow steps={JOURNEY} /></Card>

        <section>
          <h2 className="mb-3 text-xl font-bold">Problems it solves</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{PROBLEMS.map(([problem, fix]) => (
            <Card key={problem} className="p-4"><div className="text-sm text-muted-foreground">{problem}</div><div className="mt-2 flex gap-2 font-semibold"><ArrowRight className="mt-1 h-4 w-4 shrink-0 text-primary" /> {fix}</div></Card>
          ))}</div>
        </section>

        <section id="roles" className="scroll-mt-20 space-y-4">
          <div><h2 className="text-xl font-bold">Who uses it</h2><p className="text-sm text-muted-foreground">Open a card to see that person's day as a moving flow chart, then sign in as them.</p></div>
          {(["Leadership", "On the ground", "Office teams"] as const).map((group) => (
            <div key={group}>
              <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">{group}</h3>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{ROLES.filter((r) => r.group === group).map((r) => (
                <Link key={r.id} href={`/role/${r.id}`} className="group flex flex-col rounded-xl border bg-card p-4 shadow-sm transition-all hover:-translate-y-0.5 hover:border-primary hover:shadow-md">
                  <div className="font-semibold">{r.title}</div>
                  <div className="text-xs text-muted-foreground">{r.person}</div>
                  <p className="mt-2 flex-1 text-sm">{r.oneLine}</p>
                  <span className="mt-3 flex items-center gap-1 text-sm font-medium text-primary">See how it works and sign in <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" /></span>
                </Link>
              ))}</div>
            </div>
          ))}
        </section>

        <Card className="p-4 sm:p-6"><h2 className="mb-4 text-xl font-bold">Attendance from an Android phone</h2><CheckInDemo /></Card>
      </main>
    </div>
  );
}

function SignInCard({ role }: { role: Role }) {
  const qc = useQueryClient();
  const [, go] = useLocation();
  const [busy, setBusy] = useState("");
  const enter = async (to: string) => {
    setBusy(to);
    try { await api("POST", "/api/login", { userId: role.id, password: DEMO_PASSWORD }); await qc.resetQueries(); go(to); }
    catch (e) { showError(e); }
    setBusy("");
  };
  return (
    <Card className="space-y-3 p-5">
      <h2 className="font-bold">Sign in as {role.title}</h2>
      <label className="block text-sm font-medium">User ID<input className={inputClass} readOnly value={role.id} /></label>
      <label className="block text-sm font-medium">Password<input className={inputClass} type="password" readOnly value={DEMO_PASSWORD} /></label>
      <Button className="h-11 w-full" disabled={!!busy} onClick={() => enter("/")}>{busy === "/" ? "Signing in…" : "Sign in"}</Button>
      <p className="text-xs text-muted-foreground">The same sign-in works on a laptop and on a mobile.</p>
      <button type="button" className="hidden items-center gap-1 text-sm font-medium text-primary hover:underline sm:flex" disabled={!!busy} onClick={() => enter("/phone")}><Smartphone className="h-4 w-4" /> {busy === "/phone" ? "Opening…" : "Preview how it looks on a phone"}</button>
      <p className="text-xs text-muted-foreground"><b>Show this:</b> {role.try}</p>
    </Card>
  );
}

export function RolePage({ id }: { id: string }) {
  const role = roleById(id);
  useEffect(() => { window.scrollTo(0, 0); }, [id]);
  if (!role) return <Landing />;
  const next = ROLES[(ROLES.indexOf(role) + 1) % ROLES.length];
  return (
    <div className="min-h-dvh bg-muted/30">
      <Header back />
      <main key={role.id} className="mx-auto max-w-6xl space-y-5 px-4 py-6 duration-500 animate-in fade-in slide-in-from-bottom-4">
        <div className="grid items-start gap-5 lg:grid-cols-[1fr_340px]">
          <div className="space-y-4">
            <div><p className="text-sm font-semibold uppercase tracking-wide text-primary">{role.group}</p><h1 className="text-3xl font-bold">{role.title}</h1><p className="mt-1 text-muted-foreground">{role.oneLine}</p></div>
            <Card className="border-l-4 border-l-primary p-4"><div className="text-xs font-semibold uppercase text-muted-foreground">In simple words</div><h2 className="mt-1 font-semibold">{role.story.heading}</h2><p className="mt-1 text-sm">{role.story.text}</p></Card>
            <Card className="p-4"><h2 className="mb-2 font-semibold">What this person can do</h2><ul className="grid gap-1 text-sm sm:grid-cols-2">{role.can.map((c) => <li key={c} className="flex gap-2"><span className="text-primary">✓</span>{c}</li>)}</ul></Card>
          </div>
          <SignInCard role={role} />
        </div>
        <Card className="p-4 sm:p-5"><h2 className="mb-3 text-lg font-bold">How the work moves</h2><Flow steps={role.steps} /></Card>
        <Card className="p-4 sm:p-5">
          <h2 className="mb-3 flex items-center gap-2 text-lg font-bold"><Smartphone className="h-5 w-5 text-primary" /> Works on the phone</h2>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{role.phone.map((p) => <div key={p.path} className="rounded-lg border p-3"><div className="text-sm font-semibold">{p.label}</div><div className="text-xs text-muted-foreground">{p.what}</div></div>)}</div>
        </Card>
        {role.phone.some((p) => p.path === "/services/attendance") && <Card className="p-4 sm:p-6"><CheckInDemo /></Card>}
        <div className="flex justify-end"><Link href={`/role/${next.id}`} className="flex items-center gap-1 text-sm font-medium text-primary hover:underline">Next role: {next.title} <ArrowRight className="h-4 w-4" /></Link></div>
      </main>
    </div>
  );
}
