// English / Hindi for the screens guards and supervisors use every day. The choice is remembered on the phone.
import { useSyncExternalStore } from "react";
import { tr } from "./hi";

export type Lang = "en" | "hi";
const KEY = "erp-lang";
const listeners = new Set<() => void>();

const read = (): Lang => { try { return localStorage.getItem(KEY) === "hi" ? "hi" : "en"; } catch { return "en"; } };
let current: Lang = read();

export const setLang = (l: Lang) => { current = l; try { localStorage.setItem(KEY, l); } catch { /* private window: keep it for this visit only */ } listeners.forEach((f) => f()); };
export const useLang = () => useSyncExternalStore((f) => { listeners.add(f); return () => { listeners.delete(f); }; }, () => current, () => "en" as Lang);

const HI: Record<string, string> = {
  "Hello": "नमस्ते",
  "Today": "आज",
  "Check In": "चेक इन",
  "Check Out": "चेक आउट",
  "Check in": "चेक इन",
  "Check out": "चेक आउट",
  "Getting your location…": "आपकी लोकेशन ली जा रही है…",
  "You have not checked in today.": "आपने आज चेक इन नहीं किया है।",
  "You are checked in": "आप ड्यूटी पर हैं",
  "Not checked in yet": "अभी चेक इन नहीं किया",
  "On duty since": "ड्यूटी शुरू",
  "Your site": "आपकी साइट",
  "My leave left": "बची हुई छुट्टी",
  "days": "दिन",
  "Present": "उपस्थित",
  "Absent": "अनुपस्थित",
  "Leave": "छुट्टी",
  "Weekly off": "साप्ताहिक अवकाश",
  "This month": "इस महीने",
  "My Requests": "मेरे अनुरोध",
  "Ask for leave or uniform": "छुट्टी या वर्दी माँगें",
  "My Pay & Documents": "मेरी सैलरी और दस्तावेज़",
  "Salary slip, ID card": "सैलरी स्लिप, आईडी कार्ड",
  "Training to finish": "पूरी करने वाली ट्रेनिंग",
  "Tasks for you": "आपके काम",
  "Open": "खोलें",
  "Your salary slip is ready": "आपकी सैलरी स्लिप तैयार है",
  "You must be within": "आपको साइट के",
  "of the site": "के अंदर होना चाहिए",
  "Optional selfie. Your phone will ask permission to use your location.": "सेल्फी वैकल्पिक है। फ़ोन आपकी लोकेशन की अनुमति माँगेगा।",
  "Nothing yet.": "अभी कुछ नहीं।",
  "Your attendance": "आपकी उपस्थिति",
  "Marked present for today.": "आज के लिए उपस्थित दर्ज हुआ।",
  "Language": "भाषा",
};

export const t = (en: string, lang: Lang = current) => (lang === "hi" ? HI[en] ?? tr(en) : en);

// ---- Whole-page translator: rewrites visible text and placeholders, and puts the English back on switching. ----
const ATTRS = ["placeholder", "title", "aria-label", "alt"];
const SKIP = new Set(["SCRIPT", "STYLE", "TEXTAREA", "CODE", "NOSCRIPT"]);
const textMem = new WeakMap<Node, { orig: string; out: string }>();
const attrMem = new WeakMap<Element, Record<string, { orig: string; out: string }>>();
let observer: MutationObserver | null = null;
let queued = new Set<Node>();
let raf = 0;
let busy = false;

const skipped = (el: Element | null) => { for (let e = el; e; e = e.parentElement) { if (SKIP.has(e.tagName.toUpperCase()) || e.hasAttribute("data-no-translate")) return true; } return false; };

function doText(n: Text) {
  const v = n.nodeValue ?? "";
  const rec = textMem.get(n);
  if (current === "hi") {
    if (rec && v === rec.out) return;
    if (skipped(n.parentElement)) return;
    const out = tr(v);
    textMem.set(n, { orig: v, out });
    if (out !== v) n.nodeValue = out;
  } else if (rec) {
    if (v === rec.out && rec.orig !== v) n.nodeValue = rec.orig;
    textMem.delete(n);
  }
}

function doAttrs(el: Element) {
  let mem = attrMem.get(el);
  for (const a of ATTRS) {
    const v = el.getAttribute(a);
    if (v == null) continue;
    const rec = mem?.[a];
    if (current === "hi") {
      if (rec && v === rec.out) continue;
      if (skipped(el)) continue;
      const out = tr(v);
      mem = mem ?? {}; mem[a] = { orig: v, out }; attrMem.set(el, mem);
      if (out !== v) el.setAttribute(a, out);
    } else if (rec) {
      if (v === rec.out) el.setAttribute(a, rec.orig);
      delete mem![a];
    }
  }
}

function walk(root: Node) {
  if (root.nodeType === Node.TEXT_NODE) { doText(root as Text); return; }
  if (root.nodeType !== Node.ELEMENT_NODE) return;
  const el = root as Element;
  if (SKIP.has(el.tagName.toUpperCase())) return;
  doAttrs(el);
  for (let c = el.firstChild; c; c = c.nextSibling) walk(c);
}

function flush() {
  raf = 0;
  const nodes = queued; queued = new Set();
  busy = true;
  try { nodes.forEach((n) => { if (n.isConnected) walk(n); }); } finally { busy = false; observer?.takeRecords(); }
}
const schedule = (n: Node) => { queued.add(n); if (!raf) raf = requestAnimationFrame(flush); };

function sweep() {
  busy = true;
  try { walk(document.body); } finally { busy = false; observer?.takeRecords(); }
}

/** Call once at start-up. Follows the language choice for the whole page. */
export function startTranslator() {
  const apply = () => {
    document.documentElement.lang = current;
    if (current === "hi") {
      if (!observer) {
        observer = new MutationObserver((list) => {
          if (busy) return;
          for (const m of list) {
            if (m.type === "childList") m.addedNodes.forEach(schedule);
            else if (m.type === "characterData") schedule(m.target);
            else if (m.type === "attributes") schedule(m.target);
          }
        });
        observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
      }
      sweep();
    } else {
      sweep();
      observer?.disconnect(); observer = null;
    }
  };
  listeners.add(apply);
  apply();
}

/** The English a text node or attribute had before it was translated, so tools that read the screen always see English. */
export const englishText = (n: Node) => { const r = textMem.get(n); return r && n.nodeValue === r.out ? r.orig : n.nodeValue ?? ""; };
export const englishAttr = (el: Element, a: string) => { const r = attrMem.get(el)?.[a], v = el.getAttribute(a) ?? ""; return r && v === r.out ? r.orig : v; };
