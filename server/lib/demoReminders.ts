import { storage } from "../storage.js";
import { personName } from "./notify.js";

const IST = "Asia/Kolkata";
const at = (d: Date) => new Intl.DateTimeFormat("en-IN", { timeZone: IST, hour: "numeric", minute: "2-digit", hour12: true }).format(d);

/**
 * Reminds the salesperson (and whoever gives the demo) an hour before, fifteen minutes before, and at the time of a booked demo.
 * Safe to run any number of times: a reminder is claimed in the database first, so it is sent once even after a restart.
 */
export async function sendDemoReminders(now = new Date()): Promise<number> {
  const leads = await storage.getDemoReminderCandidates(now);
  let sent = 0;
  for (const l of leads) {
    if (!l.demoAt) continue;
    const minutes = (l.demoAt.getTime() - now.getTime()) / 60_000;
    const stage = minutes <= 0 ? 3 : minutes <= 15 ? 2 : minutes <= 60 ? 1 : 0;
    if (stage === 0 || !(await storage.claimDemoReminder(l.id, stage))) continue;
    const when = at(l.demoAt);
    const host = l.demoByName || "the demo giver";
    const text = {
      1: { owner: [`Demo in 1 hour: ${l.name}`, `${host} will give the demo at ${when}. Call ${l.name} now and confirm they are ready.`], host: [`Demo in 1 hour: ${l.name}`, `You have a demo with ${l.name} at ${when}. ${l.ownerName || "The salesperson"} is confirming with them.`] },
      2: { owner: [`Demo in 15 minutes: ${l.name}`, `At ${when}. Make sure ${l.name} is ready and has the link or address.`], host: [`Demo in 15 minutes: ${l.name}`, `At ${when}. Get ready.`] },
      3: { owner: [`Demo time: ${l.name}`, `The demo was set for ${when}. When it is over, log what happened and the next follow-up.`], host: [`Demo time: ${l.name}`, `The demo with ${l.name} is due now (${when}).`] },
    }[stage as 1 | 2 | 3];
    const rows = [
      ...(l.ownerId ? [{ userId: l.ownerId, ...text.owner }] : []),
      ...(l.demoById && l.demoById !== l.ownerId ? [{ userId: l.demoById, ...text.host }] : []),
    ].map((r: any) => ({ userId: r.userId, type: "demo_reminder", entityType: "sales_lead", entityId: l.id, link: `/desk?lead=${l.id}`, title: r[0], message: r[1] }));
    if (rows.length) { await storage.createNotifications(rows as any); sent += rows.length; }
  }
  return sent;
}

export function startDemoReminders() {
  const tick = async () => { try { const n = await sendDemoReminders(); if (n) console.log(`Demo reminders: sent ${n}`); } catch (e) { console.error("Demo reminders failed", e); } };
  setInterval(tick, 60_000).unref();
  void tick();
}
