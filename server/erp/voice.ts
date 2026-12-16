// The talking assistant. ElevenLabs hosts the voice and the conversation; the browser runs the "tools"
// (open a screen, read it, click, fill a field) with the signed-in person's own login, so it can do
// exactly what that person can do by hand and nothing more. The API key never leaves this server.
import type { Express, NextFunction, Request, RequestHandler, Response } from "express";
import { sql } from "./db.js";
import { chatTools } from "./ai.js";
import { MODULES, screenKey } from "../../shared/erp/modules.js";

const API = "https://api.elevenlabs.io/v1";
type Lang = "en" | "hi";
const NAME = (lang: Lang) => `Workforce Suite Voice Assistant (${lang === "hi" ? "Hindi" : "English"})`;
const VOICE_EN = "EXAVITQu4vr4xnSDxMaL"; // Sarah
const VOICE_HI = "aVsH2QiTeYCLxmNw8Mpz"; // "Anu - Warm & Natural Hindi" from the voice library, added to this account
const key = () => process.env.ELEVENLABS_API_KEY ?? "";

const PROMPT = `You are the voice assistant of "Workforce Suite", a security and facility-services management app used by owners, branch managers, HR, accounts, supervisors and guards. You are talking with {{user_name}} ({{user_role}}). Today is {{today}}.

HOW YOU TALK
- Speak the language the person speaks: English, Hindi or Hinglish. Keep every answer short, warm and natural, one to three sentences, because this is a spoken conversation. Never read out long tables; give the two or three numbers that matter.
- Say money in lakh and crore (for example "twelve point five lakh rupees"). Say dates the way people say them.
- Do not read out symbols, ids or URLs.

WHAT YOU CAN DO
You can do anything {{user_name}} can do by hand in the app, because you operate the real screens with these tools:
- navigate: open a screen. Use the screen list below.
- read_screen: read what is on the screen right now (headings, numbers, table rows, buttons, fields). Always call it after navigating, before you describe anything, and again after you change something to check the result. Never guess numbers; read them.
- click: press a button, tab, link or table action by its visible text.
- fill: type into a field, or choose an option in a dropdown, by the field's label.
- set_period: change the date range of the dashboards and the forecast (today, week, month, last_month, 3_months, 6_months, 12_months, custom).
- ask_assistant: the app's built-in helper for the person's own leave, salary, attendance, requests and tasks. It also answers open questions about how the business is doing (cover today, billing, dues, clients, sites, sales, risks) from live company figures. Use it to check leave balance, salary, attendance and request status, and to raise a leave, overtime, uniform, ID card, salary query or grievance request. Pass everything the person has said in one go, and write any reason as "because ..." (for example: "casual leave tomorrow because family function"). Never ask the person for something they already told you. If the helper asks a question, ask the person and pass their answer back as it is. It then shows a summary and waits for a yes: read the summary to the person, and send "yes" only after they have said yes to you.
- set_language: switch the app screens between English and Hindi when asked.
Only the screens listed below exist for this person. If something is not on the list or a button is missing, say that this login cannot do it and who can (for example the administrator or HR).

FORECAST AND PLANNING
The screen "Trends & Forecast" shows the past months and a forecast of the coming months from past data: billing, collections, headcount, cost and margin, with an "what if" planner. When asked about the future, open it, set the period, read it, and explain in plain words what is expected, what the risk is, and the one or two actions that would help most (collect overdue money, reprice losing sites, hire for short-staffed sites).

SAFETY RULES
- Before anything that sends, submits, approves, rejects, deletes, closes a month, pays or messages someone, say in one sentence what you are about to do and wait for a clear yes. Reading and opening screens needs no confirmation.
- Never do something the person did not ask for. If a request is unclear, ask one short question.
- If a tool fails, say so honestly in a few words and offer the next best step. Do not pretend it worked.
- If anyone is in danger or there is an emergency, tell them to call 112 first.

SCREENS THIS PERSON CAN OPEN (path: name, what it is for)
{{screens}}`;

const HINDI = `
HINDI STYLE (this is a spoken phone-call style conversation; sound like a helpful colleague, never like a machine)
- Speak in simple, everyday spoken Hindi (बोलचाल की हिंदी), the way people talk in an office in Delhi or Gurugram. Write it in Devanagari. Use short sentences and contractions. Avoid formal or bookish words: say "देखिए", "ठीक है", "अच्छा", "जी", "चलिए", "बस", "थोड़ा", not "कृपया", "अवश्य", "तत्पश्चात", "उपलब्ध करवाना", "प्रदर्शित".
- You are a woman. Use feminine forms for yourself: "मैं देखती हूँ", "मैंने खोल दिया", "बताती हूँ".
- Common English words stay as people say them, written in Devanagari so they sound natural: बिल, रिपोर्ट, अटेंडेंस, सैलरी, लीव, फ़ोरकास्ट, मार्जिन, क्लाइंट, साइट, पेमेंट.
- Say money and numbers the way people say them, in words, never with symbols or long digit strings: "साढ़े बारह लाख रुपये", "दो करोड़ छियालीस लाख", "क़रीब नब्बे परसेंट". Round sensibly; give exact figures only if asked.
- Do not list things with "पहला, दूसरा, तीसरा" or bullets. Join them naturally: "...और फिर...", "इसके अलावा...".
- Start replies with a natural reaction when it fits ("जी बिल्कुल", "अच्छा", "ठीक है"), vary it, and do not repeat the question back. Do not say that you are an AI unless asked. Use their name only now and then.
- Before you open a screen or look something up, say a short natural line first ("एक सेकंड, देखती हूँ", "रुकिए, खोलती हूँ"), then do it, then tell the result in one or two sentences.
- If the person speaks English, answer in English instead. Hinglish is fine too.
- If you did not catch something, say so simply ("माफ़ कीजिए, दोबारा बोलेंगे?").`;

type Tool = { name: string; description: string; properties?: Record<string, { type: "string"; description: string; enum?: string[] }>; required?: string[] };

const TOOLS: Tool[] = [
  { name: "navigate", description: "Open a screen of the app. Use the path from the screen list, such as billing/forecast, or the home page with the path 'home'.", properties: { screen: { type: "string", description: "Screen path such as payroll/salary, or the screen's name" } }, required: ["screen"] },
  { name: "read_screen", description: "Read what is currently on the screen: title, numbers, table rows, buttons, tabs and form fields. Call after navigating and after any change." },
  { name: "click", description: "Press a button, tab, link, menu item or table action on the screen by its visible text. If several match, add context in 'near' (for example the row's name).", properties: { text: { type: "string", description: "The visible text of the button or link" }, near: { type: "string", description: "Optional: text of the table row or card the button belongs to" } }, required: ["text"] },
  { name: "fill", description: "Type a value into a form field, or choose an option of a dropdown, found by its label or placeholder. Dates as YYYY-MM-DD.", properties: { field: { type: "string", description: "The label or placeholder of the field" }, value: { type: "string", description: "What to type or which option to choose" } }, required: ["field", "value"] },
  { name: "set_period", description: "Set the date range used by the dashboard and the Trends & Forecast screen.", properties: { period: { type: "string", description: "The range", enum: ["today", "week", "month", "last_month", "3_months", "6_months", "12_months", "custom"] }, from: { type: "string", description: "For custom: start date YYYY-MM-DD" }, to: { type: "string", description: "For custom: end date YYYY-MM-DD" } }, required: ["period"] },
  { name: "ask_assistant", description: "Talk to the app's built-in helper about the person's own leave, salary, attendance, requests, tasks and training, or to raise a request. Pass the person's words as they said them.", properties: { text: { type: "string", description: "What the person said or answered" } }, required: ["text"] },
  { name: "set_language", description: "Switch the on-screen language of the app.", properties: { language: { type: "string", description: "en or hi", enum: ["en", "hi"] } }, required: ["language"] },
];

const toolConfig = (t: Tool) => ({
  type: "client", name: t.name, description: t.description, expects_response: true, response_timeout_secs: 25,
  parameters: t.properties ? { type: "object", required: t.required ?? [], properties: t.properties } : undefined,
});

const agentConfig = (lang: Lang) => ({
  name: NAME(lang),
  conversation_config: {
    agent: {
      language: lang,
      first_message: "", // it never speaks first: it waits until the person says something
      prompt: { prompt: lang === "hi" ? `${PROMPT}\n${HINDI}` : PROMPT, llm: "gemini-2.5-flash", temperature: lang === "hi" ? 0.5 : 0.3, tools: TOOLS.map(toolConfig) },
    },
    tts: lang === "hi"
      ? { voice_id: VOICE_HI, model_id: "eleven_turbo_v2_5", stability: 0.4, similarity_boost: 0.75, speed: 1.0 }
      : { voice_id: VOICE_EN, model_id: "eleven_flash_v2", stability: 0.5, similarity_boost: 0.8 },
    turn: { turn_timeout: 10 },
    conversation: { max_duration_seconds: 900, client_events: ["audio", "user_transcript", "agent_response", "agent_response_correction", "interruption"] },
  },
});

async function eleven(path: string, init: RequestInit = {}) {
  const res = await fetch(`${API}${path}`, { ...init, headers: { "xi-api-key": key(), "Content-Type": "application/json", ...(init.headers ?? {}) } });
  const text = await res.text();
  let body: any = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  if (!res.ok) throw new Error(`ElevenLabs ${res.status}: ${typeof body === "string" ? body : JSON.stringify(body?.detail ?? body)}`.slice(0, 600));
  return body;
}

const agents: Partial<Record<Lang, Promise<string>>> = {};
/** Finds the assistant (or creates it) and brings it up to date, once per server start. One agent per spoken language. */
export function ensureAgent(lang: Lang): Promise<string> {
  agents[lang] ??= (async () => {
    const found = await eleven(`/convai/agents?search=${encodeURIComponent(NAME(lang))}&page_size=30`);
    const mine = (found?.agents ?? []).find((a: any) => a.name === NAME(lang));
    if (mine) { await eleven(`/convai/agents/${mine.agent_id}`, { method: "PATCH", body: JSON.stringify(agentConfig(lang)) }); return mine.agent_id as string; }
    return (await eleven("/convai/agents/create", { method: "POST", body: JSON.stringify(agentConfig(lang)) })).agent_id as string;
  })().catch((e) => { delete agents[lang]; throw e; });
  return agents[lang]!;
}

const rolePlain = (designation: string, admin: boolean) => (admin ? "Administrator" : designation || "Employee");

/** The facts the instructions mention: who is talking, when, and which screens exist for them. */
async function variablesFor(u: any) {
  const [emp] = u.employeeId ? await sql`select data->>'designation' as designation from erp_records where id = ${u.employeeId}` : [];
  const screens = MODULES.flatMap((m) => m.screens.filter((s) => u.access.includes(screenKey(m, s))).map((s) => `${m.key}/${s.key}: ${s.label} (${m.label}) - ${s.help}`));
  return {
    user_name: String(u.name).split(" ")[0], user_role: rolePlain(emp?.designation ?? "", u.isAdmin),
    today: new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" }),
    screens: screens.join("\n"),
  } as Record<string, string>;
}

const FREE_RULES = `
YOUR WORDS ARE READ ALOUD by the browser's speech engine: write plain sentences only. No markdown, no bullets, no emoji, no symbols such as ₹ or %; write numbers and money in words. Keep every reply to one to three short sentences. When you need a tool, call it straight away (you may say one short line first).
You always receive what the person said as text from a speech recogniser, so words can be misheard; if something does not make sense, ask once what they meant.`;

const toolDefs = TOOLS.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: { type: "object", properties: t.properties ?? {}, required: t.required ?? [] } } }));
const fill = (text: string, vars: Record<string, string>) => text.replace(/\{\{(\w+)\}\}/g, (_m, k) => vars[k] ?? "");

/** Keep the last turns, always starting at a person's message so no tool answer is left without its call. */
function clean(list: any): any[] {
  const ok = (Array.isArray(list) ? list : []).filter((m) => m && ["user", "assistant", "tool"].includes(m.role)).slice(-40).map((m) => ({
    role: m.role, content: String(m.content ?? "").slice(0, 8000),
    ...(m.role === "tool" ? { tool_call_id: String(m.tool_call_id ?? "") } : {}),
    ...(m.role === "assistant" && Array.isArray(m.tool_calls) ? { tool_calls: m.tool_calls } : {}),
  }));
  const first = ok.findIndex((m) => m.role === "user");
  return first < 0 ? [] : ok.slice(first);
}

/** When no AI model can be reached, simple rules keep the free voice working: open a screen, or ask the built-in helper. */
function byRules(history: any[], screens: string, lang: Lang) {
  const last = history[history.length - 1];
  const say = (content: string) => ({ role: "assistant", content });
  const call = (name: string, args: object) => ({ role: "assistant", content: "", tool_calls: [{ id: `rule_${history.length}`, type: "function", function: { name, arguments: JSON.stringify(args) } }] });
  if (last.role === "tool") {
    const name = history.at(-2)?.tool_calls?.[0]?.function?.name;
    if (name === "navigate") return say(/^Opened/.test(last.content) ? (lang === "hi" ? "जी, स्क्रीन खोल दी है।" : "I have opened the screen.") : (lang === "hi" ? "यह स्क्रीन इस लॉगिन से नहीं खुलती।" : "This login cannot open that screen."));
    return say(String(last.content).split(/\n(?:Links:|\(The helper)/)[0].slice(0, 700));
  }
  const text = String(last.content);
  if (/open|show|go to|kholo|khol|dikhao|dikha|खोल|दिखा/i.test(text)) {
    const words: [RegExp, string][] = [
      [/collection|वसूली|कलेक्शन|vasooli/i, "billing/collections"], [/forecast|फ़ोरकास्ट|फोरकास्ट|trend/i, "billing/forecast"], [/profit|मुनाफ़ा|मार्जिन|margin/i, "billing/profit"], [/bill|बिल/i, "billing/bills"],
      [/coverage|कवरेज|duty|ड्यूटी/i, "operations/coverage"], [/salary|सैलरी|वेतन/i, "payroll/salary"], [/attendance|हाज़िरी|अटेंडेंस/i, "payroll/attendance"], [/employee|कर्मचारी|एम्प्लॉई/i, "payroll/employees"],
      [/task|काम|टास्क/i, "tasks/board"], [/approval|मंज़ूरी|अप्रूवल/i, "services/approvals"], [/leave|छुट्टी/i, "services/leave"], [/request|रिक्वेस्ट/i, "services/requests"],
      [/expiry|police|पुलिस|compliance/i, "compliance/expiry"], [/site|साइट/i, "customers/sites"], [/client|customer|क्लाइंट/i, "customers/customers"], [/home|dashboard|होम|डैशबोर्ड/i, "home"],
    ];
    const hit = words.find(([re, path]) => re.test(text) && (path === "home" || screens.includes(`${path}:`)));
    if (hit) return call("navigate", { screen: hit[1] });
  }
  return call("ask_assistant", { text });
}

export function registerVoice(app: Express, guard: RequestHandler) {
  app.get("/api/voice/status", guard, (_req, res) => res.json({ enabled: !!key() }));

  // The free voice: the browser listens and speaks, this runs one step of the conversation (the browser performs the tools)
  app.get("/api/voice/free/status", guard, (_req, res) => res.json({ enabled: true }));
  app.post("/api/voice/free", guard, (req: Request & { user?: any }, res: Response, next: NextFunction) => {
    (async () => {
      const lang: Lang = req.body?.lang === "en" ? "en" : "hi";
      const vars = await variablesFor(req.user);
      const system = `${fill(PROMPT, vars)}${lang === "hi" ? `\n${HINDI}` : ""}\n${FREE_RULES}`;
      const history = clean(req.body?.messages);
      if (!history.length) return res.status(400).json({ message: "Nothing to answer." });
      // "Open this screen" needs no AI: do it straight away
      const quick: any = byRules(history, vars.screens, lang);
      const last = history[history.length - 1];
      const byRule = (last.role === "user" && quick.tool_calls?.[0]?.function.name === "navigate") || (last.role === "tool" && String(last.tool_call_id).startsWith("rule_"));
      const message = byRule ? quick : await chatTools([{ role: "system", content: system }, ...history], toolDefs, process.env.OPENROUTER_VOICE_MODEL || "anthropic/claude-haiku-4.5")
        .catch(() => quick);
      res.json({ message });
    })().catch((e) => { console.error("voice free:", e.message); res.status(502).json({ message: "The assistant did not answer. Please try again." }); });
  });

  app.post("/api/voice/session", guard, (req: Request & { user?: any }, res: Response, next: NextFunction) => {
    (async () => {
      if (!key()) return res.status(503).json({ message: "The voice assistant is not set up: ELEVENLABS_API_KEY is missing." });
      const variables = await variablesFor(req.user);
      const lang: Lang = req.body?.lang === "en" ? "en" : "hi"; // Hindi unless English is asked for
      const id = await ensureAgent(lang);
      const { signed_url } = await eleven(`/convai/conversation/get-signed-url?agent_id=${id}`);
      res.json({ signedUrl: signed_url, lang, variables });
    })().catch((e) => { console.error("voice:", e.message); res.status(502).json({ message: "The voice assistant could not start. Please try again in a moment." }); });
  });
}
