// Chat and voice help, on every screen. Speech is handled by the browser's own Web Speech features.
import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { ArrowRight, MessageCircle, Mic, Send, Square, Volume2, VolumeX, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { api } from "../lib";
import { inputClass } from "../ui";

type Lang = "en" | "hi";
type Msg = { me?: boolean; text: string; links?: { label: string; href: string }[]; chips?: { label: string; send: string }[] };

const Recognition: any = typeof window !== "undefined" ? (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition : null;
const VOICE = { en: "en-IN", hi: "hi-IN" };
const HELLO: Record<Lang, Msg> = {
  en: { text: "Hello! Ask me about leave, salary, attendance, your requests, or how the business is doing. You can type or tap the mic.", chips: ["Leave balance", "Apply for leave", "My request status", "My salary", "I need uniform", "I have a problem"].map((s) => ({ label: s, send: s })) },
  hi: { text: "नमस्ते! छुट्टी, सैलरी, हाज़िरी या अपनी रिक्वेस्ट के बारे में पूछें। लिखें या माइक दबाकर बोलें।", chips: ["बची छुट्टी", "छुट्टी चाहिए", "रिक्वेस्ट की स्थिति", "मेरी सैलरी", "वर्दी चाहिए", "मुझे समस्या है"].map((s) => ({ label: s, send: s })) },
};

export function Assistant() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [lang, setLang] = useState<Lang>("en");
  const [log, setLog] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [aloud, setAloud] = useState(false);
  const draft = useRef<unknown>(null);
  const mic = useRef<any>(null);
  const end = useRef<HTMLDivElement>(null);
  const shown = log.length ? log : [HELLO[lang]];

  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [log, open, busy]);
  // Stop talking and listening when the panel closes or the user signs out
  useEffect(() => () => { mic.current?.abort(); window.speechSynthesis?.cancel(); }, []);
  const close = () => { mic.current?.abort(); window.speechSynthesis?.cancel(); setOpen(false); };

  const speak = (words: string, as: Lang) => {
    if (!window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(words.replace(/₹/g, as === "hi" ? "रुपये " : "rupees ").replace(/[•·→“”]/g, " "));
    u.lang = VOICE[as];
    window.speechSynthesis.speak(u);
  };

  const send = async (message: string, spoken = false) => {
    if (!message.trim() || busy) return;
    window.speechSynthesis?.cancel();
    setLog((l) => [...(l.length ? l : [HELLO[lang]]), { me: true, text: message }]);
    setText("");
    setBusy(true);
    try {
      const r = await api<any>("POST", "/api/assistant", { text: message, lang, draft: draft.current, history: log.slice(-8).map((m) => ({ role: m.me ? "user" : "assistant", content: m.text })) });
      draft.current = r.draft ?? null;
      setLog((l) => [...l, { text: r.say, links: r.links, chips: r.chips }]);
      if (spoken || aloud) speak(r.say, r.lang ?? lang);
      // A linked request may be newer than the list the page is holding
      if (r.created || r.links?.some((l: any) => l.href.includes("open="))) await qc.invalidateQueries({ queryKey: ["requests"] });
    } catch (e: any) {
      setLog((l) => [...l, { text: e.message || "Something went wrong. Please try again." }]);
    } finally {
      setBusy(false);
    }
  };

  const listen = () => {
    if (listening) return mic.current?.stop();
    window.speechSynthesis?.cancel();
    const r = new Recognition();
    r.lang = VOICE[lang];
    r.interimResults = true;
    r.onresult = (e: any) => {
      const heard = Array.from(e.results as any[]).map((x: any) => x[0].transcript).join("");
      setText(heard);
      if (e.results[e.results.length - 1].isFinal) send(heard, true);
    };
    r.onerror = (e: any) => {
      if (e.error === "aborted") return;
      const why = e.error === "not-allowed" ? "The browser has blocked the microphone. Allow it from the address bar, or type instead."
        : e.error === "network" ? "Voice needs an internet connection. Please type instead." : "I could not hear that. Please try again or type.";
      setLog((l) => [...(l.length ? l : [HELLO[lang]]), { text: why }]);
    };
    r.onend = () => setListening(false);
    mic.current = r;
    r.start();
    setListening(true);
  };

  if (!open) return (
    <Button className="fixed bottom-[4.5rem] right-4 z-30 lg:bottom-4 h-12 w-12 rounded-full p-0 opacity-90 shadow-lg hover:opacity-100 lg:h-14 lg:w-auto lg:px-5" aria-label="Help" data-launcher onClick={() => setOpen(true)}>
      <MessageCircle className="!h-5 !w-5" /> <span className="hidden lg:inline">Help</span>
    </Button>
  );

  return (
    <section aria-label="Help assistant" className="fixed inset-0 z-50 flex flex-col bg-card sm:inset-auto sm:bottom-4 sm:right-4 sm:h-[min(620px,calc(100dvh-2rem))] sm:w-96 sm:rounded-2xl sm:border sm:shadow-2xl">
      <header className="flex items-center gap-2 border-b p-3">
        <div className="min-w-0 flex-1"><div className="font-semibold">Help assistant</div><div className="text-xs text-muted-foreground">Chat or speak</div></div>
        <div className="flex overflow-hidden rounded-lg border text-sm" role="group" aria-label="Language">
          {(["en", "hi"] as const).map((l) => <button key={l} aria-pressed={lang === l} onClick={() => setLang(l)} className={cn("px-2.5 py-1", lang === l && "bg-primary text-primary-foreground")}>{l === "en" ? "English" : "हिन्दी"}</button>)}
        </div>
        <Button variant="ghost" size="icon" aria-label={aloud ? "Stop reading replies aloud" : "Read replies aloud"} aria-pressed={aloud} onClick={() => { if (aloud) window.speechSynthesis?.cancel(); setAloud(!aloud); }}>{aloud ? <Volume2 /> : <VolumeX />}</Button>
        <Button variant="ghost" size="icon" aria-label="Close help" onClick={close}><X /></Button>
      </header>

      <div className="flex-1 space-y-3 overflow-y-auto p-3" role="log" aria-live="polite">
        {shown.map((m, i) => (
          <div key={i} className={cn("flex flex-col gap-1.5", m.me ? "items-end" : "items-start")}>
            <div className={cn("max-w-[85%] whitespace-pre-line rounded-2xl px-3 py-2 text-sm", m.me ? "bg-primary text-primary-foreground" : "bg-muted")}>{m.text}</div>
            {m.links?.map((l) => (
              <Link key={l.href} href={l.href} onClick={close} className="flex items-center gap-1 rounded-lg border border-primary px-3 py-1.5 text-sm font-medium text-primary hover:bg-primary/10">{l.label} <ArrowRight className="h-4 w-4" /></Link>
            ))}
            {/* Quick answers only make sense for the latest reply */}
            {i === shown.length - 1 && m.chips && (
              <div className="flex flex-wrap gap-1.5">
                {m.chips.map((c) => <button key={c.label} disabled={busy} onClick={() => send(c.send)} className="rounded-full border bg-card px-3 py-1.5 text-sm hover:border-primary">{c.label}</button>)}
              </div>
            )}
          </div>
        ))}
        {busy && <div className="text-sm text-muted-foreground">…</div>}
        <div ref={end} />
      </div>

      <form className="flex items-center gap-2 border-t p-3" onSubmit={(e) => { e.preventDefault(); send(text); }}>
        {Recognition && <Button type="button" variant={listening ? "destructive" : "outline"} size="icon" aria-label={listening ? "Stop listening" : "Speak"} onClick={listen}>{listening ? <Square /> : <Mic />}</Button>}
        <input aria-label="Message" className={inputClass} placeholder={listening ? (lang === "hi" ? "सुन रहा हूँ…" : "Listening…") : lang === "hi" ? "यहाँ लिखें…" : "Type here…"} value={text} onChange={(e) => setText(e.target.value)} />
        <Button type="submit" size="icon" aria-label="Send" disabled={busy || !text.trim()}><Send /></Button>
      </form>
    </section>
  );
}
