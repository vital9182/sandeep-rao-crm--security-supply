import {
  type User, type InsertUser, type UpsertUser, type UpdateUserProfile,
  type Client, type InsertClient, type UpdateClient,
  type Story, type InsertStory, type UpdateStory,
  type Comment, type InsertComment,
  type ActivityLog, type InsertActivityLog,
  type Invoice, type InsertInvoice, type UpdateInvoice,
  type FounderInvestment, type InsertFounderInvestment, type UpdateFounderInvestment,
  type SentEmail, type InsertSentEmail,
  type InternalDocument, type InsertInternalDocument, type UpdateInternalDocument,
  type Lead, type InsertLead, type UpdateLead,
  type LeadComment, type InsertLeadComment,
  type RevenueTarget, type InsertRevenueTarget,
  type ClientCommunication, type InsertClientCommunication,
  type Announcement, type InsertAnnouncement, type UpdateAnnouncement,
  type SalaryRecord, type InsertSalaryRecord, type UpdateSalaryRecord,
  type Incentive, type InsertIncentive, type UpdateIncentive,
  type RecurringTask, type RecurringTaskInput, type EmployeeRequest, type EmployeeRequestInput,
  type Notification, type InsertNotification,
  users, clients, stories, comments, activityLog, invoices, founderInvestments, sentEmails, internalDocuments,
  leads, leadComments, revenueTargets, clientCommunications, announcements, salaryRecords, incentives,
  recurringTasks, recurringSkips, mentionDone, attendanceMarks, employeeRequests, notifications, salesReports, type SalesReport,
  salesLeads, salesLeadActivities, salesLeadImports, type SalesLead, type SalesLeadActivity
} from "../shared/schema.js";
import { db } from "../db/index.js";
import { eq, desc, and, sql, inArray, gte, lt, lte, ne, isNotNull } from "drizzle-orm";

export interface IStorage {
  // Users
  getUser(id: string): Promise<User | undefined>;
  getUserByEmail(email: string): Promise<User | undefined>;
  getAllUsers(): Promise<User[]>;
  createUser(user: InsertUser): Promise<User>;
  upsertUser(user: UpsertUser): Promise<User>;
  upsertUserFromGoogle(user: UpsertUser): Promise<User>;
  updateUserProfile(id: string, data: UpdateUserProfile): Promise<User | undefined>;
  deleteUser(id: string, reassignOwnerTo?: string): Promise<void>;
  
  // Clients
  getClients(): Promise<Client[]>;
  getClient(id: string): Promise<Client | undefined>;
  createClient(client: InsertClient): Promise<Client>;
  updateClient(id: string, client: UpdateClient): Promise<Client | undefined>;
  deleteClient(id: string): Promise<boolean>;
  convertClientToLead(clientId: string, fallbackOwnerId: string): Promise<Lead | undefined>;
  convertLeadToClient(leadId: string, client: InsertClient): Promise<Client | undefined>;
  
  // Stories
  getStories(): Promise<Story[]>;
  getStoriesByClient(clientId: string): Promise<Story[]>;
  getStoriesByLead(leadId: string): Promise<Story[]>;
  getStory(id: string): Promise<Story | undefined>;
  createStory(story: InsertStory): Promise<Story>;
  updateStory(id: string, story: UpdateStory): Promise<Story | undefined>;
  deleteStory(id: string): Promise<boolean>;
  
  // Repeating tasks
  listRecurringTasks(): Promise<RecurringTask[]>;
  createRecurringTask(data: RecurringTaskInput & { startDate: string }, createdBy: string): Promise<RecurringTask>;
  updateRecurringTask(id: string, data: Partial<RecurringTaskInput>): Promise<RecurringTask | undefined>;
  deleteRecurringTask(id: string): Promise<boolean>;
  getOccurrenceKeys(date: string): Promise<Set<string>>;
  addRecurringSkip(ruleId: string, userId: string, date: string, by: string | null): Promise<void>;
  deleteOpenRuleCopies(ruleId: string): Promise<number>;
  makeRuleOneTime(ruleId: string, keepStoryId: string): Promise<{ removed: number }>;
  getComment(id: string): Promise<Comment | undefined>;
  updateCommentBody(id: string, body: string): Promise<Comment | undefined>;
  deleteComment(id: string): Promise<boolean>;
  isMentionedOn(storyId: string, fullName: string): Promise<boolean>;
  getMyLastCommentOn(userId: string, storyIds: string[]): Promise<Map<string, number>>;
  getMentionDone(userId: string, commentIds: string[]): Promise<Set<string>>;
  getSalesReportByStory(storyId: string): Promise<SalesReport | undefined>;
  getDeskLeads(): Promise<SalesLead[]>;
  getDeskLead(id: string): Promise<SalesLead | undefined>;
  findDeskLeadByKey(phoneKey: string): Promise<SalesLead | undefined>;
  createDeskLead(data: typeof salesLeads.$inferInsert): Promise<SalesLead>;
  updateDeskLead(id: string, patch: Partial<typeof salesLeads.$inferInsert>): Promise<SalesLead | undefined>;
  setDeskDemoEvent(leadId: string, eventId: string | null, link: string | null): Promise<void>;
  assignDeskLeads(ids: string[], owner: { id: string | null; name: string | null }, by: { id: string; name: string }): Promise<number>;
  deleteDeskLead(id: string): Promise<boolean>;
  getDeskActivities(leadId: string): Promise<SalesLeadActivity[]>;
  getDeskActivitiesBetween(from: Date, to: Date): Promise<(SalesLeadActivity & { leadName: string })[]>;
  logDeskActivity(leadId: string, act: { userId: string | null; userName: string; kind: string; outcome: string | null; note: string | null; statusAfter: string | null; temperatureAfter: string | null; nextFollowUpAt: Date | null; demoAt: Date | null; nextStep: string | null }, patch: { status: string; temperature: string | null; nextFollowUpAt: Date | null; wonAt?: Date | null; nextStep: string | null; demo?: { at: Date | null; byId: string | null; byName: string | null } }): Promise<{ lead: SalesLead; activity: SalesLeadActivity } | undefined>;
  getDemoReminderCandidates(now: Date): Promise<SalesLead[]>;
  claimDemoReminder(leadId: string, stage: number): Promise<boolean>;
  importDeskLeads(items: { lead: typeof salesLeads.$inferInsert; history: { at: Date; note: string }[] }[], extraNotes: { leadId: string; at: Date; note: string; userName: string }[], record: typeof salesLeadImports.$inferInsert): Promise<{ added: number }>;
  getDeskImports(): Promise<(typeof salesLeadImports.$inferSelect)[]>;
  findSalesReport(userId: string, product: string, reportDate: string): Promise<SalesReport | undefined>;
  saveSalesReport(data: Omit<typeof salesReports.$inferInsert, "id" | "createdAt" | "updatedAt">): Promise<SalesReport>;
  deleteSalesReportByStory(storyId: string): Promise<boolean>;
  getDeskDayActs(userId: string, from: Date, to: Date): Promise<{ leadId: string; kind: string; outcome: string | null; statusAfter: string | null; repeat: boolean }[]>;
  getAgentixReportStory(userId: string, date: string): Promise<Story | undefined>;
  getAttendanceDays(from: string, to: string, userIds?: string[]): Promise<{ days: { userId: string; date: string; stories: number; updated: number }[]; marks: (typeof attendanceMarks.$inferSelect)[] }>;
  setAttendanceMark(userId: string, date: string, mark: 'absent' | 'present' | null, by: { id: string; name: string }): Promise<void>;
  getSalesReports(from: string, to: string): Promise<(SalesReport & { storyTitle: string | null })[]>;
  getSalesPending(from: string, to: string): Promise<{ storyId: string; title: string; userId: string | null; occurrenceDate: string | null; status: string }[]>;
  addMentionDone(userId: string, commentId: string): Promise<void>;
  markMyStoryNotificationsRead(userId: string, storyId: string, types: string[]): Promise<void>;
  getRuleSkipKeys(ruleId: string, fromDate: string): Promise<Set<string>>;
  getUpcomingOccurrencePeople(ruleId: string, fromDate: string): Promise<Set<string>>;
  closePastRepeatingCopies(today: string): Promise<number>;
  getRuleOccurrences(ruleId: string, fromDate: string): Promise<{ assignedTo: string | null; occurrenceDate: string | null; status: string }[]>;
  insertGeneratedStories(rows: InsertStory[]): Promise<number>;

  // Leave / work from home / overtime
  listEmployeeRequests(filter?: { userId?: string }): Promise<EmployeeRequest[]>;
  getEmployeeRequest(id: string): Promise<EmployeeRequest | undefined>;
  createEmployeeRequest(userId: string, data: EmployeeRequestInput): Promise<EmployeeRequest>;
  decideEmployeeRequest(id: string, status: 'approved' | 'rejected', decidedBy: string, note: string | null): Promise<EmployeeRequest | undefined>;
  deleteEmployeeRequest(id: string): Promise<boolean>;

  // Personal notifications
  createNotifications(rows: InsertNotification[]): Promise<void>;
  listNotifications(userId: string, limit?: number): Promise<Notification[]>;
  countUnreadNotifications(userId: string): Promise<number>;
  markNotificationsRead(userId: string, ids?: string[]): Promise<number>;
  markEntityNotificationsRead(entityId: string, types: string[]): Promise<void>;
  deleteEntityNotifications(entityId: string, types: string[]): Promise<void>;

  // Founder overview + mentions
  getCommentsSince(since: Date): Promise<Comment[]>;
  getActivitySince(since: Date): Promise<ActivityLog[]>;
  getMentions(userId: string, fullName: string, since: Date): Promise<{ id: string; storyId: string; storyTitle: string; clientId: string | null; leadId: string | null; authorName: string | null; body: string; createdAt: Date }[]>;

  // Comments
  getCommentsByStory(storyId: string): Promise<Comment[]>;
  createComment(comment: InsertComment): Promise<Comment>;
  
  // Activity Log
  getActivityLog(limit?: number): Promise<ActivityLog[]>;
  getActivityLogByEntities(entityIds: string[], limit?: number): Promise<ActivityLog[]>;
  createActivityLog(log: InsertActivityLog): Promise<ActivityLog>;
  
  // Invoices
  getInvoicesByClient(clientId: string): Promise<Invoice[]>;
  getInvoice(id: string): Promise<Invoice | undefined>;
  createInvoice(invoice: InsertInvoice): Promise<Invoice>;
  updateInvoice(id: string, invoice: UpdateInvoice): Promise<Invoice | undefined>;
  deleteInvoice(id: string): Promise<boolean>;
  recalculateClientRevenue(clientId: string): Promise<void>;
  
  // Founder Investments
  getFounderInvestments(): Promise<FounderInvestment[]>;
  getFounderInvestmentsByUser(userId: string): Promise<FounderInvestment[]>;
  getFounderInvestment(id: string): Promise<FounderInvestment | undefined>;
  createFounderInvestment(investment: InsertFounderInvestment): Promise<FounderInvestment>;
  updateFounderInvestment(id: string, investment: UpdateFounderInvestment): Promise<FounderInvestment | undefined>;
  deleteFounderInvestment(id: string): Promise<boolean>;
  
  // Sent Emails
  getSentEmailsByStory(storyId: string): Promise<SentEmail[]>;
  getSentEmailsByClient(clientId: string): Promise<SentEmail[]>;
  createSentEmail(email: InsertSentEmail): Promise<SentEmail>;
  
  // Internal Documents
  getInternalDocuments(): Promise<InternalDocument[]>;
  getInternalDocument(id: string): Promise<InternalDocument | undefined>;
  createInternalDocument(doc: InsertInternalDocument): Promise<InternalDocument>;
  updateInternalDocument(id: string, doc: UpdateInternalDocument): Promise<InternalDocument | undefined>;
  deleteInternalDocument(id: string): Promise<boolean>;

  // Leads
  getLeads(): Promise<Lead[]>;
  getLead(id: string): Promise<Lead | undefined>;
  createLead(lead: InsertLead): Promise<Lead>;
  updateLead(id: string, lead: UpdateLead): Promise<Lead | undefined>;
  deleteLead(id: string): Promise<boolean>;

  // Lead Comments
  getLeadCommentsByLead(leadId: string): Promise<LeadComment[]>;
  createLeadComment(comment: InsertLeadComment): Promise<LeadComment>;

  // Revenue Targets
  getRevenueTargets(): Promise<RevenueTarget[]>;
  getRevenueTarget(period: string): Promise<RevenueTarget | undefined>;
  upsertRevenueTarget(target: InsertRevenueTarget): Promise<RevenueTarget>;

  // Client Communications
  getCommunicationsByClient(clientId: string): Promise<ClientCommunication[]>;
  createClientCommunication(comm: InsertClientCommunication): Promise<ClientCommunication>;
  deleteClientCommunication(id: string): Promise<boolean>;

  // Announcements
  getAnnouncements(): Promise<Announcement[]>;
  createAnnouncement(ann: InsertAnnouncement): Promise<Announcement>;
  updateAnnouncement(id: string, ann: UpdateAnnouncement): Promise<Announcement | undefined>;
  deleteAnnouncement(id: string): Promise<boolean>;

  // Salary Records
  getSalaryRecords(employeeId?: string): Promise<SalaryRecord[]>;
  getSalaryRecord(id: string): Promise<SalaryRecord | undefined>;
  createSalaryRecord(record: InsertSalaryRecord): Promise<SalaryRecord>;
  updateSalaryRecord(id: string, record: UpdateSalaryRecord): Promise<SalaryRecord | undefined>;
  deleteSalaryRecord(id: string): Promise<boolean>;

  // Incentives
  getIncentives(employeeId?: string): Promise<Incentive[]>;
  getIncentive(id: string): Promise<Incentive | undefined>;
  createIncentive(incentive: InsertIncentive): Promise<Incentive>;
  updateIncentive(id: string, incentive: UpdateIncentive): Promise<Incentive | undefined>;
  deleteIncentive(id: string): Promise<boolean>;

  // Deadline queries (for notification service)
  getStoriesWithUpcomingDeadlines(hoursAhead: number): Promise<Story[]>;
}

export class DatabaseStorage implements IStorage {
  // Users
  async getUser(id: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return user;
  }

  async getUserByEmail(email: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(sql`lower(${users.email}) = lower(${email})`);
    return user;
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    const [user] = await db.insert(users).values(insertUser).returning();
    return user;
  }

  async upsertUser(userData: UpsertUser): Promise<User> {
    const [user] = await db
      .insert(users)
      .values(userData)
      .onConflictDoUpdate({
        target: users.id,
        set: {
          email: userData.email,
          firstName: userData.firstName,
          lastName: userData.lastName,
          profileImageUrl: userData.profileImageUrl,
          updatedAt: new Date(),
        },
      })
      .returning();
    return user;
  }

  async upsertUserFromGoogle(userData: UpsertUser): Promise<User> {
    const existingByEmail = await this.getUserByEmail(userData.email || '');
    
    if (existingByEmail) {
      // The name was entered internally by HR/founders and is what stories are assigned under, so a
      // Google display name (often a company or nickname) must never replace it. Only fill gaps.
      const hasName = !!(existingByEmail.firstName || '').trim();
      const [user] = await db.update(users).set({
        ...(hasName ? {} : { firstName: userData.firstName, lastName: userData.lastName }),
        profileImageUrl: existingByEmail.profileImageUrl || userData.profileImageUrl,
        updatedAt: new Date(),
      }).where(eq(users.id, existingByEmail.id)).returning();
      return user;
    }

    const [user] = await db.insert(users).values(userData).returning();
    return user;
  }

  async getAllUsers(): Promise<User[]> {
    return db.select().from(users).orderBy(users.firstName);
  }

  async createEmployee(data: { firstName: string; lastName: string; email?: string | null; userType: string; role: string }): Promise<User> {
    const { randomUUID } = await import('crypto');
    const [user] = await db.insert(users).values({
      id: randomUUID(),
      ...data,
    }).returning();
    return user;
  }

  async deleteUser(id: string, reassignOwnerTo?: string): Promise<void> {
    await db.transaction(async (tx) => {
    // Drizzle ORM cleanup: delete or nullify dependent records to avoid constraint errors
    await tx.delete(activityLog).where(eq(activityLog.userId, id));
    await tx.update(stories).set({ assignedTo: null, person: 'Unassigned' }).where(eq(stories.assignedTo, id));
    await tx.update(clients).set({ ownerId: null }).where(eq(clients.ownerId, id));
    // leads.owner_id is NOT NULL, so hand the leads to the acting admin instead of nulling them
    if (reassignOwnerTo && reassignOwnerTo !== id) {
      await tx.update(leads).set({ ownerId: reassignOwnerTo }).where(eq(leads.ownerId, id));
    }
    await tx.update(leads).set({ assignedTo: null }).where(eq(leads.assignedTo, id));
    await tx.delete(founderInvestments).where(eq(founderInvestments.userId, id));
    await tx.delete(internalDocuments).where(eq(internalDocuments.uploadedById, id));
    await tx.delete(sentEmails).where(eq(sentEmails.sentById, id));
    await tx.delete(revenueTargets).where(eq(revenueTargets.ownerId, id));
    await tx.delete(salaryRecords).where(eq(salaryRecords.employeeId, id));
    await tx.delete(salaryRecords).where(eq(salaryRecords.createdBy, id));
    await tx.delete(incentives).where(eq(incentives.employeeId, id));
    await tx.delete(incentives).where(eq(incentives.createdBy, id));

    // Finally delete the user
    await tx.delete(users).where(eq(users.id, id));
    });
  }

  async updateUserProfile(id: string, data: UpdateUserProfile): Promise<User | undefined> {
    const [user] = await db
      .update(users)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(users.id, id))
      .returning();
    // stories.person is a denormalised copy of the assignee's name; keep it in step with a rename
    if (user && (data.firstName !== undefined || data.lastName !== undefined)) {
      const fullName = `${user.firstName || ''} ${user.lastName || ''}`.trim();
      if (fullName) await db.update(stories).set({ person: fullName }).where(eq(stories.assignedTo, id));
    }
    return user;
  }

  // Clients
  async getClients(): Promise<Client[]> {
    return db.select().from(clients).orderBy(desc(clients.updatedAt));
  }

  async getClient(id: string): Promise<Client | undefined> {
    const [client] = await db.select().from(clients).where(eq(clients.id, id));
    return client;
  }

  async createClient(insertClient: InsertClient): Promise<Client> {
    const [client] = await db.insert(clients).values(insertClient).returning();
    return client;
  }

  async updateClient(id: string, updateClient: UpdateClient): Promise<Client | undefined> {
    const [client] = await db
      .update(clients)
      .set({ ...updateClient, updatedAt: new Date() })
      .where(eq(clients.id, id))
      .returning();
    return client;
  }

  async convertClientToLead(clientId: string, fallbackOwnerId: string): Promise<Lead | undefined> {
    return db.transaction(async (tx) => {
      const [client] = await tx.select().from(clients).where(eq(clients.id, clientId));
      if (!client) return undefined;

      // leads.owner_id is NOT NULL in the database, while clients.owner_id is nullable
      const [lead] = await tx.insert(leads).values({
        name: client.name,
        contactName: client.contactName || null,
        contactEmail: client.contactEmail || null,
        contactPhone: client.contactPhone || null,
        industry: client.industry || null,
        stage: "Hold",
        estimatedValue: client.expectedRevenue || "0",
        notes: client.notes || null,
        ownerId: client.ownerId || fallbackOwnerId,
      }).returning();

      // The work and its history move to the lead (the client's invoices and logs go with the client)
      await tx.update(stories).set({ clientId: null, leadId: lead.id }).where(eq(stories.clientId, clientId));
      await tx.update(recurringTasks).set({ clientId: null, leadId: lead.id }).where(eq(recurringTasks.clientId, clientId));
      await tx.update(sentEmails).set({ clientId: null }).where(eq(sentEmails.clientId, clientId));

      await tx.delete(clients).where(eq(clients.id, clientId));
      return lead;
    });
  }

  /** A lead is won: create the client and hand it every task, repeating task and their history, in one go. */
  async convertLeadToClient(leadId: string, data: InsertClient): Promise<Client | undefined> {
    return db.transaction(async (tx) => {
      // Locked so a double click cannot make two clients
      const [lead] = await tx.select().from(leads).where(eq(leads.id, leadId)).for('update');
      if (!lead) return undefined;
      const [client] = await tx.insert(clients).values(data).returning();
      await tx.update(stories).set({ clientId: client.id, leadId: null }).where(eq(stories.leadId, leadId));
      await tx.update(recurringTasks).set({ clientId: client.id, leadId: null }).where(eq(recurringTasks.leadId, leadId));
      await tx.delete(leads).where(eq(leads.id, leadId));
      return client;
    });
  }

  async deleteClient(id: string): Promise<boolean> {
    const result = await db.delete(clients).where(eq(clients.id, id)).returning();
    return result.length > 0;
  }

  // Stories
  async getStories(): Promise<Story[]> {
    return db.select().from(stories).orderBy(desc(stories.updatedAt));
  }

  async getStoriesByClient(clientId: string): Promise<Story[]> {
    return db.select().from(stories).where(eq(stories.clientId, clientId)).orderBy(desc(stories.updatedAt));
  }

  async getStoriesByLead(leadId: string): Promise<Story[]> {
    return db.select().from(stories).where(eq(stories.leadId, leadId)).orderBy(desc(stories.updatedAt));
  }

  async getStory(id: string): Promise<Story | undefined> {
    const [story] = await db.select().from(stories).where(eq(stories.id, id));
    return story;
  }

  async createStory(insertStory: InsertStory): Promise<Story> {
    const [story] = await db.insert(stories).values(insertStory).returning();
    return story;
  }

  async updateStory(id: string, updateStory: UpdateStory): Promise<Story | undefined> {
    const [story] = await db
      .update(stories)
      .set({ ...updateStory, updatedAt: new Date() })
      .where(eq(stories.id, id))
      .returning();
    return story;
  }

  async deleteStory(id: string): Promise<boolean> {
    const result = await db.delete(stories).where(eq(stories.id, id)).returning();
    return result.length > 0;
  }

  // ---- Repeating tasks ----
  async listRecurringTasks(): Promise<RecurringTask[]> {
    return db.select().from(recurringTasks).orderBy(desc(recurringTasks.createdAt));
  }

  async createRecurringTask(data: RecurringTaskInput & { startDate: string }, createdBy: string): Promise<RecurringTask> {
    const [row] = await db.insert(recurringTasks).values({
      clientId: data.clientId || null, leadId: data.leadId || null, title: data.title, description: data.description, priority: data.priority,
      repeat: data.repeat,
      weekday: data.repeat === 'weekly' ? (data.weekdays?.[0] ?? data.weekday ?? null) : null,
      weekdays: data.repeat === 'weekly' ? (data.weekdays?.length ? data.weekdays : data.weekday != null ? [data.weekday] : null) : null,
      monthDay: data.repeat === 'monthly' ? (data.monthDay ?? null) : null,
      dueTime: data.dueTime || null, startDate: data.startDate, endDate: data.endDate || null,
      active: data.active ?? true, assigneeIds: data.team ? [] : data.assigneeIds, team: data.team || null,
      excludeIds: data.team ? (data.excludeIds || []) : [], createdBy,
    }).returning();
    return row;
  }

  async updateRecurringTask(id: string, data: Partial<RecurringTaskInput>): Promise<RecurringTask | undefined> {
    const [row] = await db.update(recurringTasks).set({ ...data, updatedAt: new Date() } as any).where(eq(recurringTasks.id, id)).returning();
    return row;
  }

  async deleteRecurringTask(id: string): Promise<boolean> {
    const rows = await db.delete(recurringTasks).where(eq(recurringTasks.id, id)).returning({ id: recurringTasks.id });
    return rows.length > 0;
  }

  /** Copies that exist for this day, plus copies someone removed that day (those must not come back). */
  async getOccurrenceKeys(date: string): Promise<Set<string>> {
    const [rows, skips] = await Promise.all([
      db.select({ r: stories.recurringTaskId, u: stories.assignedTo, d: stories.occurrenceDate }).from(stories).where(eq(stories.occurrenceDate, date)),
      db.select({ r: recurringSkips.recurringTaskId, u: recurringSkips.userId, d: recurringSkips.occurrenceDate }).from(recurringSkips).where(eq(recurringSkips.occurrenceDate, date)),
    ]);
    return new Set([...rows, ...skips].filter((x) => x.r && x.u).map((x) => `${x.r}|${x.u}|${x.d}`));
  }

  /** A repeating task deleted for good: its copies nobody finished go with it (finished ones stay as history). */
  async deleteOpenRuleCopies(ruleId: string): Promise<number> {
    const rows = await db.delete(stories).where(and(eq(stories.recurringTaskId, ruleId), ne(stories.status, 'Done'))).returning({ id: stories.id });
    return rows.length;
  }

  /** Turns a repeating task into a one-time task: the chosen copy stays as an ordinary story, the other unfinished copies and the rule go. */
  async makeRuleOneTime(ruleId: string, keepStoryId: string): Promise<{ removed: number }> {
    return db.transaction(async (tx) => {
      const [kept] = await tx.update(stories).set({ recurringTaskId: null, occurrenceDate: null }).where(and(eq(stories.id, keepStoryId), eq(stories.recurringTaskId, ruleId))).returning({ id: stories.id });
      if (!kept) throw new Error("This story does not belong to that repeating task");
      const gone = await tx.delete(stories).where(and(eq(stories.recurringTaskId, ruleId), ne(stories.status, 'Done'))).returning({ id: stories.id });
      await tx.delete(recurringTasks).where(eq(recurringTasks.id, ruleId));
      return { removed: gone.length };
    });
  }

  async addRecurringSkip(ruleId: string, userId: string, date: string, by: string | null): Promise<void> {
    await db.insert(recurringSkips).values({ recurringTaskId: ruleId, userId, occurrenceDate: date, skippedBy: by }).onConflictDoNothing();
  }

  async getRuleSkipKeys(ruleId: string, fromDate: string): Promise<Set<string>> {
    const rows = await db.select({ u: recurringSkips.userId, d: recurringSkips.occurrenceDate }).from(recurringSkips)
      .where(and(eq(recurringSkips.recurringTaskId, ruleId), gte(recurringSkips.occurrenceDate, fromDate)));
    return new Set(rows.map((x) => `${ruleId}|${x.u}|${x.d}`));
  }

  /** People who already have a story from this rule dated fromDate or later. */
  async getUpcomingOccurrencePeople(ruleId: string, fromDate: string): Promise<Set<string>> {
    const rows = await db.select({ u: stories.assignedTo }).from(stories)
      .where(and(eq(stories.recurringTaskId, ruleId), gte(stories.occurrenceDate, fromDate)));
    return new Set(rows.map((x) => x.u).filter(Boolean) as string[]);
  }

  /**
   * A copy of a repeating task belongs to its own day. Once that day is over, a copy still open moves to
   * Done, so yesterday's copy never sits in today's To Do next to today's fresh one. Its progress and
   * comments stay as they were.
   */
  async closePastRepeatingCopies(today: string): Promise<number> {
    const rows = await db.update(stories).set({ status: 'Done', updatedAt: new Date() })
      .where(and(sql`${stories.recurringTaskId} is not null`, sql`${stories.occurrenceDate} < ${today}`, ne(stories.status, 'Done')))
      .returning({ id: stories.id });
    return rows.length;
  }

  /** Every copy of this rule dated fromDate or later (who, which day, its status). */
  async getRuleOccurrences(ruleId: string, fromDate: string) {
    return db.select({ assignedTo: stories.assignedTo, occurrenceDate: stories.occurrenceDate, status: stories.status }).from(stories)
      .where(and(eq(stories.recurringTaskId, ruleId), gte(stories.occurrenceDate, fromDate)));
  }

  async insertGeneratedStories(rows: InsertStory[]): Promise<number> {
    if (rows.length === 0) return 0;
    const done = await db.insert(stories).values(rows).onConflictDoNothing().returning({ id: stories.id });
    return done.length;
  }

  // ---- Leave / work from home / overtime ----
  async listEmployeeRequests(filter: { userId?: string } = {}): Promise<EmployeeRequest[]> {
    const q = db.select().from(employeeRequests);
    return (filter.userId ? q.where(eq(employeeRequests.userId, filter.userId)) : q).orderBy(desc(employeeRequests.createdAt));
  }

  async getEmployeeRequest(id: string): Promise<EmployeeRequest | undefined> {
    const [row] = await db.select().from(employeeRequests).where(eq(employeeRequests.id, id));
    return row;
  }

  async createEmployeeRequest(userId: string, data: EmployeeRequestInput): Promise<EmployeeRequest> {
    const [row] = await db.insert(employeeRequests).values({
      userId, type: data.type, startDate: data.startDate,
      endDate: data.type === 'ot' ? data.startDate : (data.endDate || data.startDate),
      hours: data.type === 'ot' ? String(data.hours) : null, reason: data.reason,
    }).returning();
    return row;
  }

  async decideEmployeeRequest(id: string, status: 'approved' | 'rejected', decidedBy: string, note: string | null): Promise<EmployeeRequest | undefined> {
    const [row] = await db.update(employeeRequests)
      .set({ status, decidedBy, decisionNote: note, decidedAt: new Date() })
      .where(and(eq(employeeRequests.id, id), eq(employeeRequests.status, 'pending')))
      .returning();
    return row;
  }

  async deleteEmployeeRequest(id: string): Promise<boolean> {
    const rows = await db.delete(employeeRequests).where(eq(employeeRequests.id, id)).returning({ id: employeeRequests.id });
    return rows.length > 0;
  }

  // ---- Personal notifications ----
  async createNotifications(rows: InsertNotification[]): Promise<void> {
    if (rows.length === 0) return;
    await db.insert(notifications).values(rows);
  }

  async listNotifications(userId: string, limit = 50): Promise<Notification[]> {
    return db.select().from(notifications).where(eq(notifications.userId, userId)).orderBy(desc(notifications.createdAt)).limit(limit);
  }

  async countUnreadNotifications(userId: string): Promise<number> {
    const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(notifications).where(and(eq(notifications.userId, userId), eq(notifications.isRead, false)));
    return r?.n ?? 0;
  }

  /** Marks the person's own notifications as read: the given ids, or all of them when no ids are given. */
  async markNotificationsRead(userId: string, ids?: string[]): Promise<number> {
    const where = ids && ids.length > 0
      ? and(eq(notifications.userId, userId), inArray(notifications.id, ids), eq(notifications.isRead, false))
      : and(eq(notifications.userId, userId), eq(notifications.isRead, false));
    const rows = await db.update(notifications).set({ isRead: true }).where(where).returning({ id: notifications.id });
    return rows.length;
  }

  async markEntityNotificationsRead(entityId: string, types: string[]): Promise<void> {
    await db.update(notifications).set({ isRead: true })
      .where(and(eq(notifications.entityId, entityId), inArray(notifications.type, types), eq(notifications.isRead, false)));
  }

  async deleteEntityNotifications(entityId: string, types: string[]): Promise<void> {
    await db.delete(notifications).where(and(eq(notifications.entityId, entityId), inArray(notifications.type, types)));
  }

  async getCommentsSince(since: Date): Promise<Comment[]> {
    return db.select().from(comments).where(gte(comments.createdAt, since)).orderBy(desc(comments.createdAt));
  }

  async getActivitySince(since: Date): Promise<ActivityLog[]> {
    return db.select().from(activityLog).where(gte(activityLog.createdAt, since)).orderBy(desc(activityLog.createdAt));
  }

  /** Was this person @mentioned in a comment on this story? (They may then open it and reply.) */
  async isMentionedOn(storyId: string, fullName: string): Promise<boolean> {
    const name = fullName.replace(/\s+/g, ' ').trim();
    if (!name) return false;
    const pattern = '%@' + name.replace(/[\\%_]/g, (c) => '\\' + c) + '%';
    const rows = await db.select({ id: comments.id }).from(comments)
      .where(and(eq(comments.storyId, storyId), sql`${comments.body} ilike ${pattern}`)).limit(1);
    return rows.length > 0;
  }

  /** For each story: when this person last commented on it (an @mention before that counts as answered). */
  async getMyLastCommentOn(userId: string, storyIds: string[]): Promise<Map<string, number>> {
    if (storyIds.length === 0) return new Map();
    const rows = await db.select({ storyId: comments.storyId, at: sql<string>`max(${comments.createdAt})` }).from(comments)
      .where(and(eq(comments.authorId, userId), inArray(comments.storyId, storyIds))).groupBy(comments.storyId);
    return new Map(rows.map((r) => [r.storyId, new Date(r.at).getTime()]));
  }

  // ---- Lead Desk ----
  async getDeskLeads(): Promise<SalesLead[]> {
    return db.select().from(salesLeads).orderBy(desc(salesLeads.updatedAt));
  }

  async getDeskLead(id: string): Promise<SalesLead | undefined> {
    const [row] = await db.select().from(salesLeads).where(eq(salesLeads.id, id));
    return row;
  }

  async findDeskLeadByKey(phoneKey: string): Promise<SalesLead | undefined> {
    const [row] = await db.select().from(salesLeads).where(eq(salesLeads.phoneKey, phoneKey));
    return row;
  }

  async createDeskLead(data: typeof salesLeads.$inferInsert): Promise<SalesLead> {
    const [row] = await db.insert(salesLeads).values(data).returning();
    return row;
  }

  async updateDeskLead(id: string, patch: Partial<typeof salesLeads.$inferInsert>): Promise<SalesLead | undefined> {
    const [row] = await db.update(salesLeads).set({ ...patch, updatedAt: new Date() }).where(eq(salesLeads.id, id)).returning();
    return row;
  }

  async setDeskDemoEvent(leadId: string, eventId: string | null, link: string | null): Promise<void> {
    await db.update(salesLeads).set({ demoEventId: eventId, demoEventLink: link }).where(eq(salesLeads.id, leadId));
  }

  async assignDeskLeads(ids: string[], owner: { id: string | null; name: string | null }, by: { id: string; name: string }): Promise<number> {
    if (!ids.length) return 0;
    return db.transaction(async (tx) => {
      const rows = await tx.update(salesLeads).set({ ownerId: owner.id, ownerName: owner.name, updatedAt: new Date() })
        .where(and(inArray(salesLeads.id, ids), sql`${salesLeads.ownerId} is distinct from ${owner.id}`)).returning({ id: salesLeads.id });
      if (rows.length) await tx.insert(salesLeadActivities).values(rows.map((r) => ({ leadId: r.id, userId: by.id, userName: by.name, kind: 'assign', source: 'app', note: owner.name ? `Assigned to ${owner.name} by ${by.name}` : `Made unassigned by ${by.name}` })));
      return rows.length;
    });
  }

  async deleteDeskLead(id: string): Promise<boolean> {
    const rows = await db.delete(salesLeads).where(eq(salesLeads.id, id)).returning({ id: salesLeads.id });
    return rows.length > 0;
  }

  async getDeskActivities(leadId: string): Promise<SalesLeadActivity[]> {
    return db.select().from(salesLeadActivities).where(eq(salesLeadActivities.leadId, leadId)).orderBy(desc(salesLeadActivities.at));
  }

  /** Per person and day: how many daily (repeating) stories there were and how many were updated (moved on, commented by the owner, or numbers filed). */
  async getAttendanceDays(from: string, to: string, userIds?: string[]) {
    const rows = await db.execute(sql`
      select s.assigned_to as user_id, s.occurrence_date as date, count(*)::int as stories,
        count(*) filter (where s.status <> 'To Do'
          or exists (select 1 from comments c where c.story_id = s.id and c.author_id = s.assigned_to and not c.is_system)
          or exists (select 1 from sales_reports r where r.story_id = s.id))::int as updated
      from stories s
      where s.recurring_task_id is not null and s.assigned_to is not null and s.occurrence_date >= ${from} and s.occurrence_date <= ${to}
        ${userIds ? sql`and s.assigned_to in (${sql.join(userIds.map((i) => sql`${i}`), sql`, `)})` : sql``}
      group by s.assigned_to, s.occurrence_date`);
    const marks = await db.select().from(attendanceMarks).where(and(gte(attendanceMarks.markDate, from), lte(attendanceMarks.markDate, to)));
    return { days: (rows as any as { user_id: string; date: string; stories: number; updated: number }[]).map((r) => ({ userId: r.user_id, date: r.date, stories: Number(r.stories), updated: Number(r.updated) })), marks };
  }

  async setAttendanceMark(userId: string, date: string, mark: 'absent' | 'present' | null, by: { id: string; name: string }) {
    if (!mark) { await db.delete(attendanceMarks).where(and(eq(attendanceMarks.userId, userId), eq(attendanceMarks.markDate, date))); return; }
    await db.insert(attendanceMarks).values({ userId, markDate: date, mark, markedBy: by.id, markedByName: by.name })
      .onConflictDoUpdate({ target: [attendanceMarks.userId, attendanceMarks.markDate], set: { mark, markedBy: by.id, markedByName: by.name, createdAt: new Date() } });
  }

  /** What one person did in the Desk in a time window, each touch marked "repeat" when the lead had an earlier contact. */
  async getDeskDayActs(userId: string, from: Date, to: Date) {
    const rows = await db.select({ leadId: salesLeadActivities.leadId, kind: salesLeadActivities.kind, outcome: salesLeadActivities.outcome, statusAfter: salesLeadActivities.statusAfter,
      repeat: sql<boolean>`exists (select 1 from sales_lead_activities p where p.lead_id = sales_lead_activities.lead_id and p.at < sales_lead_activities.at and p.kind <> 'assign')` })
      .from(salesLeadActivities)
      .where(and(eq(salesLeadActivities.userId, userId), gte(salesLeadActivities.at, from), lt(salesLeadActivities.at, to), ne(salesLeadActivities.kind, 'import'), ne(salesLeadActivities.kind, 'assign')));
    return rows.map((r) => ({ ...r, repeat: !!r.repeat }));
  }

  /** The person's repeating daily Agentix report story for a day, if there is one. */
  async getAgentixReportStory(userId: string, date: string) {
    const [row] = await db.select().from(stories)
      .where(and(eq(stories.assignedTo, userId), isNotNull(stories.recurringTaskId), eq(stories.occurrenceDate, date), sql`${stories.title} ilike '%agentix%'`))
      .limit(1);
    return row;
  }

  async getDeskActivitiesBetween(from: Date, to: Date) {
    return db.select({ a: salesLeadActivities, leadName: salesLeads.name }).from(salesLeadActivities)
      .innerJoin(salesLeads, eq(salesLeads.id, salesLeadActivities.leadId))
      .where(and(gte(salesLeadActivities.at, from), lt(salesLeadActivities.at, to), ne(salesLeadActivities.kind, 'import'), ne(salesLeadActivities.kind, 'assign')))
      .orderBy(desc(salesLeadActivities.at)).limit(30000)
      .then((rows) => rows.map((r) => ({ ...r.a, leadName: r.leadName })));
  }

  /** One touch: the entry (stamped now by the database), the lead's frequency +1, last touch = that same moment, status/temperature/follow-up updated. All or nothing. */
  /** Demos coming up (within the next hour or just started) that still have a reminder to send. */
  async getDemoReminderCandidates(now: Date): Promise<SalesLead[]> {
    return db.select().from(salesLeads).where(and(
      eq(salesLeads.status, 'Demo Booked'), isNotNull(salesLeads.demoAt), lt(salesLeads.demoReminderStage, 3),
      lte(salesLeads.demoAt, new Date(now.getTime() + 61 * 60_000)), gte(salesLeads.demoAt, new Date(now.getTime() - 6 * 3_600_000)),
    ));
  }

  /** Only one run may send a given reminder: the one that moves the stage forward. */
  async claimDemoReminder(leadId: string, stage: number): Promise<boolean> {
    const rows = await db.update(salesLeads).set({ demoReminderStage: stage }).where(and(eq(salesLeads.id, leadId), lt(salesLeads.demoReminderStage, stage))).returning({ id: salesLeads.id });
    return rows.length > 0;
  }

  async logDeskActivity(leadId: string, act: { userId: string | null; userName: string; kind: string; outcome: string | null; note: string | null; statusAfter: string | null; temperatureAfter: string | null; nextFollowUpAt: Date | null; demoAt: Date | null; nextStep: string | null }, patch: { status: string; temperature: string | null; nextFollowUpAt: Date | null; wonAt?: Date | null; nextStep: string | null; demo?: { at: Date | null; byId: string | null; byName: string | null } }) {
    return db.transaction(async (tx) => {
      const [activity] = await tx.insert(salesLeadActivities).values({ leadId, ...act }).returning();
      const [lead] = await tx.update(salesLeads).set({
        status: patch.status, temperature: patch.temperature, nextFollowUpAt: patch.nextFollowUpAt,
        ...(patch.wonAt !== undefined ? { wonAt: patch.wonAt } : {}),
        nextStep: patch.nextStep,
        // a new or changed demo time starts its reminders again
        ...(patch.demo ? { demoAt: patch.demo.at, demoById: patch.demo.byId, demoByName: patch.demo.byName, demoReminderStage: 0 } : {}),
        // a call that did not get through adds to "not lifting"; getting through resets it
        attemptsSinceConnect: act.outcome === 'Connected' ? 0 : act.kind === 'call' && ['No answer', 'Busy', 'Switched off', 'Not reachable', 'Call cut'].includes(act.outcome ?? '') ? sql`${salesLeads.attemptsSinceConnect} + 1` : salesLeads.attemptsSinceConnect,
        frequency: sql`${salesLeads.frequency} + 1`,
        connectedCount: act.outcome === 'Connected' ? sql`${salesLeads.connectedCount} + 1` : salesLeads.connectedCount,
        lastTouchAt: activity.at,
        lastOutcome: act.outcome ?? salesLeads.lastOutcome,
        updatedAt: new Date(),
      }).where(eq(salesLeads.id, leadId)).returning();
      if (!lead) { tx.rollback(); return undefined; }
      return { lead, activity };
    });
  }

  async importDeskLeads(items: { lead: typeof salesLeads.$inferInsert; history: { at: Date; note: string }[] }[], extraNotes: { leadId: string; at: Date; note: string; userName: string }[], record: typeof salesLeadImports.$inferInsert) {
    return db.transaction(async (tx) => {
      const [imp] = await tx.insert(salesLeadImports).values(record).returning({ id: salesLeadImports.id });
      let added = 0;
      for (let i = 0; i < items.length; i += 100) {
        const chunk = items.slice(i, i + 100);
        const rows = await tx.insert(salesLeads).values(chunk.map((c) => ({ ...c.lead, importId: imp.id }))).onConflictDoNothing().returning({ id: salesLeads.id, phoneKey: salesLeads.phoneKey });
        added += rows.length;
        const idByKey = new Map(rows.map((r) => [r.phoneKey, r.id]));
        const acts = chunk.flatMap((c) => (idByKey.has(c.lead.phoneKey) ? c.history.map((h) => ({ leadId: idByKey.get(c.lead.phoneKey)!, userId: c.lead.ownerId ?? null, userName: c.lead.ownerName || 'Imported', at: h.at, kind: 'import', note: h.note, source: 'import' })) : []));
        for (let j = 0; j < acts.length; j += 500) await tx.insert(salesLeadActivities).values(acts.slice(j, j + 500));
      }
      if (extraNotes.length) await tx.insert(salesLeadActivities).values(extraNotes.map((n) => ({ leadId: n.leadId, userId: null, userName: n.userName, at: n.at, kind: 'import', note: n.note, source: 'import' })));
      return { added };
    });
  }

  async getDeskImports() {
    return db.select().from(salesLeadImports).orderBy(desc(salesLeadImports.createdAt)).limit(20);
  }

  async getSalesReportByStory(storyId: string): Promise<SalesReport | undefined> {
    const [row] = await db.select().from(salesReports).where(eq(salesReports.storyId, storyId));
    return row;
  }

  async findSalesReport(userId: string, product: string, reportDate: string): Promise<SalesReport | undefined> {
    const [row] = await db.select().from(salesReports)
      .where(and(eq(salesReports.userId, userId), eq(salesReports.product, product), eq(salesReports.reportDate, reportDate)));
    return row;
  }

  /** One report per story: filing again replaces the numbers. */
  async saveSalesReport(data: Omit<typeof salesReports.$inferInsert, "id" | "createdAt" | "updatedAt">): Promise<SalesReport> {
    const existing = data.storyId ? await this.getSalesReportByStory(data.storyId) : undefined;
    if (existing) {
      const [row] = await db.update(salesReports).set({ ...data, updatedAt: new Date() }).where(eq(salesReports.id, existing.id)).returning();
      return row;
    }
    const [row] = await db.insert(salesReports).values(data).returning();
    return row;
  }

  async deleteSalesReportByStory(storyId: string): Promise<boolean> {
    const rows = await db.delete(salesReports).where(eq(salesReports.storyId, storyId)).returning({ id: salesReports.id });
    return rows.length > 0;
  }

  async getSalesReports(from: string, to: string) {
    return db.select({ report: salesReports, storyTitle: stories.title }).from(salesReports)
      .leftJoin(stories, eq(stories.id, salesReports.storyId))
      .where(and(gte(salesReports.reportDate, from), lte(salesReports.reportDate, to)))
      .orderBy(desc(salesReports.reportDate))
      .then((rows) => rows.map((r) => ({ ...r.report, storyTitle: r.storyTitle })));
  }

  /** Daily routine stories of Sales people in the range that have no numbers filed. */
  async getSalesPending(from: string, to: string) {
    const rows = await db.select({ storyId: stories.id, title: stories.title, userId: stories.assignedTo, occurrenceDate: stories.occurrenceDate, status: stories.status })
      .from(stories).innerJoin(users, eq(users.id, stories.assignedTo))
      .leftJoin(salesReports, eq(salesReports.storyId, stories.id))
      .where(and(eq(users.team, 'Sales'), isNotNull(stories.recurringTaskId), gte(stories.occurrenceDate, from), lte(stories.occurrenceDate, to), sql`${salesReports.id} is null`))
      .orderBy(desc(stories.occurrenceDate));
    return rows;
  }

  async getMentionDone(userId: string, commentIds: string[]): Promise<Set<string>> {
    if (commentIds.length === 0) return new Set();
    const rows = await db.select({ id: mentionDone.commentId }).from(mentionDone)
      .where(and(eq(mentionDone.userId, userId), inArray(mentionDone.commentId, commentIds)));
    return new Set(rows.map((r) => r.id));
  }

  async addMentionDone(userId: string, commentId: string): Promise<void> {
    await db.insert(mentionDone).values({ userId, commentId }).onConflictDoNothing();
  }

  async markMyStoryNotificationsRead(userId: string, storyId: string, types: string[]): Promise<void> {
    await db.update(notifications).set({ isRead: true })
      .where(and(eq(notifications.userId, userId), eq(notifications.entityId, storyId), inArray(notifications.type, types), eq(notifications.isRead, false)));
  }

  /** Comments written by someone else that contain "@<this person's full name>". Private to that person. */
  async getMentions(userId: string, fullName: string, since: Date) {
    const name = fullName.replace(/\s+/g, ' ').trim();
    if (!name) return [];
    const pattern = '%@' + name.replace(/[\\%_]/g, (c) => '\\' + c) + '%';
    return db
      .select({ id: comments.id, storyId: comments.storyId, storyTitle: stories.title, clientId: stories.clientId, leadId: stories.leadId, authorName: comments.authorName, body: comments.body, createdAt: comments.createdAt })
      .from(comments)
      .innerJoin(stories, eq(stories.id, comments.storyId))
      .where(and(sql`${comments.body} ilike ${pattern}`, ne(comments.authorId, userId), eq(comments.isSystem, false), gte(comments.createdAt, since)))
      .orderBy(desc(comments.createdAt))
      .limit(30);
  }

  // Comments
  async getCommentsByStory(storyId: string): Promise<Comment[]> {
    return db.select().from(comments).where(eq(comments.storyId, storyId)).orderBy(comments.createdAt);
  }

  async getComment(id: string): Promise<Comment | undefined> {
    const [c] = await db.select().from(comments).where(eq(comments.id, id));
    return c;
  }
  async updateCommentBody(id: string, body: string): Promise<Comment | undefined> {
    const [c] = await db.update(comments).set({ body, editedAt: new Date() }).where(eq(comments.id, id)).returning();
    return c;
  }
  async deleteComment(id: string): Promise<boolean> {
    return (await db.delete(comments).where(eq(comments.id, id)).returning({ id: comments.id })).length > 0;
  }

  async createComment(insertComment: InsertComment): Promise<Comment> {
    const [comment] = await db.insert(comments).values(insertComment).returning();
    return comment;
  }

  // Activity Log
  async getActivityLogByEntities(entityIds: string[], limit: number = 500): Promise<ActivityLog[]> {
    if (entityIds.length === 0) return [];
    return db.select().from(activityLog).where(inArray(activityLog.entityId, entityIds)).orderBy(desc(activityLog.createdAt)).limit(limit);
  }

  async getActivityLog(limit: number = 10): Promise<ActivityLog[]> {
    return db.select().from(activityLog).orderBy(desc(activityLog.createdAt)).limit(limit);
  }

  async createActivityLog(insertLog: InsertActivityLog): Promise<ActivityLog> {
    const [log] = await db.insert(activityLog).values(insertLog).returning();
    return log;
  }

  // Invoices
  async getInvoicesByClient(clientId: string): Promise<Invoice[]> {
    return db.select().from(invoices).where(eq(invoices.clientId, clientId)).orderBy(desc(invoices.issuedOn));
  }

  async getInvoice(id: string): Promise<Invoice | undefined> {
    const [invoice] = await db.select().from(invoices).where(eq(invoices.id, id));
    return invoice;
  }

  async createInvoice(insertInvoice: InsertInvoice): Promise<Invoice> {
    const [invoice] = await db.insert(invoices).values(insertInvoice).returning();
    await this.recalculateClientRevenue(insertInvoice.clientId);
    return invoice;
  }

  async updateInvoice(id: string, updateInvoice: UpdateInvoice): Promise<Invoice | undefined> {
    const [invoice] = await db
      .update(invoices)
      .set({ ...updateInvoice, updatedAt: new Date() })
      .where(eq(invoices.id, id))
      .returning();
    if (invoice) {
      await this.recalculateClientRevenue(invoice.clientId);
    }
    return invoice;
  }

  async deleteInvoice(id: string): Promise<boolean> {
    const [invoice] = await db.select().from(invoices).where(eq(invoices.id, id));
    if (!invoice) return false;
    
    const result = await db.delete(invoices).where(eq(invoices.id, id)).returning();
    if (result.length > 0) {
      await this.recalculateClientRevenue(invoice.clientId);
    }
    return result.length > 0;
  }

  async recalculateClientRevenue(clientId: string): Promise<void> {
    const clientInvoices = await this.getInvoicesByClient(clientId);
    const totalReceived = clientInvoices
      .filter(inv => inv.status === 'paid')
      .reduce((sum, inv) => sum + parseFloat(inv.amount), 0);
    await db.update(clients).set({ revenueTotal: totalReceived.toString(), updatedAt: new Date() }).where(eq(clients.id, clientId));
  }

  // Founder Investments
  async getFounderInvestments(): Promise<FounderInvestment[]> {
    return db.select().from(founderInvestments).orderBy(desc(founderInvestments.investedOn));
  }

  async getFounderInvestmentsByUser(userId: string): Promise<FounderInvestment[]> {
    return db.select().from(founderInvestments).where(eq(founderInvestments.userId, userId)).orderBy(desc(founderInvestments.investedOn));
  }

  async getFounderInvestment(id: string): Promise<FounderInvestment | undefined> {
    const [investment] = await db.select().from(founderInvestments).where(eq(founderInvestments.id, id));
    return investment;
  }

  async createFounderInvestment(investment: InsertFounderInvestment): Promise<FounderInvestment> {
    const [created] = await db.insert(founderInvestments).values(investment).returning();
    return created;
  }

  async updateFounderInvestment(id: string, investment: UpdateFounderInvestment): Promise<FounderInvestment | undefined> {
    const [updated] = await db
      .update(founderInvestments)
      .set({ ...investment, updatedAt: new Date() })
      .where(eq(founderInvestments.id, id))
      .returning();
    return updated;
  }

  async deleteFounderInvestment(id: string): Promise<boolean> {
    const result = await db.delete(founderInvestments).where(eq(founderInvestments.id, id)).returning();
    return result.length > 0;
  }

  // Sent Emails
  async getSentEmailsByStory(storyId: string): Promise<SentEmail[]> {
    return db.select().from(sentEmails).where(eq(sentEmails.storyId, storyId)).orderBy(desc(sentEmails.sentAt));
  }

  async getSentEmailsByClient(clientId: string): Promise<SentEmail[]> {
    return db.select().from(sentEmails).where(eq(sentEmails.clientId, clientId)).orderBy(desc(sentEmails.sentAt));
  }

  async createSentEmail(email: InsertSentEmail): Promise<SentEmail> {
    const [created] = await db.insert(sentEmails).values(email).returning();
    return created;
  }

  // Internal Documents
  async getInternalDocuments(): Promise<InternalDocument[]> {
    return db.select().from(internalDocuments).orderBy(desc(internalDocuments.createdAt));
  }

  async getInternalDocument(id: string): Promise<InternalDocument | undefined> {
    const [doc] = await db.select().from(internalDocuments).where(eq(internalDocuments.id, id));
    return doc;
  }

  async createInternalDocument(doc: InsertInternalDocument): Promise<InternalDocument> {
    const [created] = await db.insert(internalDocuments).values(doc).returning();
    return created;
  }

  async updateInternalDocument(id: string, doc: UpdateInternalDocument): Promise<InternalDocument | undefined> {
    const [updated] = await db.update(internalDocuments).set({ ...doc, updatedAt: new Date() }).where(eq(internalDocuments.id, id)).returning();
    return updated;
  }

  async deleteInternalDocument(id: string): Promise<boolean> {
    const result = await db.delete(internalDocuments).where(eq(internalDocuments.id, id)).returning();
    return result.length > 0;
  }

  // Leads
  async getLeads(): Promise<Lead[]> {
    return db.select().from(leads).orderBy(desc(leads.updatedAt));
  }

  async getLead(id: string): Promise<Lead | undefined> {
    const [lead] = await db.select().from(leads).where(eq(leads.id, id));
    return lead;
  }

  async createLead(lead: InsertLead): Promise<Lead> {
    const [created] = await db.insert(leads).values(lead).returning();
    return created;
  }

  async updateLead(id: string, lead: UpdateLead): Promise<Lead | undefined> {
    const [updated] = await db
      .update(leads)
      .set({ ...lead, updatedAt: new Date() })
      .where(eq(leads.id, id))
      .returning();
    return updated;
  }

  async deleteLead(id: string): Promise<boolean> {
    const result = await db.delete(leads).where(eq(leads.id, id)).returning();
    return result.length > 0;
  }

  // Lead Comments
  async getLeadCommentsByLead(leadId: string): Promise<LeadComment[]> {
    return db.select().from(leadComments).where(eq(leadComments.leadId, leadId)).orderBy(leadComments.createdAt);
  }

  async createLeadComment(insertComment: InsertLeadComment): Promise<LeadComment> {
    const [comment] = await db.insert(leadComments).values(insertComment).returning();
    return comment;
  }

  // Revenue Targets
  async getRevenueTargets(): Promise<RevenueTarget[]> {
    return db.select().from(revenueTargets).orderBy(desc(revenueTargets.period));
  }

  async getRevenueTarget(period: string): Promise<RevenueTarget | undefined> {
    const [target] = await db.select().from(revenueTargets).where(eq(revenueTargets.period, period));
    return target;
  }

  async upsertRevenueTarget(target: InsertRevenueTarget): Promise<RevenueTarget> {
    // One company-wide target per month. The table's unique key is (period, owner_id), not period,
    // so ON CONFLICT (period) is invalid; look the month up instead.
    return db.transaction(async (tx) => {
      const [existing] = await tx.select().from(revenueTargets).where(eq(revenueTargets.period, target.period)).orderBy(revenueTargets.createdAt);
      if (existing) {
        const [updated] = await tx.update(revenueTargets).set({ targetAmount: target.targetAmount }).where(eq(revenueTargets.id, existing.id)).returning();
        return updated;
      }
      const [created] = await tx.insert(revenueTargets).values(target).returning();
      return created;
    });
  }

  // Client Communications
  async getCommunicationsByClient(clientId: string): Promise<ClientCommunication[]> {
    return db
      .select()
      .from(clientCommunications)
      .where(eq(clientCommunications.clientId, clientId))
      .orderBy(desc(clientCommunications.loggedAt));
  }

  async createClientCommunication(comm: InsertClientCommunication): Promise<ClientCommunication> {
    const [created] = await db.insert(clientCommunications).values(comm).returning();
    return created;
  }

  async deleteClientCommunication(id: string): Promise<boolean> {
    const result = await db.delete(clientCommunications).where(eq(clientCommunications.id, id)).returning();
    return result.length > 0;
  }

  // Announcements
  async getAnnouncements(): Promise<Announcement[]> {
    return db.select().from(announcements).orderBy(desc(announcements.createdAt));
  }

  async createAnnouncement(ann: InsertAnnouncement): Promise<Announcement> {
    const [created] = await db.insert(announcements).values(ann).returning();
    return created;
  }

  async updateAnnouncement(id: string, ann: UpdateAnnouncement): Promise<Announcement | undefined> {
    const [updated] = await db
      .update(announcements)
      .set(ann)
      .where(eq(announcements.id, id))
      .returning();
    return updated;
  }

  async deleteAnnouncement(id: string): Promise<boolean> {
    const result = await db.delete(announcements).where(eq(announcements.id, id)).returning();
    return result.length > 0;
  }

  // Salary Records
  async getSalaryRecords(employeeId?: string): Promise<SalaryRecord[]> {
    const query = db.select().from(salaryRecords);
    if (employeeId) {
      return query.where(eq(salaryRecords.employeeId, employeeId)).orderBy(desc(salaryRecords.period));
    }
    return query.orderBy(desc(salaryRecords.period));
  }

  async getSalaryRecord(id: string): Promise<SalaryRecord | undefined> {
    const [record] = await db.select().from(salaryRecords).where(eq(salaryRecords.id, id));
    return record;
  }

  async createSalaryRecord(record: InsertSalaryRecord): Promise<SalaryRecord> {
    const [created] = await db.insert(salaryRecords).values(record).returning();
    return created;
  }

  async updateSalaryRecord(id: string, record: UpdateSalaryRecord): Promise<SalaryRecord | undefined> {
    const [updated] = await db
      .update(salaryRecords)
      .set({ ...record, updatedAt: new Date() })
      .where(eq(salaryRecords.id, id))
      .returning();
    return updated;
  }

  async deleteSalaryRecord(id: string): Promise<boolean> {
    const result = await db.delete(salaryRecords).where(eq(salaryRecords.id, id)).returning();
    return result.length > 0;
  }

  // Incentives
  async getIncentives(employeeId?: string): Promise<Incentive[]> {
    const query = db.select().from(incentives);
    if (employeeId) {
      return query.where(eq(incentives.employeeId, employeeId)).orderBy(desc(incentives.period));
    }
    return query.orderBy(desc(incentives.period));
  }

  async getIncentive(id: string): Promise<Incentive | undefined> {
    const [incentive] = await db.select().from(incentives).where(eq(incentives.id, id));
    return incentive;
  }

  async createIncentive(incentive: InsertIncentive): Promise<Incentive> {
    const [created] = await db.insert(incentives).values(incentive).returning();
    return created;
  }

  async updateIncentive(id: string, incentive: UpdateIncentive): Promise<Incentive | undefined> {
    const [updated] = await db
      .update(incentives)
      .set(incentive)
      .where(eq(incentives.id, id))
      .returning();
    return updated;
  }

  async deleteIncentive(id: string): Promise<boolean> {
    const result = await db.delete(incentives).where(eq(incentives.id, id)).returning();
    return result.length > 0;
  }

  // Deadline queries — stories due within N hours from now, not yet Done
  async getStoriesWithUpcomingDeadlines(hoursAhead: number): Promise<Story[]> {
    const now = new Date();
    const future = new Date(now.getTime() + hoursAhead * 60 * 60 * 1000);
    return db
      .select()
      .from(stories)
      .where(
        and(
          sql`${stories.dueDate} > ${now.toISOString()}`,
          sql`${stories.dueDate} <= ${future.toISOString()}`,
          sql`${stories.status} != 'Done'`
        )
      );
  }
}

/**
 * Lists that every page asks for and that rarely change are kept in memory for up to 15s: each database
 * round trip costs ~150ms (Supabase is in Mumbai). Any storage call that is not a read (get.../list...)
 * clears the memory straight after it finishes, so a change is never served stale from this server.
 */
const CACHED = new Set(["getAllUsers", "getClients", "listRecurringTasks"]);
const CACHE_MS = 15_000;
function withListCache(target: DatabaseStorage): DatabaseStorage {
  const memo = new Map<string, { at: number; value: Promise<unknown> }>();
  const clear = () => memo.clear();
  return new Proxy(target, {
    get(obj, prop, receiver) {
      const value = Reflect.get(obj, prop, receiver);
      if (typeof value !== "function" || typeof prop !== "string") return value;
      if (CACHED.has(prop)) {
        return (...args: unknown[]) => {
          const hit = memo.get(prop);
          if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
          const fresh = (value as Function).apply(obj, args) as Promise<unknown>;
          memo.set(prop, { at: Date.now(), value: fresh });
          fresh.catch(() => memo.delete(prop)); // never keep a failure
          return fresh;
        };
      }
      if (/^(get|list|is)/.test(prop)) return (value as Function).bind(obj); // reads never clear the cache
      // A change: run it, then forget the cached lists (also when it fails part-way)
      return (...args: unknown[]) => {
        clear();
        const out = (value as Function).apply(obj, args);
        return out && typeof (out as Promise<unknown>).finally === "function" ? (out as Promise<unknown>).finally(clear) : (clear(), out);
      };
    },
  });
}

export const storage = withListCache(new DatabaseStorage());
