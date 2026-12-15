import { sql } from "drizzle-orm";
import { pgTable, text, varchar, integer, timestamp, boolean, uuid, numeric, jsonb, index, uniqueIndex, date, unique, primaryKey } from "drizzle-orm/pg-core";
import { createInsertSchema, createSelectSchema } from "drizzle-zod";
import { z } from "zod";

// Session storage table for Replit Auth
export const sessions = pgTable(
  "sessions",
  {
    sid: varchar("sid").primaryKey(),
    sess: jsonb("sess").notNull(),
    expire: timestamp("expire").notNull(),
  },
  (table) => [index("IDX_session_expire").on(table.expire)],
);

// Users table
export const users = pgTable("users", {
  id: varchar("id", { length: 255 }).primaryKey(),
  email: text("email").unique(),
  firstName: text("first_name"),
  lastName: text("last_name"),
  profileImageUrl: text("profile_image_url"),
  role: text("role").notNull().default('editor'),
  userType: text("user_type").notNull().default('employee'),
  team: text("team"),
  workPattern: text("work_pattern").notNull().default('mon-sat'), // mon-sat | mon-fri | all
  shareholdingPercent: numeric("shareholding_percent").default('0'),
  leadDeskAccess: boolean("lead_desk_access").notNull().default(false), // may use the Lead Desk (founders, Chief of Staff, Sales lead always can)
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export type UpsertUser = typeof users.$inferInsert;
export const insertUserSchema = createInsertSchema(users).omit({ createdAt: true, updatedAt: true });
export const updateUserProfileSchema = createInsertSchema(users).pick({ firstName: true, lastName: true, userType: true, shareholdingPercent: true, team: true, workPattern: true, leadDeskAccess: true }).partial();
export type InsertUser = z.infer<typeof insertUserSchema>;
export type UpdateUserProfile = z.infer<typeof updateUserProfileSchema>;
export type User = typeof users.$inferSelect;

// Clients table
export const clients = pgTable("clients", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  ownerId: varchar("owner_id", { length: 255 }).references(() => users.id, { onDelete: 'set null' }),
  industry: text("industry").notNull(),
  stage: text("stage").notNull().default('Warm'),
  averageProgress: numeric("average_progress").default('0').notNull(),
  expectedRevenue: numeric("expected_revenue").default('0').notNull(),
  revenueTotal: numeric("revenue_total").default('0').notNull(),
  notes: text("notes"),
  proposalFileName: text("proposal_file_name"),
  proposalFileData: text("proposal_file_data"),
  contactName: text("contact_name"),
  contactEmail: text("contact_email"),
  contactPhone: text("contact_phone"),
  contractEndDate: timestamp("contract_end_date"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertClientSchema = createInsertSchema(clients).omit({ id: true, createdAt: true, updatedAt: true });
export const updateClientSchema = insertClientSchema.partial();
export type InsertClient = z.infer<typeof insertClientSchema>;
export type UpdateClient = z.infer<typeof updateClientSchema>;
export type Client = typeof clients.$inferSelect;

// Stories table
export const stories = pgTable("stories", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  // Exactly one of clientId / leadId is set (database check): work for a client, or on a lead before the sale
  clientId: uuid("client_id").references(() => clients.id, { onDelete: 'cascade' }),
  leadId: uuid("lead_id").references(() => leads.id, { onDelete: 'cascade' }),
  title: text("title").notNull(),
  description: text("description").notNull().default(''),
  assignedTo: varchar("assigned_to", { length: 255 }).references(() => users.id, { onDelete: 'set null' }),
  priority: text("priority").notNull().default('Medium'),
  // Who gave it to the assignee: whoever created it or last changed the assignee (repeating copies: the task's creator)
  assignedBy: varchar("assigned_by", { length: 255 }),
  // When the assignee accepted work that somebody else gave them (null = waiting in "Assigned to me").
  // Self-made stories and repeating copies are accepted straight away.
  acceptedAt: timestamp("accepted_at"),
  estimatedEffortHours: integer("estimated_effort_hours").default(0).notNull(),
  actualHoursSpent: numeric("actual_hours_spent").default('0'),
  dueDate: timestamp("due_date").notNull(),
  status: text("status").notNull().default('To Do'),
  progressPercent: integer("progress_percent").default(0).notNull(),
  person: text("person").notNull().default(''),
  tags: text("tags").array().default(sql`ARRAY[]::text[]`).notNull(),
  // Set on stories created from a repeating task; one story per rule, person and day
  recurringTaskId: uuid("recurring_task_id"),
  occurrenceDate: varchar("occurrence_date", { length: 10 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (t) => [unique("stories_recurring_occurrence_key").on(t.recurringTaskId, t.assignedTo, t.occurrenceDate)]);

export const insertStorySchema = createInsertSchema(stories).omit({ id: true, createdAt: true, updatedAt: true });
export const updateStorySchema = insertStorySchema.partial();
export type InsertStory = z.infer<typeof insertStorySchema>;
export type UpdateStory = z.infer<typeof updateStorySchema>;
export type Story = typeof stories.$inferSelect;

// Daily sales numbers (one report per person, product and day; also one per story)
export const salesReports = pgTable("sales_reports", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  storyId: uuid("story_id").references(() => stories.id, { onDelete: 'set null' }),
  userId: varchar("user_id", { length: 255 }).references(() => users.id, { onDelete: 'set null' }),
  userName: text("user_name").notNull().default(''),
  reportDate: varchar("report_date", { length: 10 }).notNull(), // India date the numbers are for
  product: text("product").notNull().default('razorveda'),
  calls: integer("calls"),
  connected: integer("connected"), // "CD"
  followUps: integer("follow_ups"),
  converted: integer("converted"), // customers converted (not the same as orders taken)
  orders: integer("orders"),
  orderValue: numeric("order_value", { precision: 14, scale: 2 }),
  demosBooked: integer("demos_booked"),
  demosDone: integer("demos_done"),
  targetValue: numeric("target_value", { precision: 14, scale: 2 }),
  reason: text("reason"),
  notes: text("notes"),
  source: text("source").notNull().default('form'), // form | comment (imported from an older comment)
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (t) => [
  uniqueIndex("sales_reports_story_key").on(t.storyId),
  uniqueIndex("sales_reports_person_day_key").on(t.userId, t.product, t.reportDate),
  index("idx_sales_reports_date").on(t.reportDate),
]);
export type SalesReport = typeof salesReports.$inferSelect;

// ---- Lead Desk: the Sales team's calling workspace ----
export const salesLeads = pgTable("sales_leads", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  phone: text("phone").notNull(),
  phoneKey: text("phone_key").notNull(), // digits only, +91 / 0 removed: one lead per phone
  altPhone: text("alt_phone"),
  email: text("email"),
  company: text("company"),
  source: text("source").notNull().default('Other'),
  campaign: text("campaign"),
  formAnswers: text("form_answers"),
  receivedOn: varchar("received_on", { length: 10 }),
  ownerId: varchar("owner_id", { length: 255 }).references(() => users.id, { onDelete: 'set null' }),
  ownerName: text("owner_name"),
  status: text("status").notNull().default('New'),
  temperature: text("temperature"),
  nextFollowUpAt: timestamp("next_follow_up_at", { withTimezone: true }),
  nextAction: text("next_action"),
  demoAt: timestamp("demo_at", { withTimezone: true }), // the exact time of the booked demo
  demoById: varchar("demo_by_id", { length: 255 }).references(() => users.id, { onDelete: 'set null' }),
  demoByName: text("demo_by_name"),
  nextStep: text("next_step"), // what the next contact is FOR
  attemptsSinceConnect: integer("attempts_since_connect").notNull().default(0), // calls in a row that did not get through
  demoEventId: text("demo_event_id"), // the Google Calendar event of a booked demo
  demoEventLink: text("demo_event_link"),
  demoReminderStage: integer("demo_reminder_stage").notNull().default(0), // 0 none, 1 an hour before, 2 fifteen minutes before, 3 demo time
  frequency: integer("frequency").notNull().default(0), // touches logged (calls, WhatsApp, demos, notes)
  connectedCount: integer("connected_count").notNull().default(0),
  lastTouchAt: timestamp("last_touch_at", { withTimezone: true }),
  lastOutcome: text("last_outcome"),
  wonAt: timestamp("won_at", { withTimezone: true }),
  importId: uuid("import_id"),
  createdBy: varchar("created_by", { length: 255 }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  uniqueIndex("sales_leads_phone_key").on(t.phoneKey),
  index("idx_sales_leads_owner").on(t.ownerId),
  index("idx_sales_leads_status").on(t.status),
  index("idx_sales_leads_follow_up").on(t.nextFollowUpAt),
]);
export type SalesLead = typeof salesLeads.$inferSelect;

export const salesLeadActivities = pgTable("sales_lead_activities", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  leadId: uuid("lead_id").references(() => salesLeads.id, { onDelete: 'cascade' }).notNull(),
  userId: varchar("user_id", { length: 255 }).references(() => users.id, { onDelete: 'set null' }),
  userName: text("user_name").notNull().default(''),
  at: timestamp("at", { withTimezone: true }).defaultNow().notNull(), // stamped by the server when saved
  kind: text("kind").notNull().default('call'), // call | whatsapp | demo | note | import
  outcome: text("outcome"),
  note: text("note"),
  statusAfter: text("status_after"),
  temperatureAfter: text("temperature_after"),
  nextFollowUpAt: timestamp("next_follow_up_at", { withTimezone: true }),
  demoAt: timestamp("demo_at", { withTimezone: true }),
  nextStep: text("next_step"),
  source: text("source").notNull().default('app'), // app | import
}, (t) => [
  index("idx_sales_lead_activities_lead").on(t.leadId, t.at),
  index("idx_sales_lead_activities_user_day").on(t.userId, t.at),
  index("idx_sales_lead_activities_at").on(t.at),
]);
export type SalesLeadActivity = typeof salesLeadActivities.$inferSelect;

export const salesLeadImports = pgTable("sales_lead_imports", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id", { length: 255 }).references(() => users.id, { onDelete: 'set null' }),
  userName: text("user_name").notNull().default(''),
  fileName: text("file_name"),
  mode: text("mode").notNull().default('file'),
  rowsRead: integer("rows_read").notNull().default(0),
  added: integer("added").notNull().default(0),
  duplicates: integer("duplicates").notNull().default(0),
  skipped: integer("skipped").notNull().default(0),
  report: jsonb("report"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// Comments table
export const comments = pgTable("comments", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  storyId: uuid("story_id").references(() => stories.id, { onDelete: 'cascade' }).notNull(),
  authorId: varchar("author_id", { length: 255 }).notNull(),
  authorName: varchar("author_name", { length: 255 }),
  body: text("body").notNull(),
  isSystem: boolean("is_system").default(false).notNull(),
  attachmentName: text("attachment_name"),
  attachmentType: text("attachment_type"),
  attachmentData: text("attachment_data"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  editedAt: timestamp("edited_at"),
}, (table) => [index("idx_comments_story_id").on(table.storyId)]);

export const insertCommentSchema = createInsertSchema(comments).omit({ id: true, createdAt: true, editedAt: true });
export type InsertComment = z.infer<typeof insertCommentSchema>;
export type Comment = typeof comments.$inferSelect;

// Activity Log table
export const activityLog = pgTable("activity_log", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  entityType: text("entity_type").notNull(),
  entityId: text("entity_id").notNull(),
  action: text("action").notNull(),
  userId: varchar("user_id", { length: 255 }).references(() => users.id, { onDelete: 'cascade' }).notNull(),
  details: text("details").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertActivityLogSchema = createInsertSchema(activityLog).omit({ id: true, createdAt: true });
export type InsertActivityLog = z.infer<typeof insertActivityLogSchema>;
export type ActivityLog = typeof activityLog.$inferSelect;

// Invoices table
export const invoices = pgTable("invoices", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  clientId: uuid("client_id").references(() => clients.id, { onDelete: 'cascade' }).notNull(),
  label: text("label").notNull(),
  amount: numeric("amount").notNull(),
  issuedOn: timestamp("issued_on").defaultNow().notNull(),
  status: text("status").notNull().default('pending'),
  fileName: text("file_name"),
  fileType: text("file_type"),
  fileData: text("file_data"),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertInvoiceSchema = createInsertSchema(invoices).omit({ id: true, createdAt: true, updatedAt: true });
export const updateInvoiceSchema = insertInvoiceSchema.partial();
export type InsertInvoice = z.infer<typeof insertInvoiceSchema>;
export type UpdateInvoice = z.infer<typeof updateInvoiceSchema>;
export type Invoice = typeof invoices.$inferSelect;

// Founder Investments table (for tracking co-founder investments in the company)
export const founderInvestments = pgTable("founder_investments", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id", { length: 255 }).references(() => users.id, { onDelete: 'cascade' }).notNull(),
  amount: numeric("amount").notNull(),
  description: text("description"),
  investedOn: timestamp("invested_on").defaultNow().notNull(),
  fileName: text("file_name"),
  fileType: text("file_type"),
  fileData: text("file_data"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertFounderInvestmentSchema = createInsertSchema(founderInvestments).omit({ id: true, createdAt: true, updatedAt: true });
export const updateFounderInvestmentSchema = insertFounderInvestmentSchema.partial();
export type InsertFounderInvestment = z.infer<typeof insertFounderInvestmentSchema>;
export type UpdateFounderInvestment = z.infer<typeof updateFounderInvestmentSchema>;
export type FounderInvestment = typeof founderInvestments.$inferSelect;

// Internal Documents table (for co-founders to store company documents)
export const internalDocuments = pgTable("internal_documents", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  title: text("title").notNull(),
  description: text("description"),
  category: text("category").notNull().default('General'),
  uploadedById: varchar("uploaded_by_id", { length: 255 }).references(() => users.id, { onDelete: 'cascade' }).notNull(),
  fileName: text("file_name"),
  fileType: text("file_type"),
  fileData: text("file_data"),
  externalLink: text("external_link"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertInternalDocumentSchema = createInsertSchema(internalDocuments).omit({ id: true, createdAt: true, updatedAt: true });
export const updateInternalDocumentSchema = insertInternalDocumentSchema.partial();
export type InsertInternalDocument = z.infer<typeof insertInternalDocumentSchema>;
export type UpdateInternalDocument = z.infer<typeof updateInternalDocumentSchema>;
export type InternalDocument = typeof internalDocuments.$inferSelect;

// Sent Emails table (to track emails generated/sent from stories)
export const sentEmails = pgTable("sent_emails", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  storyId: uuid("story_id").references(() => stories.id, { onDelete: 'cascade' }).notNull(),
  clientId: uuid("client_id").references(() => clients.id, { onDelete: 'cascade' }), // null for a lead's story
  sentById: varchar("sent_by_id", { length: 255 }).references(() => users.id, { onDelete: 'cascade' }).notNull(),
  recipientEmail: text("recipient_email"),
  recipientName: text("recipient_name"),
  subject: text("subject").notNull(),
  body: text("body").notNull(),
  status: text("status").notNull().default('drafted'),
  sentAt: timestamp("sent_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertSentEmailSchema = createInsertSchema(sentEmails).omit({ id: true, createdAt: true });
export type InsertSentEmail = z.infer<typeof insertSentEmailSchema>;
export type SentEmail = typeof sentEmails.$inferSelect;

// Leads table (sales pipeline before becoming a client)
export const leads = pgTable("leads", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  contactName: text("contact_name"),
  contactEmail: text("contact_email"),
  contactPhone: text("contact_phone"),
  industry: text("industry"),
  stage: text("stage").notNull().default('New'),
  estimatedValue: numeric("estimated_value").default('0'),
  notes: text("notes"),
  // NOT NULL in the production database; a lead must always have an owner
  ownerId: varchar("owner_id", { length: 255 }).notNull().references(() => users.id),
  assignedTo: varchar("assigned_to", { length: 255 }).references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertLeadSchema = createInsertSchema(leads).omit({ id: true, createdAt: true, updatedAt: true });
export const updateLeadSchema = createInsertSchema(leads).omit({ id: true, createdAt: true }).partial();
export type InsertLead = z.infer<typeof insertLeadSchema>;
export type UpdateLead = z.infer<typeof updateLeadSchema>;
export type Lead = typeof leads.$inferSelect;

// Revenue Targets table (monthly targets set by owner)
export const revenueTargets = pgTable("revenue_targets", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  period: text("period").notNull(), // YYYY-MM
  targetAmount: numeric("target_amount").notNull(),
  ownerId: varchar("owner_id", { length: 255 }).references(() => users.id, { onDelete: 'cascade' }).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertRevenueTargetSchema = createInsertSchema(revenueTargets).omit({ id: true, createdAt: true });
export const updateRevenueTargetSchema = insertRevenueTargetSchema.partial();
export type InsertRevenueTarget = z.infer<typeof insertRevenueTargetSchema>;
export type UpdateRevenueTarget = z.infer<typeof updateRevenueTargetSchema>;
export type RevenueTarget = typeof revenueTargets.$inferSelect;

// Client Communications table (call/meeting/email log)
export const clientCommunications = pgTable("client_communications", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  clientId: uuid("client_id").references(() => clients.id, { onDelete: 'cascade' }).notNull(),
  type: text("type").notNull().default('call'), // call | meeting | email | note | whatsapp
  summary: text("summary").notNull(),
  loggedBy: text("logged_by").notNull(),
  loggedAt: timestamp("logged_at").defaultNow().notNull(),
});

export const insertClientCommunicationSchema = createInsertSchema(clientCommunications).omit({ id: true, loggedAt: true });
export const updateClientCommunicationSchema = insertClientCommunicationSchema.partial();
export type InsertClientCommunication = z.infer<typeof insertClientCommunicationSchema>;
export type ClientCommunication = typeof clientCommunications.$inferSelect;

// Announcements table (owner posts notices visible to all)
export const announcements = pgTable("announcements", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  title: text("title").notNull(),
  body: text("body").notNull(),
  postedBy: text("posted_by").notNull(),
  isPinned: boolean("is_pinned").default(false).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertAnnouncementSchema = createInsertSchema(announcements).omit({ id: true, createdAt: true, updatedAt: true });
export const updateAnnouncementSchema = insertAnnouncementSchema.partial();
export type InsertAnnouncement = z.infer<typeof insertAnnouncementSchema>;
export type UpdateAnnouncement = z.infer<typeof updateAnnouncementSchema>;
export type Announcement = typeof announcements.$inferSelect;

export const salaryRecords = pgTable("salary_records", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  employeeId: varchar("employee_id", { length: 255 }).references(() => users.id, { onDelete: 'cascade' }).notNull(),
  baseSalary: numeric("base_salary").notNull(),
  period: varchar("period", { length: 255 }).notNull(),
  notes: text("notes"),
  createdBy: varchar("created_by", { length: 255 }).references(() => users.id, { onDelete: 'cascade' }).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  disbursedAt: date("disbursed_at"),
  receiptFileName: varchar("receipt_file_name", { length: 255 }),
  receiptFileData: text("receipt_file_data"),
});

export const insertSalaryRecordSchema = createInsertSchema(salaryRecords).omit({ id: true, createdAt: true, updatedAt: true });
export const updateSalaryRecordSchema = insertSalaryRecordSchema.partial();
export type InsertSalaryRecord = z.infer<typeof insertSalaryRecordSchema>;
export type UpdateSalaryRecord = z.infer<typeof updateSalaryRecordSchema>;
export type SalaryRecord = typeof salaryRecords.$inferSelect;

export const incentives = pgTable("incentives", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  employeeId: varchar("employee_id", { length: 255 }).references(() => users.id, { onDelete: 'cascade' }).notNull(),
  amount: numeric("amount").notNull(),
  type: text("type").notNull().default("bonus"),
  description: text("description"),
  period: varchar("period", { length: 255 }).notNull(),
  notes: text("notes"),
  createdBy: varchar("created_by", { length: 255 }).references(() => users.id, { onDelete: 'cascade' }).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  disbursedAt: date("disbursed_at"),
  receiptFileName: varchar("receipt_file_name", { length: 255 }),
  receiptFileData: text("receipt_file_data"),
});

export const insertIncentiveSchema = createInsertSchema(incentives).omit({ id: true, createdAt: true });
export const updateIncentiveSchema = insertIncentiveSchema.partial();
export type InsertIncentive = z.infer<typeof insertIncentiveSchema>;
export type UpdateIncentive = z.infer<typeof updateIncentiveSchema>;
export type Incentive = typeof incentives.$inferSelect;

// Lead Comments table
export const leadComments = pgTable("lead_comments", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  leadId: uuid("lead_id").references(() => leads.id, { onDelete: 'cascade' }).notNull(),
  authorId: varchar("author_id", { length: 255 }).notNull(),
  authorName: varchar("author_name", { length: 255 }),
  body: text("body").notNull(),
  isSystem: boolean("is_system").default(false).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => [index("idx_lead_comments_lead_id").on(table.leadId)]);

export const insertLeadCommentSchema = createInsertSchema(leadComments).omit({ id: true, createdAt: true });
export type InsertLeadComment = z.infer<typeof insertLeadCommentSchema>;
export type LeadComment = typeof leadComments.$inferSelect;

// Repeating tasks: a rule that creates a fresh story every day / week / month (founders manage these)
export const recurringTasks = pgTable("recurring_tasks", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  clientId: uuid("client_id").references(() => clients.id, { onDelete: 'cascade' }),
  leadId: uuid("lead_id").references(() => leads.id, { onDelete: 'cascade' }),
  title: text("title").notNull(),
  description: text("description").notNull().default(''),
  priority: text("priority").notNull().default('Medium'),
  repeat: text("repeat").notNull(), // daily | weekly | monthly
  weekday: integer("weekday"), // 0 = Sunday, for weekly (older rules: one day)
  weekdays: integer("weekdays").array(), // 0 = Sunday, for weekly: every chosen day (newer rules)
  monthDay: integer("month_day"), // 1-31, for monthly
  dueTime: varchar("due_time", { length: 5 }), // HH:MM India time; null = end of day
  startDate: varchar("start_date", { length: 10 }).notNull(),
  endDate: varchar("end_date", { length: 10 }),
  active: boolean("active").default(true).notNull(),
  assigneeIds: text("assignee_ids").array().default(sql`ARRAY[]::text[]`).notNull(),
  team: text("team"), // when set, every current member of this team
  excludeIds: text("exclude_ids").array().default(sql`ARRAY[]::text[]`).notNull(), // people in that team who do NOT get it (e.g. the team head)
  createdBy: varchar("created_by", { length: 255 }).references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// A repeating copy removed for one day ("Skip today"): never created again for that person and day
export const recurringSkips = pgTable("recurring_skips", {
  recurringTaskId: uuid("recurring_task_id").references(() => recurringTasks.id, { onDelete: 'cascade' }).notNull(),
  userId: varchar("user_id", { length: 255 }).notNull(),
  occurrenceDate: varchar("occurrence_date", { length: 10 }).notNull(),
  skippedBy: varchar("skipped_by", { length: 255 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [primaryKey({ columns: [t.recurringTaskId, t.userId, t.occurrenceDate] })]);

// An @mention the person marked "Done" (no reply needed)
export const mentionDone = pgTable("mention_done", {
  commentId: uuid("comment_id").references(() => comments.id, { onDelete: 'cascade' }).notNull(),
  userId: varchar("user_id", { length: 255 }).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [primaryKey({ columns: [t.commentId, t.userId] })]);

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date");
export const recurringTaskInputSchema = z.object({
  clientId: z.string().uuid("Choose a client or lead").nullable().optional(),
  leadId: z.string().uuid("Choose a client or lead").nullable().optional(),
  title: z.string().trim().min(1, "Give the task a title").max(200),
  description: z.string().trim().max(5000).default(''),
  priority: z.enum(['Low', 'Medium', 'High']).default('Medium'),
  repeat: z.enum(['daily', 'weekly', 'monthly']),
  weekday: z.coerce.number().int().min(0).max(6).nullable().optional(),
  weekdays: z.array(z.coerce.number().int().min(0).max(6)).max(7).nullable().optional(),
  monthDay: z.coerce.number().int().min(1).max(31).nullable().optional(),
  dueTime: z.string().regex(/^\d{2}:\d{2}$/, "Use a time like 19:00").nullable().optional(),
  startDate: ymd.optional(),
  endDate: ymd.nullable().optional(),
  active: z.boolean().optional(),
  assigneeIds: z.array(z.string()).default([]),
  team: z.string().nullable().optional(),
  excludeIds: z.array(z.string()).default([]),
}).superRefine((v, ctx) => {
  if (!v.clientId === !v.leadId) ctx.addIssue({ code: 'custom', message: 'Choose a client or a lead', path: ['clientId'] });
  if (v.repeat === 'weekly' && !(v.weekdays && v.weekdays.length) && (v.weekday === null || v.weekday === undefined)) ctx.addIssue({ code: 'custom', message: 'Pick at least one day', path: ['weekdays'] });
  if (v.repeat === 'monthly' && !v.monthDay) ctx.addIssue({ code: 'custom', message: 'Pick the day of the month', path: ['monthDay'] });
  if (!v.team && v.assigneeIds.length === 0) ctx.addIssue({ code: 'custom', message: 'Choose who this is for (a person or a whole team)', path: ['assigneeIds'] });
  if (v.endDate && v.startDate && v.endDate < v.startDate) ctx.addIssue({ code: 'custom', message: 'The end date is before the start date', path: ['endDate'] });
});
export type RecurringTaskInput = z.infer<typeof recurringTaskInputSchema>;
export type RecurringTask = typeof recurringTasks.$inferSelect;

// Personal notifications (one row per recipient). Shown under the bell and as a pop-up when a new one arrives.
export const notifications = pgTable("notifications", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id", { length: 255 }).references(() => users.id, { onDelete: 'cascade' }).notNull(),
  type: text("type").notNull(), // request_submitted | request_pending | request_decided | request_decided_fyi
  title: text("title").notNull(),
  message: text("message").notNull().default(''),
  link: text("link"), // in-app path to open when clicked
  entityType: text("entity_type"), // 'request'
  entityId: text("entity_id"), // the request this is about, so it can be cleared when decided or withdrawn
  isRead: boolean("is_read").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [index("idx_notifications_user").on(t.userId, t.createdAt), index("idx_notifications_entity").on(t.entityId)]);
export type Notification = typeof notifications.$inferSelect;
export type InsertNotification = typeof notifications.$inferInsert;

// Employee services: leave, work from home and overtime, raised by the employee and approved by a founder, the chief of staff or HR
export const employeeRequests = pgTable("employee_requests", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id", { length: 255 }).references(() => users.id, { onDelete: 'cascade' }).notNull(),
  type: text("type").notNull(), // leave | wfh | ot
  startDate: varchar("start_date", { length: 10 }).notNull(),
  endDate: varchar("end_date", { length: 10 }).notNull(),
  hours: numeric("hours"), // overtime only
  reason: text("reason").notNull(),
  status: text("status").notNull().default('pending'), // pending | approved | rejected
  decidedBy: varchar("decided_by", { length: 255 }),
  decisionNote: text("decision_note"),
  decidedAt: timestamp("decided_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [index("idx_employee_requests_user").on(t.userId), index("idx_employee_requests_dates").on(t.startDate)]);

export const employeeRequestInputSchema = z.object({
  type: z.enum(['leave', 'wfh', 'ot']),
  startDate: ymd,
  endDate: ymd.optional(),
  hours: z.coerce.number().positive("Enter the overtime hours").max(16, "That is more than 16 hours").optional(),
  reason: z.string().trim().min(3, "Please give a reason").max(1000),
}).superRefine((v, ctx) => {
  if (v.type === 'ot' && !v.hours) ctx.addIssue({ code: 'custom', message: 'Enter the overtime hours', path: ['hours'] });
  if (v.type !== 'ot' && v.endDate && v.endDate < v.startDate) ctx.addIssue({ code: 'custom', message: 'The end date is before the start date', path: ['endDate'] });
});
export type EmployeeRequestInput = z.infer<typeof employeeRequestInputSchema>;
export type EmployeeRequest = typeof employeeRequests.$inferSelect;

// Manual present/absent marks (one per person and day). No mark = worked out from the person's daily stories.
export const attendanceMarks = pgTable("attendance_marks", {
  userId: varchar("user_id", { length: 255 }).notNull().references(() => users.id, { onDelete: 'cascade' }),
  markDate: varchar("mark_date", { length: 10 }).notNull(),
  mark: text("mark").notNull(), // absent | present
  markedBy: varchar("marked_by", { length: 255 }),
  markedByName: text("marked_by_name"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.markDate] })]);
export type AttendanceMark = typeof attendanceMarks.$inferSelect;
