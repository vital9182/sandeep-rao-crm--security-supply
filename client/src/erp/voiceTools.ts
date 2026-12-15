// What the talking assistant can do inside the app. Each tool works the real screen the way a hand would, with the
// signed-in person's own login, so it can never do more than that person can. Text is always read in English.
import { MODULES, screenKey } from "@shared/erp/modules";
import { api, Me } from "./lib";
import { englishAttr, englishText, setLang } from "./lang";
import { Preset, resolve, setRange } from "./range";

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9\u0900-\u097f% ]+/g, " ").replace(/\s+/g, " ").trim();
const visible = (el: Element) => { const r = (el as HTMLElement).getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden"; };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The visible English text of an element. */
function textOf(el: Element): string {
  const parts: string[] = [];
  const walk = (n: Node) => {
    if (n.nodeType === Node.TEXT_NODE) { const t = englishText(n); if (t.trim()) parts.push(t); return; }
    if (n.nodeType !== Node.ELEMENT_NODE) return;
    const e = n as Element;
    if (["SCRIPT", "STYLE", "SVG", "svg", "TEXTAREA", "SELECT", "OPTION"].includes(e.tagName) || !visible(e)) return;
    if (e.hasAttribute("data-voice-skip")) return;
    for (let c = e.firstChild; c; c = c.nextSibling) walk(c);
    if (["DIV", "TR", "LI", "P", "H1", "H2", "H3", "SECTION", "TD", "TH", "BUTTON", "A", "LABEL", "NAV", "HEADER", "UL", "TABLE"].includes(e.tagName)) parts.push("\n");
  };
  walk(el);
  return parts.join("").replace(/[ \t]*\n[ \t]*/g, "\n").replace(/\n{2,}/g, "\n").replace(/[ \t\u00a0]{2,}/g, " ").trim();
}

const labelOf = (el: Element) => {
  const a = (n: string) => englishAttr(el, n);
  const own = el.id ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`) : null;
  const wrap = el.closest("label");
  return a("aria-label") || (own ? textOf(own) : "") || (wrap ? textOf(wrap) : "") || a("placeholder") || a("title") || a("name");
};

async function settle(max = 9000) {
  const start = Date.now();
  await sleep(250);
  while (Date.now() - start < max) {
    const main = document.querySelector("main")?.textContent ?? "";
    if (document.querySelector("main h1") && !/Loading|Working out the/.test(main)) { await sleep(300); return; }
    await sleep(250);
  }
}

function flash(el: Element) {
  const e = el as HTMLElement; const old = e.style.outline;
  e.style.outline = "3px solid hsl(var(--primary))"; e.style.outlineOffset = "2px";
  e.scrollIntoView?.({ block: "center", behavior: "smooth" });
  setTimeout(() => { e.style.outline = old; }, 1200);
}

function readScreen(): string {
  const out: string[] = [`Page: ${location.pathname}`];
  const dialogs = Array.from(document.querySelectorAll('[role="dialog"]')).filter(visible);
  const toasts = Array.from(document.querySelectorAll('[role="status"], [data-radix-toast-announce-exclude]')).map((t) => textOf(t)).filter(Boolean);
  if (toasts.length) out.push(`Message on screen: ${toasts.join(" | ")}`);
  if (dialogs.length) out.push(`A window is open on top:\n${textOf(dialogs[dialogs.length - 1]).slice(0, 2500)}`);
  const main = document.querySelector("main");
  if (main) out.push(textOf(main).slice(0, dialogs.length ? 1500 : 4000));
  const scope = dialogs.length ? dialogs[dialogs.length - 1] : main ?? document.body;
  const buttons = Array.from(scope.querySelectorAll("button, a[href], [role=tab]")).filter(visible).map((b) => textOf(b) || englishAttr(b, "aria-label")).filter((t) => t && t.length < 60);
  if (buttons.length) out.push(`Buttons and links: ${Array.from(new Set(buttons)).slice(0, 45).join(" | ")}`);
  const fields = Array.from(scope.querySelectorAll("input, select, textarea")).filter((f) => visible(f) && (f as HTMLInputElement).type !== "hidden").map((f) => {
    const i = f as HTMLInputElement, sel = f as HTMLSelectElement;
    const val = f.tagName === "SELECT" ? sel.selectedOptions[0]?.textContent ?? "" : i.type === "checkbox" ? (i.checked ? "checked" : "unchecked") : i.value;
    return `${labelOf(f) || "(unlabelled)"} [${f.tagName === "SELECT" ? "dropdown" : i.type || "text"}] = ${val}`;
  });
  if (fields.length) out.push(`Fields: ${fields.slice(0, 30).join(" | ")}`);
  return out.join("\n\n");
}

function findClickable(text: string, near?: string): Element | null {
  const want = norm(text);
  const roots: Element[] = near
    ? Array.from(document.querySelectorAll("tr, li, article, [data-row], .rounded-xl, .rounded-lg")).filter((r) => visible(r) && norm(textOf(r)).includes(norm(near))).sort((a, b) => textOf(a).length - textOf(b).length)
    : [document.body];
  const dialogs = Array.from(document.querySelectorAll('[role="dialog"]')).filter(visible);
  const scopes = near ? roots.slice(0, 4) : dialogs.length ? [dialogs[dialogs.length - 1], document.body] : [document.body];
  for (const scope of scopes) {
    const all = Array.from(scope.querySelectorAll("button, a[href], [role=tab], [role=button], summary, label, input[type=submit], input[type=checkbox]")).filter(visible);
    const names = (el: Element) => [norm(textOf(el)), norm(englishAttr(el, "aria-label")), norm(englishAttr(el, "title"))].filter(Boolean);
    const exact = all.find((el) => names(el).includes(want));
    if (exact) return exact;
    const part = all.filter((el) => names(el).some((n) => n.includes(want) || (n.length > 2 && want.includes(n))));
    if (part.length) return part.sort((a, b) => textOf(a).length - textOf(b).length)[0];
  }
  return null;
}

const setNative = (el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string) => {
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
};

function findField(name: string): HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null {
  const want = norm(name);
  const dialogs = Array.from(document.querySelectorAll('[role="dialog"]')).filter(visible);
  const scope: ParentNode = dialogs.length ? dialogs[dialogs.length - 1] : document;
  const all = Array.from(scope.querySelectorAll<HTMLInputElement>("input, select, textarea")).filter((f) => visible(f) && f.type !== "hidden");
  const label = (f: Element) => norm(labelOf(f));
  return all.find((f) => label(f) === want) ?? all.find((f) => label(f).includes(want)) ?? all.find((f) => want.includes(label(f)) && label(f).length > 2) ?? null;
}

export function makeTools(me: Me, go: (path: string) => void, qcRefresh: () => void) {
  const draft = { current: null as unknown };
  const screens = MODULES.flatMap((m) => m.screens.filter((s) => me.access.includes(screenKey(m, s))).map((s) => ({ path: `${m.key}/${s.key}`, label: s.label, module: m.label })));

  return {
    navigate: async ({ screen }: { screen: string }) => {
      const w = norm(screen.replace(/^\//, "").replace(/[/_-]/g, " "));
      if (["home", "dashboard", "main", ""].includes(w)) { go("/"); await settle(); return "Opened the home page.\n\n" + readScreen(); }
      const hit = screens.find((s) => norm(s.path.replace("/", " ")) === w || norm(s.label) === w)
        ?? screens.find((s) => norm(s.label).includes(w) || w.includes(norm(s.label)) || norm(`${s.module} ${s.label}`).includes(w));
      if (!hit) return `This person cannot open "${screen}". Screens they can open: ${screens.map((s) => `${s.path} (${s.label})`).join("; ")}`;
      go(`/${hit.path}`);
      await settle();
      return `Opened ${hit.label}.\n\n${readScreen()}`;
    },
    read_screen: async () => { await settle(4000); return readScreen(); },
    click: async ({ text, near }: { text: string; near?: string }) => {
      const el = findClickable(text, near);
      if (!el) return `I could not find a button or link called "${text}"${near ? ` near "${near}"` : ""} on this screen. Read the screen to see what is available.`;
      flash(el);
      await sleep(350);
      (el as HTMLElement).click();
      await sleep(600);
      await settle(6000);
      qcRefresh();
      return `Clicked "${text}".\n\n${readScreen()}`;
    },
    fill: async ({ field, value }: { field: string; value: string }) => {
      const el = findField(field);
      if (!el) return `I could not find a field called "${field}" on this screen. Read the screen to see the fields.`;
      flash(el);
      if (el instanceof HTMLSelectElement) {
        const want = norm(value);
        const opts = Array.from(el.options);
        const o = opts.find((x) => norm(englishText(x.firstChild ?? x)) === want || norm(x.value) === want) ?? opts.find((x) => norm(x.textContent ?? "").includes(want) || norm(englishText(x.firstChild ?? x)).includes(want));
        if (!o) return `"${value}" is not an option of "${field}". Options: ${opts.slice(0, 25).map((x) => x.textContent).join(", ")}`;
        setNative(el, o.value);
        return `Set "${field}" to "${o.textContent}".`;
      }
      if (el instanceof HTMLInputElement && el.type === "checkbox") { const on = /^(yes|true|on|checked|1)$/i.test(value.trim()); if (el.checked !== on) el.click(); return `${on ? "Ticked" : "Cleared"} "${field}".`; }
      setNative(el, value);
      await sleep(200);
      // A search box inside a long dropdown narrows the list; nothing else to do
      return `Typed "${value}" into "${field}".`;
    },
    set_period: async ({ period, from, to }: { period: string; from?: string; to?: string }) => {
      setRange({ preset: period as Preset, from, to });
      const r = resolve({ preset: period as Preset, from: from ?? "", to: to ?? "" });
      await sleep(400);
      return `The period is now ${r.label}: ${r.from} to ${r.to} (${r.days} days).`;
    },
    ask_assistant: async ({ text }: { text: string }) => {
      const r = await api<any>("POST", "/api/assistant", { text, lang: /[\u0900-\u097f]/.test(text) ? "hi" : "en", draft: draft.current });
      draft.current = r.draft ?? null;
      if (r.created) qcRefresh();
      const links = r.links?.length ? `\nLinks: ${r.links.map((l: any) => `${l.label} (${l.href})`).join(", ")}` : "";
      const next = r.draft ? "\n(The helper is waiting for an answer or a yes. Ask the person, then pass their answer back with ask_assistant.)" : "";
      return `${r.say}${links}${next}`;
    },
    set_language: async ({ language }: { language: string }) => { setLang(language === "hi" ? "hi" : "en"); return `Screens are now in ${language === "hi" ? "Hindi" : "English"}.`; },
  };
}
