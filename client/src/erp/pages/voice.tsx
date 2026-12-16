// "Talk to the app": a live voice conversation (ElevenLabs) that can open screens, read them, fill and press things for the person.
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Conversation } from "@elevenlabs/client";
import { AudioLines, Loader2, Mic, MicOff, PhoneOff, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { api, Me } from "../lib";
import { makeTools } from "../voiceTools";
import { freeVoiceSupported, startFreeVoice } from "../freeVoice";

type Line = { who: "me" | "ai"; text: string };
type Phase = "idle" | "connecting" | "live" | "error";

const ENGINE_KEY = "erp-voice-engine";
type Engine = "free" | "premium";
const DOING: Record<string, string> = { navigate: "Opening a screen", read_screen: "Reading the screen", click: "Pressing a button", fill: "Filling a field", set_period: "Setting the dates", ask_assistant: "Checking your records", set_language: "Changing the language" };

export function VoiceAgent({ me }: { me: Me }) {
  const qc = useQueryClient();
  const [, go] = useLocation();
  const { data: status } = useQuery<{ enabled: boolean }>({ queryKey: ["voiceStatus"], queryFn: () => api("GET", "/api/voice/status"), staleTime: Infinity });
  const { data: freeStatus } = useQuery<{ enabled: boolean }>({ queryKey: ["voiceFreeStatus"], queryFn: () => api("GET", "/api/voice/free/status"), staleTime: Infinity });
  const freeOk = !!freeStatus?.enabled && freeVoiceSupported(), premiumOk = !!status?.enabled;
  const [engine, setEngine] = useState<Engine>(() => { try { return localStorage.getItem(ENGINE_KEY) === "free" ? "free" : "premium"; } catch { return "premium"; } });
  const use: Engine = engine === "free" && !freeOk && premiumOk ? "premium" : engine === "premium" && !premiumOk && freeOk ? "free" : engine;
  const [heard, setHeard] = useState("");
  const free = useRef<ReturnType<typeof startFreeVoice> | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"listening" | "speaking" | "thinking">("listening");
  const [muted, setMuted] = useState(false);
  const [lines, setLines] = useState<Line[]>([]);
  const [doing, setDoing] = useState("");
  const [error, setError] = useState("");
  const conv = useRef<Conversation | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const goRef = useRef(go);
  goRef.current = go;

  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [lines, doing]);
  useEffect(() => () => { conv.current?.endSession().catch(() => {}); free.current?.stop(); }, []);

  const stop = async () => {
    const c = conv.current; conv.current = null;
    free.current?.stop(); free.current = null;
    setPhase("idle"); setMuted(false); setDoing(""); setHeard("");
    try { await c?.endSession(); } catch { /* already closed */ }
  };

  const start = async (which: Engine = use) => {
    setOpen(true); setPhase("connecting"); setError(""); setLines([]); setMuted(false); setHeard("");
    if (which === "free") {
      try {
        const tools = makeTools(me, (p) => goRef.current(p), () => { qc.invalidateQueries({ queryKey: ["data"] }); qc.invalidateQueries({ queryKey: ["requests"] }); qc.invalidateQueries({ queryKey: ["org"] }); });
        free.current = startFreeVoice(tools as any, {
          onLine: (who, text) => setLines((l) => [...l.slice(-7), { who, text }]),
          onMode: setMode, onDoing: setDoing, onHeard: setHeard,
          onError: (m) => { setError(m); setPhase("error"); },
        }, "hi");
        setPhase("live");
      } catch (e: any) { setError(e?.message || "Could not start the voice assistant."); setPhase("error"); }
      return;
    }
    try {
      const s = await api<{ signedUrl: string; variables: Record<string, string> }>("POST", "/api/voice/session", { lang: "hi" });
      const tools = makeTools(me, (p) => goRef.current(p), () => { qc.invalidateQueries({ queryKey: ["data"] }); qc.invalidateQueries({ queryKey: ["requests"] }); qc.invalidateQueries({ queryKey: ["org"] }); });
      const clientTools = Object.fromEntries(Object.entries(tools).map(([name, fn]) => [name, async (params: any) => {
        setDoing(DOING[name] ?? name);
        try { return String(await (fn as (p: any) => Promise<string>)(params ?? {})).slice(0, 7000); }
        catch (e: any) { return `That did not work: ${e?.message ?? "unknown error"}`; }
        finally { setDoing(""); }
      }]));
      conv.current = await Conversation.startSession({
        signedUrl: s.signedUrl, dynamicVariables: s.variables, clientTools,
        onConnect: () => setPhase("live"),
        onDisconnect: () => { conv.current = null; setPhase((p) => (p === "error" ? p : "idle")); setDoing(""); },
        onError: (m: string) => { setError(String(m)); setPhase("error"); },
        onModeChange: ({ mode: m }: { mode: "listening" | "speaking" }) => setMode(m),
        onMessage: ({ message, source }: { message: string; source: "user" | "ai" }) => { if (message) setLines((l) => [...l.slice(-7), { who: source === "user" ? "me" : "ai", text: message }]); },
      } as any);
    } catch (e: any) {
      const denied = /permission|denied|NotAllowed/i.test(String(e?.message ?? e));
      // The premium voice has a monthly limit: carry on with the free voice instead of stopping
      if (!denied && freeOk) return start("free");
      setError(denied ? "The browser has blocked the microphone. Allow it from the address bar and try again." : e?.message || "Could not start the voice assistant.");
      setPhase("error");
    }
  };

  const mute = () => { const m = !muted; setMuted(m); conv.current?.setMicMuted(m); free.current?.setMuted(m); };
  const switchTo = async (e: Engine) => { try { localStorage.setItem(ENGINE_KEY, e); } catch { /* private window */ } setEngine(e); if (phase === "live" || phase === "connecting") { await stop(); start(e); } };
  const close = async () => { await stop(); setOpen(false); };

  if (!freeOk && !premiumOk) return null;
  if (!open) return (
    <Button className="fixed bottom-[8rem] right-4 z-30 h-12 w-12 rounded-full p-0 shadow-lg lg:bottom-20 lg:h-14 lg:w-auto lg:px-5" aria-label="Talk to the assistant" data-launcher onClick={() => start()}>
      <AudioLines className="!h-5 !w-5" /> <span className="hidden lg:inline">Talk</span>
    </Button>
  );

  const live = phase === "live";
  return (
    <section aria-label="Voice assistant" data-voice-skip className="fixed bottom-4 right-4 z-50 flex max-h-[70dvh] w-[min(24rem,calc(100vw-2rem))] flex-col rounded-2xl border bg-card shadow-2xl">
      <header className="flex items-center gap-3 border-b p-3">
        <div className={cn("relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground", live && mode === "speaking" && "animate-pulse")}>
          {phase === "connecting" ? <Loader2 className="h-5 w-5 animate-spin" /> : <AudioLines className="h-5 w-5" />}
          {live && mode === "listening" && !muted && <span className="absolute inset-0 animate-ping rounded-full border-2 border-primary/50" />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="font-semibold leading-tight">Voice assistant</div>
          <div className="truncate text-xs text-muted-foreground">
            {phase === "connecting" ? "Connecting…" : phase === "error" ? "Not connected" : phase === "idle" ? "Conversation ended" : doing ? `${doing}…` : muted ? "Microphone is off" : mode === "speaking" ? "Speaking…" : mode === "thinking" ? "Thinking…" : "Listening, go ahead"}
          </div>
        </div>
        <Button variant="ghost" size="icon" aria-label="Close voice assistant" onClick={close}><X /></Button>
      </header>
      {freeOk && premiumOk && (
        <div className="flex gap-1 border-b px-3 py-2 text-xs" role="group" aria-label="Voice engine">
          {([["free", "Free voice"], ["premium", "Premium voice"]] as const).map(([k, label]) => <button key={k} aria-pressed={use === k} onClick={() => switchTo(k)} className={cn("rounded-full border px-3 py-1", use === k ? "border-primary bg-primary text-primary-foreground" : "hover:border-primary")}>{label}</button>)}
        </div>
      )}
      <div className="min-h-[7rem] flex-1 space-y-2 overflow-y-auto p-3 text-sm" role="log" aria-live="polite">
        {phase === "error" && <p className="rounded-lg border border-red-300 bg-red-50 p-2 text-red-800 dark:bg-red-950/30 dark:text-red-200">{error}</p>}
        {!lines.length && phase !== "error" && <p className="text-muted-foreground">बोलिए, मैं सुन रही हूँ। जैसे: “इस महीने की वसूली दिखाओ”, “अगली तिमाही में कितना बिल होगा?”, “कल की छुट्टी लगा दो”। English में भी बोल सकते हैं।</p>}
        {lines.map((l, i) => <div key={i} className={cn("max-w-[90%] rounded-2xl px-3 py-1.5", l.who === "me" ? "ml-auto bg-primary text-primary-foreground" : "bg-muted")}>{l.text}</div>)}
        {heard && <div className="ml-auto max-w-[90%] rounded-2xl border border-dashed px-3 py-1.5 text-muted-foreground">{heard}</div>}
        <div ref={end} />
      </div>
      <footer className="flex items-center gap-2 border-t p-3">
        {live ? (
          <>
            <Button variant={muted ? "destructive" : "outline"} onClick={mute} aria-label={muted ? "Turn the microphone on" : "Turn the microphone off"}>{muted ? <MicOff /> : <Mic />} {muted ? "Unmute" : "Mute"}</Button>
            {use === "free" && mode === "speaking" && <Button variant="outline" onClick={() => free.current?.interrupt()}>Stop talking</Button>}
            <Button variant="destructive" className="ml-auto" onClick={stop}><PhoneOff /> End</Button>
          </>
        ) : phase === "connecting" ? <span className="text-sm text-muted-foreground">Allow the microphone if the browser asks.</span>
          : <Button className="w-full" onClick={() => start()}><Mic /> {phase === "error" ? "Try again" : "Talk again"}</Button>}
      </footer>
    </section>
  );
}
