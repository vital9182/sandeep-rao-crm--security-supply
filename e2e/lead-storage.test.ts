// Tasks on leads at the database level, against a THROWAWAY local database (no server needed):
//   DATABASE_URL=postgres://...@localhost:PORT/crm npx tsx e2e/lead-storage.test.ts
const url = process.env.DATABASE_URL || "";
if (!/^postgres(ql)?:\/\/[^@]*@(localhost|127\.0\.0\.1)[:/]/.test(url)) throw new Error("refused: DATABASE_URL is not a local database");

const { storage } = await import("../server/storage");
const { generateNextOccurrences, generateRecurringStories } = await import("../server/lib/recurring");
const { computeOverview } = await import("../server/lib/overview");
const { recurringTaskInputSchema, insertStorySchema } = await import("../shared/schema");
const { istDate } = await import("../shared/istDate");

let pass = 0; const fails: string[] = [];
const ok = (c: unknown, name: string, extra = "") => { if (c) { pass++; console.log("  ok  ", name); } else { fails.push(name); console.log("  FAIL", name, extra); } };
const throws = async (p: Promise<unknown>) => p.then(() => false, () => true);

const uid = `lead-test-${Date.now()}`;
await storage.createUser({ id: uid, firstName: "Lead", lastName: "Tester", userType: "employee", workPattern: "all" });
const newLead = (name: string) => storage.createLead({ name, stage: "New", industry: "SaaS", ownerId: uid });
const base = { title: "t", dueDate: new Date(Date.now() - 86400000), assignedTo: uid, person: "Lead Tester" };

const lead = await newLead("Acme Prospect");
const other = await storage.createClient({ name: "Other Co", industry: "SaaS" });
const s1 = await storage.createStory(insertStorySchema.parse({ ...base, title: "Send proposal", leadId: lead.id, status: "Review" }));
const clientStory = await storage.createStory({ ...base, title: "Client work", clientId: other.id });
ok(s1.leadId === lead.id && s1.clientId === null, "a story can belong to a lead");
ok(await throws(storage.createStory({ ...base, leadId: lead.id, clientId: other.id })), "database refuses client AND lead");
ok(await throws(storage.createStory({ ...base })), "database refuses neither");
await storage.createComment({ storyId: s1.id, authorId: uid, authorName: "Lead Tester", body: "Drafting @Lead Reader" });
const mentions = await storage.getMentions("someone-else", "Lead Reader", new Date(Date.now() - 86400000));
ok(mentions.some((m) => m.storyId === s1.id && m.leadId === lead.id), "mention carries the lead");

const ov = computeOverview({ users: await storage.getAllUsers(), stories: await storage.getStories(), clients: await storage.getClients(), leads: await storage.getLeads(), comments: await storage.getCommentsSince(new Date(Date.now() - 86400000)), activity: [], period: "today" });
ok(ov.review.find((r) => r.storyId === s1.id)?.client === "Lead: Acme Prospect", "dashboard names the lead");
ok(ov.recentComments.find((c) => c.storyId === s1.id)?.leadId === lead.id, "dashboard comment links to the lead");
ok(ov.people.find((p) => p.id === uid)?.overdue === 2, "overdue lead work counts like client work");

const input = { title: "Daily follow-up", repeat: "daily" as const, assigneeIds: [uid] };
ok(!recurringTaskInputSchema.safeParse(input).success, "repeating task needs a client or lead");
ok(!recurringTaskInputSchema.safeParse({ ...input, leadId: lead.id, clientId: other.id }).success, "repeating task cannot have both");
const rule = await storage.createRecurringTask({ ...recurringTaskInputSchema.parse({ ...input, repeat: "weekly", weekdays: [0, 1, 2, 3, 4, 5, 6], leadId: lead.id }), startDate: istDate() }, uid);
ok(rule.leadId === lead.id && rule.clientId === null, "repeating task on a lead");
await generateNextOccurrences(rule.id);
const copies = async () => (await storage.getStories()).filter((s) => s.recurringTaskId === rule.id);
ok((await copies()).length === 1 && (await copies())[0].leadId === lead.id, "today's copy is on the lead");
await generateRecurringStories();
ok((await copies()).length === 1, "the 12 AM run makes no duplicate");

const converted = await storage.convertLeadToClient(lead.id, { name: "Acme", industry: "SaaS", ownerId: uid });
const moved = await storage.getStory(s1.id);
ok(converted && moved?.clientId === converted.id && moved.leadId === null && moved.status === "Review", "convert: tasks move to the client");
ok((await storage.getCommentsByStory(s1.id)).length === 1, "convert: comments stay");
ok((await storage.listRecurringTasks()).find((t) => t.id === rule.id)?.clientId === converted!.id, "convert: repeating task moves");
ok(!(await storage.getLead(lead.id)), "convert: lead is gone");
ok((await storage.convertLeadToClient(lead.id, { name: "Again", industry: "SaaS" })) === undefined, "converting twice makes no second client");
ok(!(await storage.getClients()).some((c) => c.name === "Again"), "no stray client");

await storage.createSentEmail({ storyId: s1.id, clientId: converted!.id, sentById: uid, subject: "s", body: "b" });
const back = await storage.convertClientToLead(converted!.id, uid);
ok((await storage.getStory(s1.id))?.leadId === back!.id, "back to lead: tasks are kept");
ok((await storage.listRecurringTasks()).find((t) => t.id === rule.id)?.leadId === back!.id, "back to lead: repeating task kept");
ok((await storage.getSentEmailsByStory(s1.id)).length === 1, "back to lead: email history kept");
await generateRecurringStories();
ok((await copies()).length === 1, "no duplicate copy after moving");

await storage.deleteLead(back!.id);
ok(!(await storage.getStory(s1.id)) && (await copies()).length === 0, "deleting a lead removes its tasks");
ok(!(await storage.listRecurringTasks()).some((t) => t.id === rule.id), "and its repeating task");
ok(await storage.getStory(clientStory.id), "client work untouched");

await storage.deleteClient(other.id);
await storage.deleteUser(uid, uid);
console.log(`\n${pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
