// The free voice: the browser's own speech recognition listens, the browser's own voices speak, and the same AI that
// powers the chat does the thinking, using the same tools. Nothing here costs anything except the AI call itself.
import { api } from "./lib";

type Msg = { role: "user" | "assistant" | "tool"; content: string; tool_calls?: any[]; tool_call_id?: string };
export type FreeMode = "listening" | "speaking" | "thinking";
export type FreeHooks = {
  onLine: (who: "me" | "ai", text: string) => void;
  onMode: (m: FreeMode) => void;
  onDoing: (label: string) => void;
  onHeard: (partial: string) => void;
  onError: (message: string) => void;
};

const Recognition: any = typeof window !== "undefined" ? (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition : null;
export const freeVoiceSupported = () => !!Recognition && typeof window !== "undefined" && "speechSynthesis" in window;

const DOING: Record<string, string> = { navigate: "Opening a screen", read_screen: "Reading the screen", click: "Pressing a button", fill: "Filling a field", set_period: "Setting the dates", ask_assistant: "Checking your records", set_language: "Changing the language" };
const hasDevanagari = (s: string) => /[\u0900-\u097f]/.test(s);

/** The most natural voice the browser has: Edge's online "Natural" Hindi voices first (Swara, Madhur), then Google's. */
function pickVoice(hindi: boolean): SpeechSynthesisVoice | undefined {
  const all = window.speechSynthesis.getVoices();
  const of = (re: RegExp) => all.filter((v) => re.test(v.lang.replace("_", "-")));
  const list = hindi ? of(/^hi/i) : [...of(/^en-IN/i), ...of(/^en/i)];
  const score = (v: SpeechSynthesisVoice) => (/natural|online/i.test(v.name) ? 4 : 0) + (/swara|madhur|neerja|prabhat/i.test(v.name) ? 3 : 0) + (/google/i.test(v.name) ? 2 : 0) + (v.localService ? 0 : 1);
  return list.sort((a, b) => score(b) - score(a))[0];
}

const spoken = (s: string) => s.replace(/[*_#`>~]/g, " ").replace(/₹\s?/g, "rupees ").replace(/\s+/g, " ").trim();

export function startFreeVoice(tools: Record<string, (p: any) => Promise<string>>, hooks: FreeHooks, lang: "hi" | "en" = "hi") {
  let active = true, muted = false, busy = false, speaking = 0, token = 0;
  let rec: any = null;
  const messages: Msg[] = [];

  const speak = (text: string) => {
    const mine = token;
    const chunks = spoken(text).split(/(?<=[।.?!])\s+/).filter(Boolean);
    speaking++;
    hooks.onMode("speaking");
    return chunks.reduce((p, chunk) => p.then(() => new Promise<void>((resolve) => {
      if (!active || mine !== token) return resolve();
      const u = new SpeechSynthesisUtterance(chunk);
      const hindi = hasDevanagari(chunk) || lang === "hi" && !/[a-z]{4,}/i.test(chunk);
      const v = pickVoice(hindi);
      if (v) u.voice = v;
      u.lang = v?.lang ?? (hindi ? "hi-IN" : "en-IN");
      u.rate = hindi ? 0.98 : 1; u.pitch = 1;
      const done = () => { clearTimeout(t); resolve(); };
      const t = setTimeout(done, 4000 + chunk.length * 130); // some browsers never report the end
      u.onend = done; u.onerror = done;
      window.speechSynthesis.speak(u);
    })), Promise.resolve()).finally(() => { speaking--; });
  };

  const listen = () => {
    if (!active || muted || busy || speaking) return;
    try {
      rec = new Recognition();
      rec.lang = lang === "hi" ? "hi-IN" : "en-IN";
      rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 1;
      let finalText = "";
      rec.onresult = (e: any) => {
        const heard = Array.from(e.results as any[]).map((r: any) => r[0].transcript).join("");
        hooks.onHeard(heard);
        if (e.results[e.results.length - 1].isFinal) finalText = heard;
      };
      rec.onerror = (e: any) => {
        if (e.error === "not-allowed" || e.error === "service-not-allowed") { hooks.onError("The browser has blocked the microphone. Allow it from the address bar and try again."); stop(); }
        else if (e.error === "network") { hooks.onError("Voice needs an internet connection."); stop(); }
        else if (e.error === "audio-capture") { hooks.onError("No microphone was found."); stop(); }
      };
      rec.onend = () => {
        hooks.onHeard("");
        if (finalText.trim()) handle(finalText.trim());
        else if (active && !busy && !speaking && !muted) setTimeout(listen, 200);
      };
      hooks.onMode("listening");
      rec.start();
    } catch { setTimeout(listen, 500); }
  };

  async function handle(text: string) {
    if (!active) return;
    busy = true;
    window.speechSynthesis.cancel(); token++;
    hooks.onLine("me", text);
    messages.push({ role: "user", content: text });
    hooks.onMode("thinking");
    let talking: Promise<void> = Promise.resolve();
    try {
      for (let step = 0; step < 8 && active; step++) {
        const { message } = await api<{ message: Msg }>("POST", "/api/voice/free", { messages, lang });
        messages.push(message);
        if (message.content?.trim()) { hooks.onLine("ai", message.content.trim()); talking = talking.then(() => speak(message.content)); }
        if (!message.tool_calls?.length) break;
        for (const call of message.tool_calls) {
          const name = call.function?.name as string;
          hooks.onDoing(DOING[name] ?? name);
          let result: string;
          try { result = tools[name] ? String(await tools[name](JSON.parse(call.function?.arguments || "{}"))) : `There is no tool called ${name}.`; }
          catch (e: any) { result = `That did not work: ${e?.message ?? "unknown error"}`; }
          hooks.onDoing("");
          messages.push({ role: "tool", tool_call_id: call.id, content: result.slice(0, 6000) });
        }
        hooks.onMode("thinking");
      }
    } catch (e: any) {
      hooks.onError(e?.message || "The assistant did not answer.");
    } finally {
      hooks.onDoing("");
      await talking;
      busy = false;
      if (messages.length > 60) messages.splice(0, messages.length - 40);
      listen();
    }
  }

  function stop() {
    active = false;
    try { rec?.abort(); } catch { /* already stopped */ }
    window.speechSynthesis.cancel();
  }

  window.speechSynthesis.getVoices(); // starts loading the voice list
  listen();
  return {
    stop,
    setMuted(m: boolean) { muted = m; if (m) { try { rec?.abort(); } catch { /* */ } } else listen(); },
    /** Stop talking and listen again. */
    interrupt() { token++; window.speechSynthesis.cancel(); },
    /** For tests without a microphone. */
    say: (t: string) => handle(t),
  };
}
