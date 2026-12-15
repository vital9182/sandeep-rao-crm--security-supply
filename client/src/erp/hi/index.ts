// The Hindi dictionary, the sentence patterns for texts that carry numbers, and the function that turns English into Hindi.
import { A } from "./a";
import { B } from "./b";
import { C } from "./c";
import { D } from "./d";
import { E } from "./e";

const DICT: Record<string, string> = { ...A, ...B, ...C, ...D, ...E };
const LOWER = new Map(Object.entries(DICT).map(([k, v]) => [k.toLowerCase(), v]));

const MONTHS: Record<string, string> = { Jan: "जनवरी", Feb: "फ़रवरी", Mar: "मार्च", Apr: "अप्रैल", May: "मई", Jun: "जून", Jul: "जुलाई", Aug: "अगस्त", Sep: "सितंबर", Sept: "सितंबर", Oct: "अक्टूबर", Nov: "नवंबर", Dec: "दिसंबर" };
const MONTH_RE = new RegExp(`\\b(${Object.keys(MONTHS).sort((a, b) => b.length - a.length).join("|")})\\b(?=\\s+\\d{4}|\\)|\\s*$)`, "g");

type Rule = [RegExp, (m: RegExpExecArray) => string];
const w = (s: string) => tr(s);

const RULES: Rule[] = [
  [/^· (\d+) not marked$/, (m) => `· ${m[1]} अभी दर्ज नहीं`],
  [/^([+-]?\d+) pts$/, (m) => `${m[1]} अंक`],
  [/^Notifications( \(F8\)|: \d+)?$/, (m) => `सूचनाएँ${m[1] ?? ""}`],
  [/^([+-]?[\d.]+%) against the period before$/, (m) => `पिछली अवधि के मुक़ाबले ${m[1]}`],
  [/^Showing (.+) · (\d+) days?$/, (m) => `दिखा रहे हैं: ${m[1].replace(" to ", " से ")} · ${m[2]} दिन`],
  [/^(\d+) joined · (\d+) left in this period$/, (m) => `${m[1]} शामिल हुए · ${m[2]} गए, इस अवधि में`],
  [/^(\d+) joined$/, (m) => `${m[1]} शामिल हुए`],
  [/^(\d+) left( in this period)?$/, (m) => `${m[1]} गए${m[2] ? ", इस अवधि में" : ""}`],
  [/^about (.+) cash expected$/, (m) => `लगभग ${m[1]} नकदी अपेक्षित`],
  [/^(.+) over 60 days$/, (m) => `${m[1]} 60 दिन से ऊपर`],
  [/^Billing, next (\d+) months$/, (m) => `बिलिंग, अगले ${m[1]} महीने`],
  [/^Staff cost, next (\d+) months$/, (m) => `स्टाफ़ खर्च, अगले ${m[1]} महीने`],
  [/^(.+) against doing nothing$/, (m) => `कुछ न करने के मुक़ाबले ${m[1]}`],
  [/^(.+) more than doing nothing$/, (m) => `कुछ न करने से ${m[1]} ज़्यादा`],
  [/^(.+) · (.+) more than doing nothing$/, (m) => `${m[1]} · कुछ न करने से ${m[2]} ज़्यादा`],
  [/^You need to raise rates by about ([\d.]+)% \(all else as chosen above\)\.$/, (m) => `आपको दरें लगभग ${m[1]}% बढ़ानी होंगी (बाकी सब ऊपर चुने अनुसार)।`],
  [/^Already there: with these choices the margin is above (\d+)%\.$/, (m) => `लक्ष्य पहले से पूरा: इन विकल्पों के साथ मार्जिन ${m[1]}% से ऊपर है।`],
  [/^Billing before GST\. Grey is what was billed in the last (\d+) fully billed months;[\s\S]* ([A-Za-z]+ \d{4}) is the latest month in which every site was billed;[\s\S]*$/, (m) => `GST से पहले की बिलिंग। स्लेटी रेखा पिछले ${m[1]} पूरी तरह बिल किए महीनों की है; धराशायी रेखा उसी रुझान को आगे ले जाती है, और छायांकित पट्टी वह सीमा है जिसमें इसके रहने की संभावना है। ${fixTokens(m[2])} वह आख़िरी महीना है जिसमें हर साइट का बिल बना; उसके बाद के महीनों के बिल अभी बन रहे हैं।`],
  [/^Staff cost is people × what one person cost last month[\s\S]*the last fully billed month, ([A-Za-z]+ \d{4}), is worked out[\s\S]*$/, (m) => `स्टाफ़ खर्च = लोग × एक व्यक्ति पर पिछले महीने का खर्च, जिसमें नियोक्ता का PF, ESIC और LWF शामिल है (आख़िरी पूरी तरह बिल हुए महीने, ${fixTokens(m[1])}, का खर्च असली उपस्थिति और वेतन से निकाला गया है)। अपेक्षित नकदी इस आधार पर है कि ग्राहक अब तक कैसे भुगतान करते आए हैं। यह पिछले आँकड़ों से लगाया अनुमान है, वादा नहीं: नए अनुबंध, खोए ग्राहक और वेतन में बदलाव इसमें शामिल नहीं हैं। उन्हें नीचे आज़माएँ।`],
  [/^Method: a straight-line trend through the last (\d+) fully billed months[\s\S]*Collections: (\d+) days on average, (\d+)% paid\.$/, (m) => `तरीका: पिछले ${m[1]} पूरी तरह बिल हुए महीनों के बीच से सीधी रेखा का रुझान, सामान्य उतार-चढ़ाव एक सीमा के रूप में दिखाए गए हैं। वसूली: औसतन ${m[2]} दिन, ${m[3]}% भुगतान हुआ।`],
  [/^Billing has (grown|fallen) about ([\d.]+)% a month over the last (\d+) months \((.+) to (.+)\)\. If that carries on you will bill about (.+) in (.+) and (.+) by (.+)\.$/, (m) => `पिछले ${m[3]} महीनों में बिलिंग हर महीने लगभग ${m[2]}% ${m[1] === "grown" ? "बढ़ी" : "घटी"} है (${m[4]} से ${m[5]})। यही चलता रहा तो ${fixTokens(m[7])} में लगभग ${m[6]} और ${fixTokens(m[9])} तक ${m[8]} का बिल बनेगा।`],
  [/^One person costs you about (.+) a month and brings in about (.+)\. With headcount going from (.+) to (.+), the margin is expected at ([\d.]+)% by (.+) \(about ([\d.-]+)% now\)\.$/, (m) => `एक व्यक्ति पर आपका महीने का खर्च लगभग ${m[1]} है और वह लगभग ${m[2]} लाता है। कर्मचारी संख्या ${m[3]} से ${m[4]} होने पर ${fixTokens(m[6])} तक मार्जिन ${m[5]}% रहने की उम्मीद है (अभी लगभग ${m[7]}%)।`],
  [/^Clients pay in about (\d+) days on average and (\d+)% of older bills are paid\. (.+) is overdue today \((.+) over 60 days\)\. Collecting it is the quickest way to improve cash\.$/, (m) => `ग्राहक औसतन लगभग ${m[1]} दिन में भुगतान करते हैं और पुराने बिलों का ${m[2]}% चुका है। आज ${m[3]} बकाया है (${m[4]} 60 दिन से ऊपर)। इसे वसूलना नकदी सुधारने का सबसे तेज़ तरीका है।`],
  [/^(\d+) site\(s\) are short-staffed today \((\d+)% cover\)\. Fill these gaps.*$/, (m) => `आज ${m[1]} साइटों पर स्टाफ़ कम है (${m[2]}% कवरेज)। और भर्ती से पहले ये कमी भरें: आप शिफ़्ट का पैसा दे रहे हैं पर सेवा नहीं दे पा रहे।`],
  [/^(\d+) site\(s\) lose money and (\d+) earn under 10% in (.+)\. Re-pricing these.*$/, (m) => `${fixTokens(m[3])} में ${m[1]} साइटें घाटे में हैं और ${m[2]} में 10% से कम कमाई है। नवीनीकरण पर इनकी दरें बदलने से बिना नए ग्राहक के मार्जिन सुधरता है।`],
  [/^Hello, (.+)$/, (m) => `नमस्ते, ${m[1]}`],
  [/^(\d+) request\(s\) waiting for your approval$/, (m) => `${m[1]} अनुरोध आपकी मंज़ूरी के इंतज़ार में`],
  [/^(\d+) task\(s\) sent to you, waiting to be accepted$/, (m) => `आपको भेजे गए ${m[1]} कार्य स्वीकार होने के इंतज़ार में`],
  [/^(\d+) mandatory training\(s\) to finish$/, (m) => `${m[1]} अनिवार्य ट्रेनिंग पूरी करनी है`],
  [/^(\d+) candidate\(s\) waiting for approval$/, (m) => `${m[1]} उम्मीदवार मंज़ूरी के इंतज़ार में`],
  [/^(\d+) contract\(s\) expired or expiring within 60 days$/, (m) => `${m[1]} अनुबंध समाप्त हो चुके हैं या 60 दिन में समाप्त होंगे`],
  [/^(\d+) bill\(s\) not yet raised for (.+)$/, (m) => `${w(m[2])} के ${m[1]} बिल अभी बने नहीं`],
  [/^(\d+) new enquiry\(ies\) to follow up$/, (m) => `${m[1]} नई पूछताछ पर फ़ॉलो-अप करना है`],
  [/^(\d+) item\(s\) running low in stock$/, (m) => `${m[1]} सामान का स्टॉक कम हो रहा है`],
  [/^(\d+) of your tasks are past their due time$/, (m) => `आपके ${m[1]} कार्य समय-सीमा पार कर चुके हैं`],
  [/^1 of your tasks are past their due time$/, () => "आपका 1 कार्य समय-सीमा पार कर चुका है"],
  [/^(\d+) days?$/, (m) => `${m[1]} दिन`],
  [/^(\d+) sites$/, (m) => `${m[1]} साइटें`],
  [/^(\d+) hours$/, (m) => `${m[1]} घंटे`],
  [/^(\d+) of (\d+)$/, (m) => `${m[2]} में से ${m[1]}`],
  [/^(\d+) of (\d+) client sites billed$/, (m) => `${m[2]} में से ${m[1]} ग्राहक साइटों का बिल बना`],
  [/^(\d+) of (\d+) present( today)?$/, (m) => `${m[2]} में से ${m[1]} उपस्थित`],
  [/^(\d+)% cover( · (\d+) not marked yet)?$/, (m) => `${m[1]}% कवर${m[3] ? ` · ${m[3]} अभी दर्ज नहीं` : ""}`],
  [/^(\d+)% of the people who should be on duty$/, (m) => `ड्यूटी पर होने चाहिए ऐसे लोगों का ${m[1]}%`],
  [/^(\d+)% of everything due$/, (m) => `कुल बकाया का ${m[1]}%`],
  [/^(\d+) absent · (\d+) on leave$/, (m) => `${m[1]} अनुपस्थित · ${m[2]} छुट्टी पर`],
  [/^(\d+) critical · need (\d+) people$/, (m) => `${m[1]} गंभीर · ${m[2]} लोग चाहिए`],
  [/^Need (\d+)$/, (m) => `${m[1]} चाहिए`],
  [/^(\d+) clients owe you$/, (m) => `${m[1]} ग्राहकों पर आपका बकाया है`],
  [/^(\d+) days late$/, (m) => `${m[1]} दिन देरी`],
  [/^(\d+)d$/, (m) => `${m[1]} दिन`],
  [/^(\d+) losing money · (\d+) under 10% margin$/, (m) => `${m[1]} घाटे में · ${m[2]} में 10% से कम मार्जिन`],
  [/^(.+) left after staff cost$/, (m) => `स्टाफ़ खर्च के बाद ${m[1]} बचे`],
  [/^(.+) on (.+) billed · (\d+) site\(s\) losing$/, (m) => `${m[2]} के बिल पर ${m[1]} · ${m[3]} साइट घाटे में`],
  [/^of (.+) to collect · (.+) over 60 days$/, (m) => `कुल ${m[1]} वसूलना है · ${m[2]} 60 दिन से ऊपर`],
  [/^(\d+) police verifications already expired$/, (m) => `${m[1]} पुलिस सत्यापन पहले ही समाप्त`],
  [/^Present today, (.+)$/, (m) => `आज उपस्थित, ${w(m[1])}`],
  [/^Margin, (.+)$/, (m) => `मार्जिन, ${m[1]}`],
  [/^Billed, (.+)$/, (m) => `बिल किया गया, ${m[1]}`],
  [/^Margin by client, (.+)$/, (m) => `ग्राहक के अनुसार मार्जिन, ${m[1]}`],
  [/^Profitability (.+)$/, (m) => `कमाई ${m[1]}`],
  [/^Your site: (.+)$/, (m) => `आपकी साइट: ${m[1]}`],
  [/^Last entry today: (In|Out) at (.+)$/, (m) => `आज की आख़िरी प्रविष्टि: ${m[1] === "In" ? "चेक इन" : "चेक आउट"}, ${m[2]}`],
  [/^Checked (in|out) at (.+)\.(.*)$/, (m) => `${m[2]} पर चेक ${m[1] === "in" ? "इन" : "आउट"} हुआ।${m[3].trim() ? ` ${w(m[3].trim())}` : ""}`],
  [/^You must be within (\d+) m of the site$/, (m) => `आपको साइट के ${m[1]} मीटर के अंदर होना चाहिए`],
  [/^You are (\d+) m from the site \(allowed (\d+) m\)\.$/, (m) => `आप साइट से ${m[1]} मीटर दूर हैं (अनुमति ${m[2]} मीटर)।`],
  [/^Saved at (.+), but not verified: (.+)\..*$/, (m) => `${m[1]} पर सहेजा गया, पर सत्यापित नहीं: ${w(m[2])}। आपके सुपरवाइज़र जाँचेंगे, उसके बाद आपको उपस्थित दर्ज किया जाएगा।`],
  [/^(\d+) row\(s\) added, (\d+) skipped$/, (m) => `${m[1]} पंक्तियाँ जोड़ी गईं, ${m[2]} छोड़ी गईं`],
  [/^(\d+) added(, (\d+) skipped)?$/, (m) => `${m[1]} जोड़े गए${m[3] ? `, ${m[3]} छोड़े गए` : ""}`],
  [/^Row (\d+): (.+)$/, (m) => `पंक्ति ${m[1]}: ${m[2]}`],
  [/^Reminder sent to (.+) \((.+)\)$/, (m) => `${m[1]} को रिमाइंडर भेजा गया (${m[2]})`],
  [/^(\d+) reminder\(s\) sent\. See Notifications Sent\.$/, (m) => `${m[1]} रिमाइंडर भेजे गए। “भेजी गई सूचनाएँ” देखें।`],
  [/^Salary slip notice sent to (\d+) people \(see Notifications Sent\)$/, (m) => `${m[1]} लोगों को सैलरी स्लिप की सूचना भेजी गई (“भेजी गई सूचनाएँ” देखें)`],
  [/^(\d+) message group\(s\) sent for (\d+) item\(s\)\. See Notifications Sent\.$/, (m) => `${m[2]} मदों के लिए ${m[1]} संदेश समूह भेजे गए। “भेजी गई सूचनाएँ” देखें।`],
  [/^(.+) closed$/, (m) => `${m[1]} बंद किया गया`],
  [/^(.+) reopened$/, (m) => `${m[1]} फिर से खोला गया`],
  [/^Close (.+)\? Its attendance and recoveries will be frozen\.$/, (m) => `${m[1]} बंद करें? इसकी उपस्थिति और वसूलियाँ बदली नहीं जा सकेंगी।`],
  [/^Late by (\d+)h$/, (m) => `${m[1]} घंटे देर`],
  [/^late by (\d+)h$/, (m) => `${m[1]} घंटे देर`],
  [/^Due (.+)$/, (m) => `देय ${m[1]}`],
  [/^In (\d+) days$/, (m) => `${m[1]} दिन में`],
  [/^in (\d+) day\(s\)$/, (m) => `${m[1]} दिन में`],
  [/^Every (Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)$/, (m) => `हर ${w(m[1])}`],
  [/^Day (\d+) of each month$/, (m) => `हर महीने की ${m[1]} तारीख़`],
  [/^Short by (.+)$/, (m) => `${m[1]} कम`],
  [/^Cover (.+)$/, (m) => `कवरेज ${m[1]}`],
  [/^Wages register (.+)$/, (m) => `वेतन रजिस्टर ${m[1]}`],
  [/^Attendance (\d{4}-\d{2})$/, (m) => `उपस्थिति ${m[1]}`],
  [/^Bank payment (.+)$/, (m) => `बैंक भुगतान ${m[1]}`],
  [/^Search (.+)$/, (m) => `खोजें ${w(m[1])}`],
  [/^Showing work of (.+)$/, (m) => `${m[1]} का काम दिखा रहे हैं`],
  [/^(\d+) selected$/, (m) => `${m[1]} चुने गए`],
  [/^(\d+) questions$/, (m) => `${m[1]} प्रश्न`],
  [/^(\d+) change\(s\)$/, (m) => `${m[1]} बदलाव`],
  [/^(\d+) screens?$/, (m) => `${m[1]} स्क्रीन`],
  [/^Self service \+ (\d+) of (\d+) screens$/, (m) => `स्वयं-सेवा + ${m[2]} में से ${m[1]} स्क्रीन`],
  [/^(\d+) item\(s\)$/, (m) => `${m[1]} मद`],
  [/^(\d+) open task\(s\), (\d+) late:$/, (m) => `आपके ${m[1]} खुले कार्य हैं, ${m[2]} देर से:`],
  [/^Type a name or code to search (.+)$/, (m) => `${m[1]} में खोजने के लिए नाम या कोड लिखें`],
  [/^(\d+) sent$/, (m) => `${m[1]} भेजे गए`],
  [/^Showing (\d+)[–-](\d+) of (\d+)$/, (m) => `${m[3]} में से ${m[1]}–${m[2]} दिखा रहे हैं`],
  [/^Page (\d+) of (\d+)$/, (m) => `पेज ${m[1]} / ${m[2]}`],
  [/^(\d+) entr(y|ies) waiting to be sent$/, (m) => `${m[1]} प्रविष्टियाँ भेजे जाने के इंतज़ार में`],
  [/^(\d+) row\(s\) are ready to add\.$/, (m) => `${m[1]} पंक्तियाँ जोड़ने के लिए तैयार हैं।`],
  [/^row\(s\) are ready to add\.$/, () => "पंक्तियाँ जोड़ने के लिए तैयार हैं।"],
  [/^row\(s\) have a problem and will be skipped\.$/, () => "पंक्तियों में समस्या है और वे छोड़ दी जाएँगी।"],
  [/^Add (\d+) (.+)$/, (m) => `${m[1]} ${w(m[2])} जोड़ें`],
  [/^No (.+) yet\.$/, (m) => `अभी कोई ${w(m[1])} नहीं।`],
];

/** English to Hindi. Anything it does not know is returned as it came, so data (names, numbers) is never damaged. */
export function tr(text: string): string {
  const lead = text.match(/^\s*/)![0], trail = text.match(/\s*$/)![0];
  const s = text.trim();
  if (!s) return text;
  const out = translateCore(s);
  return out === s ? text : lead + out + trail;
}

function translateCore(s: string): string {
  const exact = DICT[s] ?? LOWER.get(s.toLowerCase());
  if (exact) return exact;
  for (const [re, f] of RULES) { const m = re.exec(s); if (m) return fixTokens(f(m)); }
  // "Orbit Tech Park · 25 of 31 present": translate each part and keep the rest
  if (s.includes(" · ")) { const parts = s.split(" · "), done = parts.map(translateCore); if (done.some((p, i) => p !== parts[i])) return done.join(" · "); }
  // "Salary slip: Imran" or a trailing colon
  const colon = /^(.+?):\s*(.*)$/.exec(s);
  if (colon && DICT[colon[1]]) return `${DICT[colon[1]]}: ${fixTokens(colon[2])}`;
  return fixTokens(s);
}

/** Month names in dates and lakh / crore in money, wherever they appear. */
function fixTokens(s: string): string {
  return s.replace(MONTH_RE, (m) => MONTHS[m]).replace(/(₹[\d.,]+) Cr\b/g, "$1 करोड़").replace(/(₹[\d.,]+) L\b/g, "$1 लाख");
}
