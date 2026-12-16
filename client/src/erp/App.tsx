import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, Redirect, Route, Switch, useLocation } from "wouter";
import { BookOpen, Smartphone, GraduationCap, LifeBuoy, ListTodo, Building2, FileCheck2, Home as HomeIcon, ListChecks, LogOut, MapPin, Menu, Moon, Package, Receipt, ShieldCheck, Sun, TrendingUp, UserPlus, Wallet, X } from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { COMPANIES, Module, MODULES, screenKey } from "@shared/erp/modules";
import { api, CompanyContext, Me } from "./lib";
import { Select } from "./ui";
import { ScreenView } from "./screens";
import { Home, Features } from "./pages/home";
import { Login, MobileEnrol, EnquiryForm } from "./pages/public";
import { Notifications } from "./pages/notifications";
import { Landing, RolePage } from "./landing/pages";
import { PhoneView } from "./landing/phone";
import { Assistant } from "./pages/assistant";
import { VoiceAgent } from "./pages/voice";
import { LangToggle } from "./views/insights";

export const ICONS: Record<string, React.ComponentType<{ className?: string }>> = { Building2, UserPlus, Wallet, Receipt, MapPin, TrendingUp, ShieldCheck, FileCheck2, Package, ListTodo, LifeBuoy, GraduationCap };

export const visibleModules = (me: Me): Module[] =>
  MODULES.map((m) => ({ ...m, screens: m.screens.filter((s) => me.access.includes(screenKey(m, s))) })).filter((m) => m.screens.length);

function ModulePage({ me, moduleKey, screenName }: { me: Me; moduleKey: string; screenName?: string }) {
  const module = visibleModules(me).find((m) => m.key === moduleKey);
  if (!module) return <p className="p-6 text-muted-foreground">You do not have access to this page. Ask your administrator.</p>;
  const screen = module.screens.find((s) => s.key === screenName) ?? module.screens[0];
  return (
    <div className="space-y-4">
      <div>
        <div className="text-sm text-muted-foreground">{module.label}</div>
        <h1 className="text-xl font-semibold sm:text-2xl">{screen.label}</h1>
        <p className="hidden text-sm text-muted-foreground sm:block">{screen.help}</p>
      </div>
      {module.screens.length > 1 && (
        <nav className="flex gap-x-1 overflow-x-auto border-b [scrollbar-width:none] sm:flex-wrap" aria-label={`${module.label} menu`}>
          {module.screens.map((s) => (
            <Link key={s.key} href={`/${module.key}/${s.key}`} className={cn("whitespace-nowrap border-b-2 px-3 py-2 text-sm", s.key === screen.key ? "border-primary font-semibold text-primary" : "border-transparent text-muted-foreground hover:text-foreground")}>{s.label}</Link>
          ))}
        </nav>
      )}
      <ScreenView key={`${module.key}.${screen.key}`} screen={screen} />
    </div>
  );
}

const IN_PHONE = window.self !== window.top;

/** The tabs along the bottom on a phone: the few things a person opens every day. */
function BottomBar({ me, location, onMenu }: { me: Me; location: string; onMenu: () => void }) {
  const picks = ([
    ["services.attendance", "/services/attendance", "Check in", MapPin], ["tasks.board", "/tasks/board", "Tasks", ListTodo],
    ["services.approvals", "/services/approvals", "Approvals", ShieldCheck], ["services.requests", "/services/requests", "Requests", LifeBuoy],
  ] as const).filter(([key]) => me.access.includes(key)).slice(0, 3);
  const tab = "flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-medium";
  return (
    <nav aria-label="Phone tabs" className="fixed inset-x-0 bottom-0 z-20 flex border-t bg-card lg:hidden">
      <Link href="/" className={cn(tab, location === "/" ? "text-primary" : "text-muted-foreground")}><HomeIcon className="h-5 w-5" />Home</Link>
      {picks.map(([key, href, label, Icon]) => <Link key={key} href={href} className={cn(tab, location === href ? "text-primary" : "text-muted-foreground")}><Icon className="h-5 w-5" />{label}</Link>)}
      <button onClick={onMenu} className={cn(tab, "text-muted-foreground")}><Menu className="h-5 w-5" />More</button>
    </nav>
  );
}

function Shell({ me }: { me: Me }) {
  const [location] = useLocation();
  const [menu, setMenu] = useState(false);
  const [company, setCompany] = useState("All");
  const { theme, setTheme } = useTheme();
  const qc = useQueryClient();
  const companies = me.isAdmin ? [...COMPANIES] : me.companies;
  const item = (href: string, label: string, Icon: React.ComponentType<{ className?: string }>) => {
    const on = href === "/" ? location === "/" : location.startsWith(href);
    return (
      <Link key={href} href={href} onClick={() => setMenu(false)} aria-current={on ? "page" : undefined}
        className={cn("flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm", on ? "bg-primary text-primary-foreground font-medium" : "hover:bg-muted")}>
        <Icon className="h-5 w-5 shrink-0" /> {label}
      </Link>
    );
  };
  const logout = async () => { await api("POST", "/api/logout"); qc.clear(); window.location.href = "/about"; };
  return (
    <CompanyContext.Provider value={company}>
      <div className={cn("flex min-h-dvh bg-background", location !== "/" && "not-home")}>
        {menu && <div className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={() => setMenu(false)} />}
        <aside className={cn("fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r bg-card p-3 transition-transform lg:sticky lg:top-0 lg:h-dvh lg:translate-x-0", menu ? "translate-x-0" : "-translate-x-full")}>
          <div className="mb-4 flex items-center justify-between px-2">
            <div><div className="text-lg font-bold text-primary">Workforce Suite</div><div className="text-xs text-muted-foreground">Prototype demo</div></div>
            <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Close menu" onClick={() => setMenu(false)}><X /></Button>
          </div>
          <nav className="flex-1 space-y-1 overflow-y-auto">
            {item("/", "Home", HomeIcon)}
            {[["My workspace", true], ["Business modules", false]].map(([title, self]) => {
              const list = visibleModules(me).filter((m) => !!m.self === self);
              return list.length > 0 && (
                <div key={String(title)} className="space-y-1 pt-3">
                  <div className="px-3 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{title}</div>
                  {list.map((m) => item(`/${m.key}`, m.label, ICONS[m.icon]))}
                </div>
              );
            })}
          </nav>
          <div className="border-t pt-2">{item("/features", "All features", ListChecks)}{item("/about", "How it works", BookOpen)}{item("/phone", "Mobile view", Smartphone)}</div>
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b bg-card/95 px-3 backdrop-blur sm:px-6">
            <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open menu" onClick={() => setMenu(true)}><Menu /></Button>
            <div className="hidden sm:block"><Select label="Company" className="w-60" value={company} onChange={setCompany} options={[{ value: "All", label: "All companies" }, ...companies.map((c) => ({ value: c, label: c }))]} /></div>
            <Link href="/" aria-label="Home" className="shrink-0 text-primary sm:hidden"><ShieldCheck className="h-6 w-6" /></Link>
            <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
              <LangToggle />
              <Notifications me={me} />
              <span className="hidden text-sm sm:block">{me.name}</span>
              <Button variant="ghost" size="icon" aria-label="Toggle dark mode" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>{theme === "dark" ? <Sun /> : <Moon />}</Button>
              <Button variant="outline" size="sm" aria-label="Sign out" onClick={logout}><LogOut /> <span className="hidden sm:inline">Sign out</span></Button>
            </div>
          </header>
          <main className="mx-auto w-full max-w-[1500px] p-3 pb-24 sm:p-6 sm:pb-24">
            <Switch>
              <Route path="/"><Home me={me} /></Route>
              <Route path="/features"><Features me={me} /></Route>
              <Route path="/:module/:screen?">{(p) => <ModulePage me={me} moduleKey={p.module!} screenName={p.screen} />}</Route>
            </Switch>
          </main>
        </div>
        <BottomBar me={me} location={location} onMenu={() => setMenu(true)} />
        {/* Inside the phone frame the round help buttons would cover the screen */}
        {!IN_PHONE && <><Assistant /><VoiceAgent me={me} /></>}
      </div>
    </CompanyContext.Provider>
  );
}

export default function App() {
  const { data: me, isLoading } = useQuery<Me | null>({ queryKey: ["me"], queryFn: () => api<Me>("GET", "/api/me").catch(() => null) });
  return (
    <Switch>
      <Route path="/enquiry" component={EnquiryForm} />
      <Route path="/about" component={Landing} />
      <Route path="/role/:id">{(p) => <RolePage id={p.id!} />}</Route>
      <Route path="/phone"><PhoneView me={me} /></Route>
      <Route path="/login">{me ? <Redirect to="/" /> : <Login />}</Route>
      <Route>
        {isLoading ? <div className="p-10 text-center text-muted-foreground">Loading…</div>
          : !me ? <Switch><Route path="/" component={Landing} /><Route><Login /></Route></Switch>
          : <Switch><Route path="/m"><MobileEnrol me={me} /></Route><Route><Shell me={me} /></Route></Switch>}
      </Route>
    </Switch>
  );
}
