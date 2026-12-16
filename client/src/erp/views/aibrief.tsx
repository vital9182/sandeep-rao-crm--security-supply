// Written, plain-language reading of the numbers by the AI service: a daily briefing and a forecast explainer.
import { ReactNode, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2, RefreshCw, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { api, showError } from "../lib";
import { useLang } from "../lang";
import { Card } from "../ui";

const useAiOn = () => useQuery<{ enabled: boolean }>({ queryKey: ["aiStatus"], queryFn: () => api("GET", "/api/ai/status"), staleTime: Infinity }).data?.enabled;

/** Lines starting with "- " become bullets; a short heading line ends with a colon or is on its own. */
function Rich({ text }: { text: string }) {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const out: ReactNode[] = [];
  lines.forEach((l, i) => {
    const bullet = /^[-•*]\s+/.test(l);
    const head = !bullet && /^(where we stand|needs attention today|do first|वर्तमान स्थिति|आज ध्यान देने वाली बातें|सबसे पहले)\W*$/i.test(l.replace(/[*#]/g, ""));
    const clean = l.replace(/^[-•*]\s+/, "").replace(/\*\*/g, "").replace(/^#+\s*/, "");
    out.push(bullet ? <li key={i} className="ml-4 list-disc">{clean}</li> : head ? <div key={i} className="mt-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground first:mt-0">{clean.replace(/:$/, "")}</div> : <p key={i}>{clean}</p>);
  });
  return <div className="space-y-1 text-sm">{out}</div>;
}

export function AiBriefing() {
  const on = useAiOn();
  const lang = useLang();
  const q = useQuery<{ text: string; at: string; source?: "ai" | "app" }>({ queryKey: ["aiBriefing", lang], queryFn: () => api("GET", `/api/ai/briefing?lang=${lang}`), enabled: !!on, staleTime: 10 * 60_000, retry: false });
  if (!on) return null;
  return (
    <Card className="border-primary/30 bg-primary/5 p-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-semibold"><Sparkles className="h-4 w-4 text-primary" aria-hidden /> AI briefing</h2>
        <Button variant="ghost" size="sm" onClick={() => q.refetch()} disabled={q.isFetching} aria-label="Refresh the briefing">{q.isFetching ? <Loader2 className="animate-spin" /> : <RefreshCw />} Refresh</Button>
      </div>
      {q.isLoading ? <p className="text-sm text-muted-foreground">Reading today's numbers…</p>
        : q.error ? <p className="text-sm text-muted-foreground">The briefing is not available right now. Try Refresh in a moment.</p>
        : <Rich text={q.data!.text} />}
      <p className="mt-2 text-xs text-muted-foreground">{q.data?.source === "app" ? "Put together by the app from today's figures (the AI writer is not available right now)." : "Written by AI from today's figures in this system. Check important numbers on the screens before acting."}</p>
    </Card>
  );
}

export function ExplainForecast({ facts }: { facts: unknown }) {
  const on = useAiOn();
  const lang = useLang();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  if (!on) return null;
  const run = async () => {
    setBusy(true);
    try { setText((await api<{ text: string }>("POST", "/api/ai/forecast", { facts, lang })).text); } catch (e) { showError(e); } finally { setBusy(false); }
  };
  return (
    <div className="mb-3 space-y-2">
      <Button variant="outline" onClick={run} disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <Sparkles />} {text ? "Explain again" : "Explain this forecast with AI"}</Button>
      {text && <div className="rounded-lg border border-primary/30 bg-primary/5 p-3"><Rich text={text} /><p className="mt-2 text-xs text-muted-foreground">Written by AI from the numbers on this screen. It is advice, not a promise.</p></div>}
    </div>
  );
}
