import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage.js";
import { setupGoogleAuth, isAuthenticated, requireRole } from "./googleAuth.js";
import { perms, isRole, ROLES, canDecideRequest, canSeeStory, canDeleteStory, teamMatesOf, isAssignedByOther } from "../shared/roles.js";
import { insertUserSchema, insertClientSchema, updateClientSchema, insertStorySchema, updateStorySchema, insertCommentSchema, insertActivityLogSchema, insertInvoiceSchema, updateInvoiceSchema, insertFounderInvestmentSchema, updateFounderInvestmentSchema, updateUserProfileSchema, insertSentEmailSchema, insertInternalDocumentSchema, updateInternalDocumentSchema, insertLeadSchema, updateLeadSchema, insertRevenueTargetSchema, updateRevenueTargetSchema, insertClientCommunicationSchema, insertAnnouncementSchema, updateAnnouncementSchema, insertSalaryRecordSchema, updateSalaryRecordSchema, insertIncentiveSchema, updateIncentiveSchema, insertLeadCommentSchema } from "../shared/schema.js";
import { sendDeadlineReminders, sendEmail, isEmailConfigured } from "./emailService.js";
import { ZodError } from "zod";
import { computeOverview, nameOf } from "./lib/overview.js";
import { isPeriod, periodRange, istDate, addDays, endOfDayIfDateOnly, type Period } from "../shared/istDate.js";
import { isTeam } from "../shared/teams.js";
import { salesReportInputSchema, guessProduct, mergeTeam, productLabel, deskDayNumbers } from "../shared/sales.js";
import { phoneKey, deskActivityInputSchema, deskLeadInputSchema, followUpProblem, stageProblem, isDemoHost, isClosed, type ParsedLead } from "../shared/leadDesk.js";
import { isWorkPattern } from "../shared/schedule.js";
import { attendanceStatus, type AttRow, type AttMark, type AttStatus } from "../shared/attendance.js";
import { recurringTaskInputSchema, employeeRequestInputSchema } from "../shared/schema.js";
import { generateRecurringStories, generateNextOccurrences } from "./lib/recurring.js";
import { eventsHandler, broadcastOnWrite } from "./lib/live.js";
import { calendarConfigured, upsertDemoEvent, deleteDemoEvent } from "./lib/googleCalendar.js";
import { notifyRequestRaised, notifyRequestDecided, clearWithdrawn, personName as fullNameOf } from "./lib/notify.js";
import { analyzeProposal, generateStatusEmail } from "./ai.js";

import multer from "multer";
import { saveFile, createDownloadUrl, isValidStoredName, originalNameOf, isUploadBucket, removeStoredFiles } from "./lib/fileStorage.js";

const ALLOWED_UPLOAD_TYPES: Record<string, string[]> = {
  ".pdf": ["application/pdf"],
  ".doc": ["application/msword"],
  ".docx": ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  ".xls": ["application/vnd.ms-excel"],
  ".xlsx": ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
  ".ppt": ["application/vnd.ms-powerpoint"],
  ".pptx": ["application/vnd.openxmlformats-officedocument.presentationml.presentation"],
  ".txt": ["text/plain"],
  ".csv": ["text/csv", "text/plain", "application/vnd.ms-excel"],
  ".png": ["image/png"],
  ".jpg": ["image/jpeg"],
  ".jpeg": ["image/jpeg"],
  ".webp": ["image/webp"],
  ".gif": ["image/gif"],
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB limit
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    const ext = ("." + (file.originalname.split(".").pop() || "")).toLowerCase();
    const allowedMimes = ALLOWED_UPLOAD_TYPES[ext];
    if (!allowedMimes || !allowedMimes.includes(file.mimetype)) {
      return cb(new Error("File type not allowed"));
    }
    cb(null, true);
  },
});

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  // Setup Google OAuth FIRST - this sets up session middleware
  await setupGoogleAuth(app);

  // Live updates: any successful write tells every open tab to refresh what it shows
  app.use("/api", broadcastOnWrite);
  app.get("/api/events", isAuthenticated, eventsHandler);

  // Malformed ids in the URL are "not found", not a database error
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  app.param(['storyId', 'clientId', 'leadId', 'deskId'], (_req, res, next, value) => {
    if (!UUID_RE.test(String(value))) return res.status(404).json({ error: "Not found" });
    next();
  });

  const isFounder = perms.isFounder;
  const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
  const legacyRoleColumn = (userType: string) => (userType === 'founder' ? 'admin' : 'editor');
  // A team lead also sees the stories of everyone in their team; for every other role this is empty.
  const teamMatesFor = async (user: any) => (perms.isTeamLead(user) ? teamMatesOf(user, await storage.getAllUsers()) : []);
  const requirePayrollView = requireRole(perms.viewPayroll, "Access denied. Founder, Chief of Staff or Accountant role required.");
  const requirePayrollEdit = requireRole(perms.editPayroll, "Access denied. Founder, Chief of Staff or Accountant role required.");
  const requireTeamManager = requireRole(perms.manageTeam, "Access denied. Founder or Chief of Staff role required.");

  // File URLs that belong to a client (proposal, invoice files, story comment attachments).
  // Gathered before a client is removed, because their database rows disappear with it.
  const collectClientFileUrls = async (clientId: string) => {
    const [client, invoices, clientStories] = await Promise.all([
      storage.getClient(clientId),
      storage.getInvoicesByClient(clientId),
      storage.getStoriesByClient(clientId),
    ]);
    const attachments = (await Promise.all(clientStories.map((st) => storage.getCommentsByStory(st.id)))).flat().map((c) => c.attachmentData);
    return [client?.proposalFileData, ...invoices.map((i) => i.fileData), ...attachments];
  };

  // Comment attachments of a lead's stories (their rows disappear from the database with the lead)
  const collectLeadFileUrls = async (leadStories: { id: string }[]) =>
    (await Promise.all(leadStories.map((st) => storage.getCommentsByStory(st.id)))).flat().map((c) => c.attachmentData);

  // Revenue fields are finance-only (founder, accountant); everyone else's writes to them are dropped
  const stripRevenueFields = (body: any, user: any) => {
    if (perms.viewFinance(user) || !body || typeof body !== 'object') return body;
    const { expectedRevenue, revenueTotal, ...rest } = body;
    return rest;
  };


  // Secure Upload Endpoint - MUST be after setupGoogleAuth for session/auth to work
  app.post("/api/upload", (req: any, res, next) => {
    if (!req.isAuthenticated()) {
      return res.status(401).json({ error: "Unauthorized" });
    }
    next();
  }, (req: any, res, next) => {
    upload.single("file")(req, res, (err: any) => {
      if (err) return res.status(400).json({ error: err.message || "Invalid upload" });
      next();
    });
  }, async (req: any, res) => {

    if (!req.file) {
      return res.status(400).json({ error: "No file uploaded" });
    }

    const { bucket } = req.body;
    if (!isUploadBucket(bucket)) {
      return res.status(400).json({ error: "Invalid or missing bucket name" });
    }

    // Invoices need finance access, internal documents are founder-only, matching their API routes
    if ((bucket === 'invoices' && !perms.viewFinance(req.user)) || (bucket === 'documents' && !perms.manageInternal(req.user))) {
      return res.status(403).json({ error: "Access denied for this bucket" });
    }

    try {
      const result = await saveFile({
        bucket,
        fileName: req.file.originalname,
        mimeType: req.file.mimetype,
        buffer: req.file.buffer,
      });

      res.json(result);
    } catch (error: any) {
      console.error('Upload error:', error);
      res.status(500).json({ error: "Failed to store the uploaded file" });
    }
  });

  // Authenticated file download. Buckets are private: after the role check we redirect to a 60-second signed URL.
  app.get("/api/files/:bucket/:file", isAuthenticated, async (req: any, res) => {
    const { bucket, file } = req.params;

    if (!isUploadBucket(bucket) || !isValidStoredName(file)) {
      return res.status(404).json({ error: "File not found" });
    }
    if ((bucket === 'invoices' && !perms.viewFinance(req.user)) || (bucket === 'documents' && !perms.manageInternal(req.user))) {
      return res.status(403).json({ error: "Access denied" });
    }

    try {
      // ?download=1 always saves the file (original name); otherwise images and PDFs open in the browser
      const inlineOk = /\.(pdf|png|jpe?g|gif|webp)$/i.test(originalNameOf(file));
      const url = await createDownloadUrl(bucket, file, req.query.download === '1' || !inlineOk);
      if (!url) {
        return res.status(404).json({ error: "File not found" });
      }
      res.setHeader("Cache-Control", "private, no-store");
      res.redirect(302, url);
    } catch (error) {
      console.error('File download error:', error);
      res.status(500).json({ error: "Failed to open the file" });
    }
  });

  // Auth routes - get current user
  app.get("/api/auth/user", isAuthenticated, async (req: any, res) => {
    try {
      res.json(req.user);
    } catch (error) {
      console.error("Error fetching user:", error);
      res.status(500).json({ message: "Failed to fetch user" });
    }
  });

  // Clients (all protected with authentication)
  app.get("/api/clients", isAuthenticated, async (req: any, res) => {
    try {
      const clientsList = await storage.getClients();
      const userIsCoFounder = perms.viewFinance(req.user);
      if (!userIsCoFounder) {
        const sanitized = clientsList.map(c => ({
          ...c,
          expectedRevenue: "0",
          revenueTotal: "0"
        }));
        return res.json(sanitized);
      }
      res.json(clientsList);
    } catch (error) {
      console.error('Get clients error:', error);
      res.status(500).json({ error: "Failed to fetch clients" });
    }
  });

  app.get("/api/clients/:id", isAuthenticated, async (req: any, res) => {
    try {
      const client = await storage.getClient(req.params.id);
      if (!client) {
        return res.status(404).json({ error: "Client not found" });
      }
      const userIsCoFounder = perms.viewFinance(req.user);
      if (!userIsCoFounder) {
        return res.json({
          ...client,
          expectedRevenue: "0",
          revenueTotal: "0"
        });
      }
      res.json(client);
    } catch (error) {
      console.error('Get client error:', error);
      res.status(500).json({ error: "Failed to fetch client" });
    }
  });

  app.get("/api/clients/:id/timeline", isAuthenticated, async (req: any, res) => {
    try {
      const clientId = req.params.id;
      
      const canSeeFinance = perms.viewFinance(req.user);
      const [allClientStories, clientInvoices, clientComms] = await Promise.all([
        storage.getStoriesByClient(clientId),
        canSeeFinance ? storage.getInvoicesByClient(clientId) : Promise.resolve([]),
        storage.getCommunicationsByClient(clientId),
      ]);
      const mates = await teamMatesFor(req.user);
      const clientStories = allClientStories.filter((s) => canSeeStory(req.user, s, mates));
      const allActivity = await storage.getActivityLogByEntities([
        clientId,
        ...clientStories.map(s => s.id),
        ...clientInvoices.map(i => i.id),
      ]);

      const storyIds = new Set(clientStories.map(s => s.id));
      
      const timeline: any[] = [];
      
      // Add stories
      clientStories.forEach(s => {
        timeline.push({ id: `story-${s.id}`, type: 'story', date: s.createdAt, data: s });
      });
      
      // Add invoices
      clientInvoices.forEach(i => {
        timeline.push({ id: `invoice-${i.id}`, type: 'invoice', date: i.createdAt, data: i });
      });
      
      // Add communications
      clientComms.forEach(c => {
        timeline.push({ id: `comm-${c.id}`, type: 'communication', date: c.loggedAt, data: c });
      });
      
      // Add relevant activity
      allActivity.forEach(a => {
        if (!canSeeFinance && a.entityType === 'invoice') return;
        if (
          (a.entityType === 'client' && a.entityId === clientId) ||
          (a.entityType === 'story' && storyIds.has(a.entityId)) ||
          (a.entityType === 'invoice' && clientInvoices.some(i => i.id === a.entityId))
        ) {
          timeline.push({ id: `activity-${a.id}`, type: 'activity', date: a.createdAt, data: a });
        }
      });
      
      // Sort by date descending
      timeline.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
      
      res.json(timeline);
    } catch (error) {
      console.error('Get timeline error:', error);
      res.status(500).json({ error: "Failed to fetch timeline" });
    }
  });

  app.post("/api/clients/:id/convert-to-lead", isAuthenticated, async (req: any, res) => {
    try {

      const client = await storage.getClient(req.params.id);
      if (!client) {
        return res.status(404).json({ error: "Client not found" });
      }

      // Lead creation and client removal happen in one transaction so a failure can't leave duplicates.
      // Stories move to the lead (with their attachments), so only the proposal and invoice files go.
      const invoices = await storage.getInvoicesByClient(req.params.id);
      const fileUrls = [client.proposalFileData, ...invoices.map((i) => i.fileData)];
      const lead = await storage.convertClientToLead(req.params.id, req.user.id);
      if (!lead) {
        return res.status(404).json({ error: "Client not found" });
      }
      await removeStoredFiles(fileUrls);

      await storage.createActivityLog({
        entityType: 'lead',
        entityId: lead.id,
        action: 'created',
        userId: req.user.id,
        details: `Converted client "${client.name}" back into a lead.`,
      });

      res.status(201).json(lead);
    } catch (error) {
      console.error('Convert client to lead error:', error);
      res.status(500).json({ error: "Failed to convert client to lead. Please try again." });
    }
  });

  // A lead became a client: its tasks, repeating tasks, comments and history move across
  app.post("/api/leads/:leadId/convert-to-client", isAuthenticated, async (req: any, res) => {
    try {
      const lead = await storage.getLead(req.params.leadId);
      if (!lead) return res.status(404).json({ error: "Lead not found" });
      const data = insertClientSchema.parse({ ...stripRevenueFields(req.body, req.user), ownerId: req.user.id });
      const client = await storage.convertLeadToClient(lead.id, data);
      if (!client) return res.status(404).json({ error: "Lead not found" });
      await storage.createActivityLog({ entityType: 'client', entityId: client.id, action: 'created', userId: req.user.id, details: `Converted lead "${lead.name}" into a client.` });
      res.status(201).json(client);
    } catch (error) {
      if (error instanceof ZodError) return res.status(400).json({ error: error.errors });
      console.error('Convert lead to client error:', error);
      res.status(500).json({ error: "Failed to convert the lead. Please try again." });
    }
  });

  app.post("/api/clients", isAuthenticated, async (req: any, res) => {
    try {
      const data = insertClientSchema.parse(stripRevenueFields(req.body, req.user));
      const client = await storage.createClient(data);

      // Log activity using server-side user from session
      if (req.user?.id) {
        await storage.createActivityLog({
          entityType: 'client',
          entityId: client.id,
          action: 'created',
          userId: req.user.id,
          details: `Created client: ${client.name}`,
        });
      }

      res.status(201).json(client);
    } catch (error) {
      if (error instanceof ZodError) {
        return res.status(400).json({ error: error.errors });
      }
      console.error('Create client error:', error);
      res.status(500).json({ error: "Failed to create client" });
    }
  });

  app.patch("/api/clients/:id", isAuthenticated, async (req: any, res) => {
    try {
      const data = updateClientSchema.parse(stripRevenueFields(req.body, req.user));
      const client = await storage.updateClient(req.params.id, data);

      if (!client) {
        return res.status(404).json({ error: "Client not found" });
      }

      if (req.user?.id) {
        await storage.createActivityLog({
          entityType: 'client',
          entityId: client.id,
          action: 'updated',
          userId: req.user.id,
          details: `Updated client: ${client.name}`,
        });
      }

      res.json(client);
    } catch (error) {
      if (error instanceof ZodError) {
        return res.status(400).json({ error: error.errors });
      }
      console.error('Update client error:', error);
      res.status(500).json({ error: "Failed to update client" });
    }
  });

  app.delete("/api/clients/:id", isAuthenticated, async (req: any, res) => {
    try {
      if (!perms.deleteClients(req.user)) {
        return res.status(403).json({ error: "Only founders can delete clients." });
      }
      const existing = await storage.getClient(req.params.id);
      // Collect file URLs first: the database rows cascade away with the client
      const fileUrls = await collectClientFileUrls(req.params.id);
      const success = await storage.deleteClient(req.params.id);
      if (!success) {
        return res.status(404).json({ error: "Client not found" });
      }
      await removeStoredFiles(fileUrls);
      await storage.createActivityLog({
        entityType: 'client',
        entityId: req.params.id,
        action: 'deleted',
        userId: req.user.id,
        details: `Deleted client: ${existing?.name || req.params.id}`,
      });
      res.status(204).send();
    } catch (error) {
      console.error('Delete client error:', error);
      res.status(500).json({ error: "Failed to delete client" });
    }
  });

  // Stories (all protected with authentication)
  // Only founders and the chief of staff see every story; everyone else only the ones assigned to them.
  // Anything addressed by story id answers 404 for a story the person may not see.
  // Emailing clients from a story: founders only for now (everyone else sees "Coming soon")
  const foundersOnlyEmail = (req: any, res: any, next: any) =>
    perms.isFounder(req.user) ? next() : res.status(403).json({ error: "Emailing is coming soon." });

  // Somebody gave a person a story: it waits for them under "Assigned to me" until they accept it
  const notifyAssigned = async (story: { id: string; title: string; assignedTo?: string | null; acceptedAt?: Date | null }, by: any) => {
    if (!story.assignedTo || story.assignedTo === by?.id || story.acceptedAt) return;
    try {
      await storage.createNotifications([{
        userId: story.assignedTo, type: "story_assigned", entityId: story.id, entityType: "story", link: "/global-kanban?board=assigned",
        title: `${fullNameOf(by)} assigned you a story`, message: `${story.title.slice(0, 160)} · accept it when you are ready`,
      }]);
    } catch (e: any) { console.warn('notifyAssigned failed:', e?.message || e); }
  };

  // A plain calendar date ("2026-11-19") means that day in India
  const asIndiaDate = (v: any) => new Date(typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v}T00:00:00+05:30` : v);

  const storyAccess = async (req: any, res: any, next: any) => {
    try {
      const story = await storage.getStory(req.params.id || req.params.storyId);
      if (!story || !canSeeStory(req.user, story, await teamMatesFor(req.user))) return res.status(404).json({ error: "Story not found" });
      next();
    } catch (error) {
      next(error);
    }
  };

  // Open a story and its comments: everyone who may work on it, plus anyone @mentioned in its comments
  // (they can read and reply, but not edit, accept or delete).
  const storyReadAccess = async (req: any, res: any, next: any) => {
    try {
      const story = await storage.getStory(req.params.id || req.params.storyId);
      if (story && (canSeeStory(req.user, story, await teamMatesFor(req.user)) || await storage.isMentionedOn(story.id, fullNameOf(req.user)))) return next();
      return res.status(404).json({ error: "Story not found" });
    } catch (error) {
      next(error);
    }
  };

  // A new comment: tell everyone @mentioned in it, and the story's assignee and assigner (never the writer)
  const notifyComment = async (story: any, comment: { body: string }, author: any) => {
    try {
      const people = await storage.getAllUsers();
      const text = comment.body.toLowerCase();
      const mentioned = people.filter((p) => {
        const name = fullNameOf(p).toLowerCase();
        return p.id !== author.id && name.length > 1 && text.includes('@' + name);
      });
      const mentionedIds = new Set(mentioned.map((p) => p.id));
      const watchers = Array.from(new Set([story.assignedTo, story.assignedBy].filter(Boolean) as string[]))
        .filter((id) => id !== author.id && !mentionedIds.has(id));
      const who = fullNameOf(author);
      const link = `/global-kanban?story=${story.id}`;
      const snippet = comment.body.replace(/\s+/g, ' ').slice(0, 160);
      await storage.createNotifications([
        ...mentioned.map((p) => ({ userId: p.id, type: 'mention', entityId: story.id, entityType: 'story', link, title: `${who} mentioned you`, message: `${story.title.slice(0, 60)}: ${snippet}` })),
        ...watchers.map((id) => ({ userId: id, type: 'story_comment', entityId: story.id, entityType: 'story', link, title: `${who} commented on a story`, message: `${story.title.slice(0, 60)}: ${snippet}` })),
      ]);
    } catch (e: any) { console.warn('notifyComment failed:', e?.message || e); }
  };

  // The browser reports errors that showed the "Something went wrong" screen, so they can be diagnosed later
  app.post("/api/client-error", isAuthenticated, (req: any, res) => {
    const clip = (v: unknown, n: number) => String(v ?? '').replace(/\s+/g, ' ').slice(0, n);
    console.warn(`Client error [${req.user?.firstName || req.user?.id}] ${clip(req.body?.where, 80)} ${clip(req.body?.url, 120)}: ${clip(req.body?.message, 400)}`);
    res.status(204).send();
  });

  app.get("/api/stories", isAuthenticated, async (req: any, res) => {
    try {
      const clientId = req.query.clientId as string | undefined;
      const [storiesList, mates] = await Promise.all([
        clientId ? storage.getStoriesByClient(clientId) : storage.getStories(),
        teamMatesFor(req.user),
      ]);
      // Finished repeating tasks older than a week would bury the boards; they stay in the history and the overview
      const weekAgo = Date.now() - 7 * 86400000;
      res.json(storiesList.filter((s) => canSeeStory(req.user, s, mates) && !(s.recurringTaskId && s.status === 'Done' && new Date(s.updatedAt).getTime() < weekAgo)));
    } catch (error) {
      console.error('Get stories error:', error);
      res.status(500).json({ error: "Failed to fetch stories" });
    }
  });

  app.get("/api/stories/:id", isAuthenticated, storyReadAccess, async (req: any, res) => {
    try {
      const story = await storage.getStory(req.params.id);
      if (!story) {
        return res.status(404).json({ error: "Story not found" });
      }
      res.json(story);
    } catch (error) {
      console.error('Get story error:', error);
      res.status(500).json({ error: "Failed to fetch story" });
    }
  });

  app.post("/api/stories", isAuthenticated, async (req: any, res) => {
    try {
      const body = {
        ...req.body,
        recurringTaskId: undefined, // only the repeating-task generator may link a story to a rule
        occurrenceDate: undefined,
        assignedBy: req.user?.id ?? null, // who gave it to the assignee (never taken from the browser)
        // Made for yourself = in My Work straight away; given to someone else = waits for them to accept
        acceptedAt: !req.body.assignedTo || req.body.assignedTo === req.user?.id ? new Date() : null,
        dueDate: req.body.dueDate ? endOfDayIfDateOnly(asIndiaDate(req.body.dueDate)) : new Date(),
      };
      const data = insertStorySchema.parse(body);
      if (!data.clientId === !data.leadId) return res.status(400).json({ error: "Choose a client or a lead." });
      if (data.leadId ? !(await storage.getLead(data.leadId)) : !(await storage.getClient(data.clientId!))) {
        return res.status(404).json({ error: data.leadId ? "Lead not found" : "Client not found" });
      }
      const story = await storage.createStory(data);
      await notifyAssigned(story, req.user);

      if (req.user?.id) {
        await storage.createActivityLog({
          entityType: 'story',
          entityId: story.id,
          action: 'created',
          userId: req.user.id,
          details: `Created story: ${story.title}`,
        });
      }

      res.status(201).json(story);
    } catch (error) {
      if (error instanceof ZodError) {
        return res.status(400).json({ error: error.errors });
      }
      console.error('Create story error:', error);
      res.status(500).json({ error: "Failed to create story" });
    }
  });

  app.patch("/api/stories/:id", isAuthenticated, storyAccess, async (req: any, res) => {
    try {
      const body = { ...req.body };
      delete body.recurringTaskId;
      delete body.occurrenceDate;
      delete body.assignedBy;
      delete body.acceptedAt;
      delete body.clientId; // a story stays with its client or lead; only converting moves it
      delete body.leadId;
      const before = await storage.getStory(req.params.id);
      // Giving the story to someone else records who did it; the new person has to accept it
      let reassigned = false;
      if (body.assignedTo !== undefined && before && (before.assignedTo ?? null) !== (body.assignedTo ?? null)) {
        reassigned = true;
        body.assignedBy = req.user.id;
        body.acceptedAt = !body.assignedTo || body.assignedTo === req.user.id ? new Date() : null;
      }
      // The assignee starting work on a waiting story accepts it
      if (!reassigned && before && !before.acceptedAt && before.assignedTo === req.user.id) body.acceptedAt = new Date();
      if (body.dueDate) {
        body.dueDate = endOfDayIfDateOnly(asIndiaDate(body.dueDate));
      }
      // The progress bar moves the story along: 100% = Done; any progress on a "To Do" story = In Progress;
      // dropping a Done story below 100% reopens it. An explicit status in the same save always wins.
      if (typeof body.progressPercent === 'number' && body.status === undefined) {
        const current = await storage.getStory(req.params.id);
        if (current) {
          const p = body.progressPercent;
          if (p >= 100 && current.status !== 'Done') body.status = 'Done';
          else if (p > 0 && p < 100 && current.status === 'To Do') body.status = 'In Progress';
          else if (p < 100 && current.status === 'Done') body.status = p > 0 ? 'In Progress' : 'To Do';
        }
      }
      // Marking a story Done fills the bar
      if (body.status === 'Done' && body.progressPercent === undefined) body.progressPercent = 100;
      const data = updateStorySchema.parse(body);
      const story = await storage.updateStory(req.params.id, data);

      if (!story) {
        return res.status(404).json({ error: "Story not found" });
      }
      if (reassigned) await notifyAssigned(story, req.user);


      if (req.user?.id) {
        await storage.createActivityLog({
          entityType: 'story',
          entityId: story.id,
          action: 'updated',
          userId: req.user.id,
          details: `Updated story: ${story.title}`,
        });
      }

      res.json(story);
    } catch (error) {
      if (error instanceof ZodError) {
        return res.status(400).json({ error: error.errors });
      }
      console.error('Update story error:', error);
      res.status(500).json({ error: "Failed to update story" });
    }
  });

  // ---- Lead Desk: the Sales team's calling workspace ----
  const requireDesk = (req: any, res: any, next: any) =>
    perms.leadDeskAccess(req.user) ? next() : res.status(403).json({ error: "The Lead Desk is for the Sales team, the Chief of Staff and founders." });
  const istStart = (ymd: string) => new Date(`${ymd}T00:00:00+05:30`);
  const ymdOk = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
  const nameKey = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
  const deskOwnerName = async (id: string | null) => (id ? (() => { const u = (allUsersCache ?? []).find((x) => x.id === id); return u ? fullNameOf(u) : null; })() : null);
  let allUsersCache: Awaited<ReturnType<typeof storage.getAllUsers>> | null = null;
  const withUsers = async () => { allUsersCache = await storage.getAllUsers(); return allUsersCache; };

  app.get("/api/desk/leads", isAuthenticated, requireDesk, async (_req: any, res) => {
    try { res.json(await storage.getDeskLeads()); } catch (e) { console.error('Desk leads error:', e); res.status(500).json({ error: "Failed to fetch leads" }); }
  });

  app.get("/api/desk/leads/:deskId", isAuthenticated, requireDesk, async (req: any, res) => {
    try {
      const lead = await storage.getDeskLead(req.params.deskId);
      if (!lead) return res.status(404).json({ error: "Lead not found" });
      res.json({ lead, activities: await storage.getDeskActivities(lead.id) });
    } catch (e) { console.error('Desk lead error:', e); res.status(500).json({ error: "Failed to fetch the lead" }); }
  });

  app.post("/api/desk/leads", isAuthenticated, requireDesk, async (req: any, res) => {
    try {
      const data = deskLeadInputSchema.parse(req.body);
      const key = phoneKey(data.phone);
      if (!key) return res.status(400).json({ error: "That phone number does not look right." });
      const dup = await storage.findDeskLeadByKey(key);
      if (dup) return res.status(409).json({ error: `This number is already in the Lead Desk as "${dup.name}".`, existingId: dup.id });
      await withUsers();
      const ownerId = data.ownerId && (allUsersCache ?? []).some((u) => u.id === data.ownerId) ? data.ownerId : req.user.id;
      const lead = await storage.createDeskLead({
        name: data.name, phone: data.phone, phoneKey: key, altPhone: data.altPhone, email: data.email, company: data.company, source: data.source || 'Other',
        campaign: data.campaign, formAnswers: data.formAnswers, temperature: data.temperature, receivedOn: istDate(), ownerId, ownerName: await deskOwnerName(ownerId), createdBy: req.user.id,
      });
      res.status(201).json(lead);
    } catch (e) {
      if (e instanceof ZodError) return res.status(400).json({ error: e.errors.map((x) => x.message).join('. ') });
      if (((e as any)?.code ?? (e as any)?.cause?.code) === '23505') return res.status(409).json({ error: "This number is already in the Lead Desk." });
      console.error('Create desk lead error:', e); res.status(500).json({ error: "Failed to add the lead" });
    }
  });

  app.patch("/api/desk/leads/:deskId", isAuthenticated, requireDesk, async (req: any, res) => {
    try {
      const data = deskLeadInputSchema.partial().parse(req.body);
      const patch: any = {};
      for (const k of ['name', 'altPhone', 'email', 'company', 'source', 'campaign', 'formAnswers', 'temperature'] as const) if ((data as any)[k] !== undefined) patch[k] = (data as any)[k];
      if (data.phone !== undefined) {
        const key = phoneKey(data.phone);
        if (!key) return res.status(400).json({ error: "That phone number does not look right." });
        const dup = await storage.findDeskLeadByKey(key);
        if (dup && dup.id !== req.params.deskId) return res.status(409).json({ error: `This number already belongs to "${dup.name}".`, existingId: dup.id });
        patch.phone = data.phone; patch.phoneKey = key;
      }
      if (data.ownerId !== undefined) {
        await withUsers();
        if (data.ownerId && !(allUsersCache ?? []).some((u) => u.id === data.ownerId)) return res.status(400).json({ error: "Choose someone from the team." });
        patch.ownerId = data.ownerId; patch.ownerName = await deskOwnerName(data.ownerId);
      }
      if (data.ownerId !== undefined) {
        // an owner change goes through the same path as assigning, so it shows in the history
        await storage.assignDeskLeads([req.params.deskId], { id: patch.ownerId ?? null, name: patch.ownerName ?? null }, { id: req.user.id, name: fullNameOf(req.user) });
        delete patch.ownerId; delete patch.ownerName;
      }
      const lead = Object.keys(patch).length ? await storage.updateDeskLead(req.params.deskId, patch) : await storage.getDeskLead(req.params.deskId);
      if (!lead) return res.status(404).json({ error: "Lead not found" });
      res.json(lead);
    } catch (e) {
      if (e instanceof ZodError) return res.status(400).json({ error: e.errors.map((x) => x.message).join('. ') });
      console.error('Update desk lead error:', e); res.status(500).json({ error: "Failed to update the lead" });
    }
  });

  app.get("/api/desk/calendar", isAuthenticated, requireDesk, (_req, res) => res.json({ connected: calendarConfigured() }));

  // Hand one or many leads to a person on the team. Each lead gets an "Assigned to" line in its history (not counted as a touch).
  app.post("/api/desk/assign", isAuthenticated, requireDesk, async (req: any, res) => {
    try {
      if (!perms.assignDeskLeads(req.user)) return res.status(403).json({ error: "Only founders, the Chief of Staff and team leads can assign leads." });
      const ids = Array.isArray(req.body?.ids) ? Array.from(new Set(req.body.ids.filter((x: unknown) => typeof x === 'string'))).slice(0, 500) as string[] : [];
      if (!ids.length) return res.status(400).json({ error: "Choose at least one lead." });
      const ownerId = typeof req.body?.ownerId === 'string' && req.body.ownerId ? req.body.ownerId : null;
      await withUsers();
      if (ownerId && !(allUsersCache ?? []).some((u) => u.id === ownerId)) return res.status(400).json({ error: "Choose someone from the team." });
      const changed = await storage.assignDeskLeads(ids, { id: ownerId, name: await deskOwnerName(ownerId) }, { id: req.user.id, name: fullNameOf(req.user) });
      res.json({ changed });
    } catch (e) { console.error('Assign desk leads error:', e); res.status(500).json({ error: "Failed to assign the leads" }); }
  });

  app.delete("/api/desk/leads/:deskId", isAuthenticated, requireDesk, async (req: any, res) => {
    try {
      if (!perms.manageTeam(req.user)) return res.status(403).json({ error: "Only founders and the Chief of Staff can delete a lead." });
      if (!(await storage.deleteDeskLead(req.params.deskId))) return res.status(404).json({ error: "Lead not found" });
      res.status(204).send();
    } catch (e) { console.error('Delete desk lead error:', e); res.status(500).json({ error: "Failed to delete the lead" }); }
  });

  // Log one touch. The date and time are stamped here (never taken from the browser); the lead's frequency goes up by one.
  app.post("/api/desk/leads/:deskId/activity", isAuthenticated, requireDesk, async (req: any, res) => {
    try {
      const input = deskActivityInputSchema.parse(req.body);
      const lead = await storage.getDeskLead(req.params.deskId);
      if (!lead) return res.status(404).json({ error: "Lead not found" });
      const status = input.status ?? (lead.status === 'New' ? 'Trying to Connect' : lead.status);
      const problem = stageProblem(status, { demoAt: input.demoAt, demoById: input.demoById, nextStep: input.nextStep }) || followUpProblem(status, input.nextFollowUpAt);
      if (problem) return res.status(400).json({ error: problem });
      const closed = isClosed(status);
      // A booked demo: its exact time, and who gives it (only Vital, Kunal Mishra or Sonia)
      let demo: { at: Date | null; byId: string | null; byName: string | null } | undefined;
      if (status === 'Demo Booked') {
        const host = (await withUsers()).find((u) => u.id === input.demoById);
        if (!host || !isDemoHost(host)) return res.status(400).json({ error: "A demo is given by Vital, Kunal Mishra or Sonia. Choose one of them." });
        const at = new Date(input.demoAt!);
        const same = lead.demoAt && lead.demoAt.getTime() === at.getTime() && lead.demoById === host.id;
        if (!same) demo = { at, byId: host.id, byName: fullNameOf(host) };
      }
      const follow = closed ? null : new Date(input.nextFollowUpAt!);
      const out = await storage.logDeskActivity(lead.id, {
        userId: req.user.id, userName: fullNameOf(req.user), kind: input.kind, outcome: input.outcome, note: input.note,
        statusAfter: status, temperatureAfter: input.temperature ?? lead.temperature, nextFollowUpAt: follow,
        demoAt: status === 'Demo Booked' ? new Date(input.demoAt!) : null, nextStep: closed ? null : input.nextStep,
      }, { status, temperature: input.temperature ?? lead.temperature, nextFollowUpAt: follow, wonAt: status === 'Won' ? (lead.wonAt ?? new Date()) : null, nextStep: closed ? null : input.nextStep, demo });
      if (!out) return res.status(404).json({ error: "Lead not found" });
      // The calendar: a booked demo is put on the Agentix Google Calendar; a cancelled one is taken off. Never blocks saving.
      let calendar: { status: string; message?: string } = { status: "off" };
      if (calendarConfigured()) {
        const needsEvent = status === 'Demo Booked' && (!!demo || !lead.demoEventId);
        const cancelled = lead.status === 'Demo Booked' && !!lead.demoEventId && ['New', 'Trying to Connect', 'Interested', 'Not Interested'].includes(status);
        try {
          if (needsEvent && out.lead.demoAt) {
            const users = await withUsers();
            const host = users.find((u) => u.id === out.lead.demoById), owner = users.find((u) => u.id === out.lead.ownerId);
            const ev = await upsertDemoEvent(lead.demoEventId ?? null, {
              leadId: lead.id, name: out.lead.name, company: out.lead.company, phone: out.lead.phone, email: out.lead.email, source: out.lead.source, formAnswers: out.lead.formAnswers,
              lastNote: input.note || null, ownerName: out.lead.ownerName, ownerEmail: owner?.email, hostName: out.lead.demoByName || (host ? fullNameOf(host) : 'the demo team'), hostEmail: host?.email,
              startsAt: new Date(out.lead.demoAt), crmUrl: `${process.env.PUBLIC_URL || 'https://crm.aiagentixdev.com'}/desk?lead=${lead.id}`,
            });
            await storage.setDeskDemoEvent(lead.id, ev.id, ev.link);
            out.lead.demoEventLink = ev.link;
            calendar = { status: ev.created ? "added" : "updated" };
          } else if (cancelled) {
            await deleteDemoEvent(lead.demoEventId!);
            await storage.setDeskDemoEvent(lead.id, null, null);
            out.lead.demoEventLink = null;
            calendar = { status: "removed" };
          }
        } catch (e: any) { console.error('Demo calendar error:', e?.message || e); calendar = { status: "failed", message: e?.message || "Could not reach Google Calendar" }; }
      }
      await syncDeskReport(req.user.id, istDate(new Date(out.activity.at)));
      res.status(201).json({ ...out, calendar });
    } catch (e) {
      if (e instanceof ZodError) return res.status(400).json({ error: e.errors.map((x) => x.message).join('. ') });
      console.error('Log desk activity error:', e); res.status(500).json({ error: "Failed to save the update" });
    }
  });

  // Every touch in a range (India dates, both days included): for the bird's-eye view and "today's work"
  app.get("/api/desk/activity", isAuthenticated, requireDesk, async (req: any, res) => {
    try {
      if (!ymdOk(req.query.from) || !ymdOk(req.query.to) || req.query.from > req.query.to || Date.parse(req.query.to) - Date.parse(req.query.from) > 366 * 86400000) return res.status(400).json({ error: "Pick a valid date range." });
      res.json(await storage.getDeskActivitiesBetween(istStart(req.query.from), istStart(addDays(req.query.to, 1))));
    } catch (e) { console.error('Desk activity error:', e); res.status(500).json({ error: "Failed to fetch the activity" }); }
  });

  // Import from Excel / CSV / paste. The browser reads the sheet; the server checks every row again and decides what is new.
  app.post("/api/desk/import", isAuthenticated, requireDesk, async (req: any, res) => {
    try {
      const rows: ParsedLead[] = Array.isArray(req.body?.leads) ? req.body.leads : [];
      if (!rows.length) return res.status(400).json({ error: "There is nothing to import." });
      if (rows.length > 5000) return res.status(400).json({ error: "Import up to 5000 leads at a time." });
      const dryRun = req.body?.dryRun === true;
      const users = await withUsers();
      const byName = new Map<string, string>();
      for (const u of users) { const f = nameKey(u.firstName || ''); if (f && !byName.has(f)) byName.set(f, u.id); byName.set(nameKey(fullNameOf(u)), u.id); }
      const existing = new Map((await storage.getDeskLeads()).map((l) => [l.phoneKey, l]));
      const seen = new Map<string, number>();
      const items: Parameters<typeof storage.importDeskLeads>[0] = [];
      const extra: Parameters<typeof storage.importDeskLeads>[1] = [];
      const report: { row: number; result: string; name: string }[] = [];
      let skipped = 0, duplicates = 0;
      const when = (d: string | null, i: number) => new Date(new Date(`${d || istDate()}T12:00:00+05:30`).getTime() + i * 1000);
      rows.forEach((r, idx) => {
        const key = phoneKey(r.phone);
        const name = String(r.name || '(No name)').slice(0, 200);
        if (!key) { skipped++; report.push({ row: r.rowNo ?? idx + 2, result: 'Skipped: no usable phone number', name }); return; }
        const note = `Listed again in an import${req.body?.fileName ? ` (${String(req.body.fileName).slice(0, 80)})` : ''}${r.history?.length ? `: ${r.history.map((h) => h.note).join(' / ').slice(0, 600)}` : ''}`;
        const prior = existing.get(key);
        if (prior) { duplicates++; report.push({ row: r.rowNo ?? idx + 2, result: `Already in the desk (${prior.name})`, name }); extra.push({ leadId: prior.id, at: new Date(), note, userName: fullNameOf(req.user) }); return; }
        if (seen.has(key)) { duplicates++; report.push({ row: r.rowNo ?? idx + 2, result: 'Repeated in this file', name }); const first = items[seen.get(key)!]; first.history.push({ at: when(r.receivedOn, first.history.length), note }); return; }
        const ownerId = r.ownerName ? byName.get(nameKey(r.ownerName)) ?? null : null;
        const closed = isClosed(r.status);
        const lastDay = r.lastCallOn || r.history?.[r.history.length - 1]?.date || null;
        seen.set(key, items.length);
        items.push({
          lead: {
            name, phone: String(r.phone).slice(0, 40), phoneKey: key, altPhone: r.altPhone || null, email: r.email || null, company: r.company || null, source: r.source || 'Other',
            campaign: r.campaign || null, formAnswers: r.formAnswers || null, receivedOn: r.receivedOn || null, ownerId, ownerName: r.ownerName || null,
            status: r.status || 'New', temperature: r.temperature || null, nextFollowUpAt: !closed && r.nextFollowUpOn ? new Date(`${r.nextFollowUpOn}T10:00:00+05:30`) : null,
            nextAction: r.nextAction || null, frequency: Math.max(0, Math.min(1000, Number(r.frequency) || 0)), lastTouchAt: lastDay ? when(lastDay, 0) : null, lastOutcome: r.lastOutcome || null, createdBy: req.user.id,
          },
          history: (r.history || []).slice(0, 60).map((h, i) => ({ at: when(h.date, i), note: String(h.note).slice(0, 2000) })),
        });
        report.push({ row: r.rowNo ?? idx + 2, result: 'New', name });
      });
      const summary = { rows: rows.length, added: items.length, duplicates, skipped };
      if (dryRun) return res.json({ ...summary, dryRun: true, report: report.slice(0, 500) });
      const out = await storage.importDeskLeads(items, extra, {
        userId: req.user.id, userName: fullNameOf(req.user), fileName: req.body?.fileName ? String(req.body.fileName).slice(0, 200) : null, mode: req.body?.mode === 'paste' ? 'paste' : 'file',
        rowsRead: rows.length, added: items.length, duplicates, skipped, report: report.filter((x) => x.result !== 'New').slice(0, 500),
      });
      res.status(201).json({ ...summary, added: out.added });
    } catch (e) { console.error('Desk import error:', e); res.status(500).json({ error: "The import failed. Nothing was added." }); }
  });

  app.get("/api/desk/imports", isAuthenticated, requireDesk, async (_req: any, res) => {
    try { res.json(await storage.getDeskImports()); } catch (e) { console.error('Desk imports error:', e); res.status(500).json({ error: "Failed to fetch imports" }); }
  });

  // ---- Daily sales numbers ----
  // Filed on a story of a Sales person (their daily report); it counts for the story's assignee.
  const salesStoryOf = async (storyId: string) => {
    const story = await storage.getStory(storyId);
    if (!story?.assignedTo) return { story, owner: undefined };
    return { story, owner: (await storage.getAllUsers()).find((u) => u.id === story.assignedTo) };
  };

  // The Sales team lead's report for a day is the team's score; the members' reports have to add up to it.
  // After every change, the lead is told when they do not (and the notice goes away when they do).
  const salesLeadIds = async () => (await storage.getAllUsers()).filter((u) => u.team === 'Sales' && u.userType === 'team_lead').map((u) => u.id);
  const checkSalesMatch = async (reportDate: string, product: string) => {
    try {
      const leadIds = await salesLeadIds();
      if (!leadIds.length) return;
      const rows = (await storage.getSalesReports(reportDate, reportDate)).filter((r) => r.product === product);
      const bad = mergeTeam(rows as any, leadIds).mismatches[0];
      const entityId = `sales-check:${reportDate}:${product}`;
      await storage.deleteEntityNotifications(entityId, ['sales_mismatch']);
      if (!bad) return;
      const money = (v: number) => `₹${Math.round(v).toLocaleString('en-IN')}`;
      await storage.createNotifications(leadIds.map((id) => ({
        userId: id, type: 'sales_mismatch', entityType: 'sales_check', entityId, link: '/sales',
        title: `${productLabel(product)} ${reportDate}: team numbers do not match`,
        message: `Your team report says ${money(bad.leadValue)}, but your team members' reports add up to ${money(bad.memberValue)} (${bad.diff > 0 ? 'members are ' : 'your report is '}${money(Math.abs(bad.diff))} ${bad.diff > 0 ? 'short' : 'short'}). Please check and correct.`,
      })));
    } catch (e: any) { console.warn('checkSalesMatch failed:', e?.message || e); }
  };

  // Lead Desk -> the daily Agentix report. Whatever a salesperson does in the Desk fills the numbers of their report for the day
  // (calls, CD, follow-ups, demos, deals). Typed values (deal value, target, reason) are kept. A report the person has edited by hand
  // is never overwritten (they can pull the Desk numbers in with a button). Monika (team lead) is filled from her own Desk work like everyone else.
  const syncDeskReport = async (userId: string | null | undefined, date: string) => {
    try {
      if (!userId) return;
      const owner = (await storage.getAllUsers()).find((u) => u.id === userId);
      if (!owner || owner.team !== 'Sales') return;
      const story = await storage.getAgentixReportStory(userId, date);
      if (!story) return;
      const existing = await storage.getSalesReportByStory(story.id);
      if (existing && existing.source !== 'desk') return;
      const clash = await storage.findSalesReport(userId, 'agentix', date);
      if (clash && clash.storyId !== story.id) return;
      const n = deskDayNumbers(await storage.getDeskDayActs(userId, istStart(date), istStart(addDays(date, 1))));
      const row = await storage.saveSalesReport({
        storyId: story.id, userId, userName: fullNameOf(owner), reportDate: date, product: 'agentix',
        calls: n.calls, connected: n.connected, followUps: n.followUps, demosBooked: n.demosBooked, demosDone: n.demosDone, orders: n.orders,
        converted: existing?.converted ?? null, orderValue: existing?.orderValue ?? null, targetValue: existing?.targetValue ?? null,
        reason: existing?.reason ?? null, notes: existing?.notes ?? null, source: 'desk',
      });
      await checkSalesMatch(row.reportDate, row.product);
    } catch (e: any) { console.warn('syncDeskReport failed:', e?.message || e); }
  };

  // What the owner of this story did in the Lead Desk on its day (for the "Use Lead Desk numbers" button)
  app.get("/api/stories/:storyId/desk-numbers", isAuthenticated, storyReadAccess, async (req: any, res) => {
    try {
      const { story, owner } = await salesStoryOf(req.params.storyId);
      if (!story || !owner || owner.team !== 'Sales') return res.json(null);
      const date = story.occurrenceDate || istDate();
      const acts = await storage.getDeskDayActs(owner.id, istStart(date), istStart(addDays(date, 1)));
      res.json({ date, any: acts.length > 0, ...deskDayNumbers(acts) });
    } catch (error) {
      console.error('Desk numbers error:', error);
      res.status(500).json({ error: "Failed to read the Lead Desk numbers" });
    }
  });

  app.get("/api/stories/:storyId/sales-report", isAuthenticated, storyReadAccess, async (req: any, res) => {
    try {
      res.json((await storage.getSalesReportByStory(req.params.storyId)) ?? null);
    } catch (error) {
      console.error('Get sales report error:', error);
      res.status(500).json({ error: "Failed to fetch the numbers" });
    }
  });

  app.put("/api/stories/:storyId/sales-report", isAuthenticated, storyAccess, async (req: any, res) => {
    try {
      const { story, owner } = await salesStoryOf(req.params.storyId);
      if (!story || !owner) return res.status(400).json({ error: "Assign the story to someone in the Sales team first." });
      if (owner.team !== 'Sales') return res.status(400).json({ error: "Daily numbers are for stories of the Sales team." });
      const data = salesReportInputSchema.parse({ product: guessProduct(story.title), reportDate: story.occurrenceDate || istDate(), ...req.body });
      if (data.reportDate > istDate()) return res.status(400).json({ error: "The date cannot be in the future." });
      const clash = await storage.findSalesReport(owner.id, data.product, data.reportDate);
      if (clash && clash.storyId !== story.id) {
        return res.status(409).json({ error: "Numbers for this person, product and day are already filed on another story. Edit those instead, or change the date." });
      }
      // A Desk-filled report stays Desk-filled while the Desk numbers are left as they are (only deal value, target, reason typed)
      const prev = await storage.getSalesReportByStory(story.id);
      const keepsDesk = !!prev && prev.source === 'desk' && prev.reportDate === data.reportDate && prev.product === data.product
        && (['calls', 'connected', 'followUps', 'demosBooked', 'demosDone', 'orders'] as const).every((k) => (data[k] ?? null) === (prev[k] ?? null))
        && (data.converted ?? null) === (prev.converted ?? null);
      const row = await storage.saveSalesReport({
        storyId: story.id, userId: owner.id, userName: fullNameOf(owner), reportDate: data.reportDate, product: data.product,
        calls: data.calls ?? null, connected: data.connected ?? null, followUps: data.followUps ?? null, converted: data.converted ?? null, orders: data.orders ?? null,
        orderValue: data.orderValue == null ? null : String(data.orderValue), demosBooked: data.demosBooked ?? null, demosDone: data.demosDone ?? null,
        targetValue: data.targetValue == null ? null : String(data.targetValue), reason: data.reason || null, notes: data.notes || null, source: keepsDesk ? 'desk' : 'form',
      });
      await storage.createActivityLog({ entityType: 'story', entityId: story.id, action: 'updated', userId: req.user.id,
        details: `Filed sales numbers for ${data.reportDate}: ${data.orders ?? 0} order(s), order value ${data.orderValue ?? 0}` });
      await checkSalesMatch(row.reportDate, row.product);
      res.json(row);
    } catch (error) {
      if (error instanceof ZodError) return res.status(400).json({ error: error.errors.map((e) => e.message).join('. ') });
      if (((error as any)?.code ?? (error as any)?.cause?.code) === '23505') return res.status(409).json({ error: "These numbers are already filed for that person, product and day." });
      console.error('Save sales report error:', error);
      res.status(500).json({ error: "Failed to save the numbers" });
    }
  });

  app.delete("/api/stories/:storyId/sales-report", isAuthenticated, storyAccess, async (req: any, res) => {
    try {
      const before = await storage.getSalesReportByStory(req.params.storyId);
      await storage.deleteSalesReportByStory(req.params.storyId);
      if (before) await checkSalesMatch(before.reportDate, before.product);
      res.status(204).send();
    } catch (error) {
      console.error('Delete sales report error:', error);
      res.status(500).json({ error: "Failed to remove the numbers" });
    }
  });

  // My own numbers and my daily reports still without numbers (for the "My sales" card; anyone sees only their own)
  app.get("/api/sales/mine", isAuthenticated, async (req: any, res) => {
    try {
      const ok = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
      if (!ok(req.query.from) || !ok(req.query.to) || req.query.from > req.query.to || Date.parse(req.query.to) - Date.parse(req.query.from) > 366 * 86400000) {
        return res.status(400).json({ error: "Pick a valid date range." });
      }
      const [reports, pending] = await Promise.all([storage.getSalesReports(req.query.from, req.query.to), storage.getSalesPending(req.query.from, req.query.to)]);
      res.json({
        reports: reports.filter((r) => r.userId === req.user.id),
        pending: pending.filter((p) => p.userId === req.user.id),
      });
    } catch (error) {
      console.error('My sales error:', error);
      res.status(500).json({ error: "Failed to fetch your numbers" });
    }
  });

  // The Sales dashboard: every report in a date range (India dates, both days included, at most a year)
  app.get("/api/sales/summary", isAuthenticated, async (req: any, res) => {
    try {
      if (!perms.viewSales(req.user)) return res.status(403).json({ error: "Founders, the Chief of Staff, accountants and the Sales team lead only." });
      const ok = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
      if (!ok(req.query.from) || !ok(req.query.to) || req.query.from > req.query.to) return res.status(400).json({ error: "Pick a valid date range." });
      const from = req.query.from, to = req.query.to;
      if (Date.parse(to) - Date.parse(from) > 366 * 86400000) return res.status(400).json({ error: "Pick a range of up to a year." });
      const [reports, pending, users] = await Promise.all([storage.getSalesReports(from, to), storage.getSalesPending(from, to), storage.getAllUsers()]);
      const name = new Map(users.map((u) => [u.id, fullNameOf(u)]));
      res.json({
        from, to,
        leadIds: users.filter((u) => u.team === 'Sales' && u.userType === 'team_lead').map((u) => u.id),
        people: users.filter((u) => u.team === 'Sales' && !isFounder(u)).map((u) => ({ id: u.id, name: fullNameOf(u) })),
        reports: reports.map((r) => ({ ...r, userName: (r.userId && name.get(r.userId)) || r.userName })),
        pending: pending.map((p) => ({ ...p, userName: (p.userId && name.get(p.userId)) || '' })),
      });
    } catch (error) {
      console.error('Sales summary error:', error);
      res.status(500).json({ error: "Failed to build the sales summary" });
    }
  });

  // "Assigned to me": the assignee takes the work on when they are ready
  app.post("/api/stories/:id/accept", isAuthenticated, storyAccess, async (req: any, res) => {
    try {
      const existing = await storage.getStory(req.params.id);
      if (!existing || existing.assignedTo !== req.user.id) return res.status(403).json({ error: "Only the person this story is assigned to can accept it." });
      // "When will you do it?": the chosen date and time becomes the due date
      const when = req.body?.dueDate ? asIndiaDate(req.body.dueDate) : null;
      if (when && Number.isNaN(when.getTime())) return res.status(400).json({ error: "Pick a valid date and time." });
      const patch: any = {};
      if (!existing.acceptedAt) patch.acceptedAt = new Date();
      if (when) patch.dueDate = endOfDayIfDateOnly(when);
      const story = Object.keys(patch).length ? await storage.updateStory(req.params.id, patch) : existing;
      if (!existing.acceptedAt) {
        const by = patch.dueDate ? ` · will do it by ${new Date(patch.dueDate).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}` : '';
        await storage.createActivityLog({ entityType: 'story', entityId: existing.id, action: 'accepted', userId: req.user.id, details: `Accepted story: ${existing.title}${by}` });
        await storage.markMyStoryNotificationsRead(req.user.id, existing.id, ['story_assigned']).catch(() => {});
        if (existing.assignedBy && existing.assignedBy !== req.user.id) {
          await storage.createNotifications([{
            userId: existing.assignedBy, type: "story_accepted", entityId: existing.id, entityType: "story", link: `/global-kanban?story=${existing.id}`,
            title: `${fullNameOf(req.user)} accepted a story`, message: `${existing.title.slice(0, 140)}${by}`,
          }]);
        }
      }
      res.json(story);
    } catch (error) {
      console.error('Accept story error:', error);
      res.status(500).json({ error: "Failed to accept story" });
    }
  });

  // "Assigned to me": decline with a reason. The story goes back to whoever assigned it (in their Mine),
  // the reason is saved as a comment and they get a notification, so they can do it or give it to someone else.
  app.post("/api/stories/:id/decline", isAuthenticated, storyAccess, async (req: any, res) => {
    try {
      const reason = String(req.body?.reason ?? '').trim().slice(0, 2000);
      if (!reason) return res.status(400).json({ error: "Please write why you can't take it." });
      const existing = await storage.getStory(req.params.id);
      if (!existing || existing.assignedTo !== req.user.id) return res.status(403).json({ error: "Only the person this story is assigned to can decline it." });
      if (!existing.assignedBy || existing.assignedBy === req.user.id) return res.status(400).json({ error: "You made this story yourself: delete it instead." });
      if (existing.recurringTaskId) return res.status(400).json({ error: "Repeating work can't be declined. Ask the person who set it up to pause or delete it." });
      const giver = await storage.getUser(existing.assignedBy);
      if (!giver) return res.status(400).json({ error: "The person who assigned it no longer exists." });
      await storage.createComment(insertCommentSchema.parse({
        storyId: existing.id, authorId: req.user.id, authorName: fullNameOf(req.user), body: `Declined: ${reason}`,
      }));
      const story = await storage.updateStory(existing.id, { assignedTo: giver.id, assignedBy: giver.id, person: fullNameOf(giver), acceptedAt: new Date() } as any);
      await storage.createActivityLog({ entityType: 'story', entityId: existing.id, action: 'declined', userId: req.user.id, details: `Declined story: ${existing.title}` });
      await storage.markMyStoryNotificationsRead(req.user.id, existing.id, ['story_assigned']).catch(() => {});
      await storage.createNotifications([{
        userId: giver.id, type: "story_declined", entityId: existing.id, entityType: "story", link: `/global-kanban?story=${existing.id}`,
        title: `${fullNameOf(req.user)} declined a story`, message: `${existing.title.slice(0, 80)}: ${reason.slice(0, 160)}`,
      }]);
      res.json(story);
    } catch (error) {
      if (error instanceof ZodError) return res.status(400).json({ error: error.errors });
      console.error('Decline story error:', error);
      res.status(500).json({ error: "Failed to decline the story" });
    }
  });

  // "Assigned to me": a note back to whoever assigned it (e.g. "full this week, can start Monday").
  // Saved as a comment on the story; the story keeps waiting until the assignee accepts it.
  app.post("/api/stories/:id/feedback", isAuthenticated, storyAccess, async (req: any, res) => {
    try {
      const message = String(req.body?.message ?? '').trim().slice(0, 2000);
      if (!message) return res.status(400).json({ error: "Please write your feedback." });
      const existing = await storage.getStory(req.params.id);
      if (!existing || existing.assignedTo !== req.user.id) return res.status(403).json({ error: "Only the person this story is assigned to can send feedback." });
      const comment = await storage.createComment(insertCommentSchema.parse({
        storyId: existing.id,
        authorId: req.user.id,
        authorName: fullNameOf(req.user),
        body: `Feedback: ${message}`,
      }));
      await storage.createActivityLog({ entityType: 'comment', entityId: comment.id, action: 'created', userId: req.user.id, details: `Sent feedback on story` });
      if (existing.assignedBy && existing.assignedBy !== req.user.id) {
        await storage.createNotifications([{
          userId: existing.assignedBy, type: "story_feedback", entityId: existing.id, entityType: "story", link: `/global-kanban?story=${existing.id}`,
          title: `Feedback from ${fullNameOf(req.user)}`, message: `${existing.title.slice(0, 80)}: ${message.slice(0, 160)}`,
        }]);
      }
      res.status(201).json(comment);
    } catch (error) {
      if (error instanceof ZodError) return res.status(400).json({ error: error.errors });
      console.error('Story feedback error:', error);
      res.status(500).json({ error: "Failed to send feedback" });
    }
  });

  app.delete("/api/stories/:id", isAuthenticated, storyAccess, async (req: any, res) => {
    try {
      const existing = await storage.getStory(req.params.id);
      if (!existing || !canDeleteStory(req.user, existing)) {
        return res.status(403).json({ error: isAssignedByOther(existing ?? {}) ? "Only the person who assigned this story (or a founder) can delete it." : "You can only delete your own stories." });
      }
      const storyComments = await storage.getCommentsByStory(req.params.id);
      // Removing a repeating copy = skipping that day: the background job must never recreate it
      // (only while the repeating task still exists: a copy of one deleted for good is just an old story)
      if (existing.recurringTaskId && existing.assignedTo && existing.occurrenceDate
        && (await storage.listRecurringTasks()).some((r) => r.id === existing.recurringTaskId)) {
        await storage.addRecurringSkip(existing.recurringTaskId, existing.assignedTo, existing.occurrenceDate, req.user.id);
      }
      const success = await storage.deleteStory(req.params.id);
      if (!success) {
        return res.status(404).json({ error: "Story not found" });
      }
      await removeStoredFiles(storyComments.map((c) => c.attachmentData));
      await storage.createActivityLog({
        entityType: 'story',
        entityId: req.params.id,
        action: 'deleted',
        userId: req.user.id,
        details: `Deleted story: ${existing?.title || req.params.id}`,
      });
      res.status(204).send();
    } catch (error) {
      console.error('Delete story error:', error);
      res.status(500).json({ error: "Failed to delete story" });
    }
  });

  app.delete("/api/users/:id", isAuthenticated, async (req: any, res) => {
    try {
      // Founders and HR can delete employees
      const user = req.user;
      const isAuthorized = perms.manageTeam(user);
      if (!isAuthorized) {
        return res.status(403).json({ error: "Access denied. Admin role required to delete employees." });
      }

      if (req.params.id === req.user.id) {
        return res.status(400).json({ error: "You cannot delete your own account." });
      }
      const target = await storage.getUser(req.params.id);
      if (target && isFounder(target) && !isFounder(user)) {
        return res.status(403).json({ error: "Only founders can delete founders." });
      }

      await storage.deleteUser(req.params.id, req.user.id);

      if (req.user?.id) {
        await storage.createActivityLog({
          entityType: 'user',
          entityId: req.params.id,
          action: 'deleted',
          userId: req.user.id,
          details: `Removed team member: ${target ? fullNameOf(target) : req.params.id}`,
        });
      }

      res.status(204).send();
    } catch (error: any) {
      console.error('Delete user error:', error?.message || error);
      res.status(500).json({ error: "Failed to delete user" });
    }
  });

  // Comments (all protected with authentication)
  app.get("/api/stories/:storyId/comments", isAuthenticated, storyReadAccess, async (req: any, res) => {
    try {
      const commentsList = await storage.getCommentsByStory(req.params.storyId);
      res.json(commentsList);
    } catch (error) {
      console.error('Get comments error:', error);
      res.status(500).json({ error: "Failed to fetch comments" });
    }
  });

  // Fix a mistake in a comment: only its writer may edit; the writer or a founder/chief of staff may delete.
  app.patch("/api/comments/:id", isAuthenticated, async (req: any, res) => {
    try {
      const c = await storage.getComment(req.params.id);
      if (!c) return res.status(404).json({ error: "Comment not found" });
      if (c.isSystem || c.authorId !== req.user.id) return res.status(403).json({ error: "You can only edit your own comments." });
      const body = typeof req.body?.body === 'string' ? req.body.body.trim() : '';
      if (!body || body.length > 5000) return res.status(400).json({ error: "Write something (up to 5000 characters)." });
      if (body === c.body) return res.json(c);
      const updated = await storage.updateCommentBody(c.id, body);
      await storage.createActivityLog({ entityType: 'comment', entityId: c.id, action: 'updated', userId: req.user.id, details: 'Edited a comment' }).catch(() => {});
      res.json(updated);
    } catch (e) { console.error('Edit comment error:', e); res.status(500).json({ error: "Failed to edit the comment" }); }
  });
  app.delete("/api/comments/:id", isAuthenticated, async (req: any, res) => {
    try {
      const c = await storage.getComment(req.params.id);
      if (!c) return res.status(404).json({ error: "Comment not found" });
      if (c.isSystem || (c.authorId !== req.user.id && !perms.manageAllRepeating(req.user))) return res.status(403).json({ error: "You can only delete your own comments." });
      await storage.deleteComment(c.id);
      await storage.createActivityLog({ entityType: 'comment', entityId: c.id, action: 'deleted', userId: req.user.id, details: 'Deleted a comment' }).catch(() => {});
      res.status(204).send();
    } catch (e) { console.error('Delete comment error:', e); res.status(500).json({ error: "Failed to delete the comment" }); }
  });

  app.post("/api/stories/:storyId/comments", isAuthenticated, storyReadAccess, async (req: any, res) => {
    try {
      // Author identity always comes from the session, never from the request body
      const data = insertCommentSchema.parse({
        ...req.body,
        storyId: req.params.storyId,
        authorId: req.user.id,
        authorName: req.user.firstName ? `${req.user.firstName} ${req.user.lastName || ''}`.trim() : req.user.email,
      });
      const comment = await storage.createComment(data);
      const commented = await storage.getStory(req.params.storyId);
      if (commented) await notifyComment(commented, comment, req.user);
      await storage.markMyStoryNotificationsRead(req.user.id, req.params.storyId, ['mention', 'story_comment']).catch(() => {});

      if (req.user?.id) {
        await storage.createActivityLog({
          entityType: 'comment',
          entityId: comment.id,
          action: 'created',
          userId: req.user.id,
          details: `Added comment to story`,
        });
      }

      res.status(201).json(comment);
    } catch (error) {
      if (error instanceof ZodError) {
        return res.status(400).json({ error: error.errors });
      }
      console.error('Create comment error:', error);
      res.status(500).json({ error: "Failed to create comment" });
    }
  });

  // AI Email Draft Generation (protected)
  app.post("/api/stories/:storyId/generate-email", isAuthenticated, foundersOnlyEmail, storyAccess, async (req: any, res) => {
    try {
      const { storyId } = req.params;
      const { userNotes, progressPercent, senderName } = req.body;

      // Get story details
      const story = await storage.getStory(storyId);
      if (!story) {
        return res.status(404).json({ error: "Story not found" });
      }

      // Get client (or lead) details
      const client = story.leadId ? await storage.getLead(story.leadId) : await storage.getClient(story.clientId!);
      if (!client) {
        return res.status(404).json({ error: "Client not found" });
      }

      // Get recent comments
      const allComments = await storage.getCommentsByStory(storyId);
      const recentComments = allComments.slice(-5).map(c => ({
        authorName: c.authorName || 'Team Member',
        body: c.body
      }));

      const emailResult = await generateStatusEmail({
        storyTitle: story.title,
        storyDescription: story.description,
        storyStatus: story.status,
        storyPriority: story.priority,
        progressPercent: progressPercent ?? story.progressPercent ?? 0,
        dueDate: story.dueDate ? new Date(story.dueDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : null,
        clientName: client.name,
        recipientName: client.contactName,
        recentComments,
        userNotes: userNotes || '',
        senderName: senderName || 'The Team'
      });

      res.json(emailResult);
    } catch (error) {
      console.error('Generate email error:', error);
      res.status(500).json({ error: "Failed to generate email" });
    }
  });

  // Sent Emails - Store email when user clicks "Send" (protected)
  app.get("/api/stories/:storyId/emails", isAuthenticated, foundersOnlyEmail, storyAccess, async (req: any, res) => {
    try {
      const emails = await storage.getSentEmailsByStory(req.params.storyId);
      res.json(emails);
    } catch (error) {
      console.error('Get emails error:', error);
      res.status(500).json({ error: "Failed to fetch emails" });
    }
  });

  app.post("/api/stories/:storyId/emails", isAuthenticated, foundersOnlyEmail, storyAccess, async (req: any, res) => {
    try {
      const { storyId } = req.params;

      // Get story to get clientId
      const story = await storage.getStory(storyId);
      if (!story) {
        return res.status(404).json({ error: "Story not found" });
      }

      const client = story.leadId ? await storage.getLead(story.leadId) : await storage.getClient(story.clientId!);

      const data = insertSentEmailSchema.parse({
        ...req.body,
        storyId,
        clientId: story.clientId,
        sentById: req.user.id,
        recipientEmail: req.body.recipientEmail || client?.contactEmail,
        recipientName: req.body.recipientName || client?.contactName,
        sentAt: new Date(),
      });

      if (!data.recipientEmail) {
        return res.status(400).json({ error: "Client has no contact email" });
      }
      if (!isEmailConfigured()) {
        return res.status(503).json({ error: "Email is not configured on the server" });
      }
      try {
        await sendEmail({
          to: data.recipientEmail,
          subject: data.subject,
          text: data.body,
          replyTo: req.user.email || undefined,
        });
      } catch (mailErr) {
        console.error('SMTP send error:', mailErr);
        return res.status(502).json({ error: "Failed to send email" });
      }

      const email = await storage.createSentEmail(data);
      res.status(201).json(email);
    } catch (error) {
      if (error instanceof ZodError) {
        return res.status(400).json({ error: error.errors });
      }
      console.error('Create email error:', error);
      res.status(500).json({ error: "Failed to save email" });
    }
  });

  // Lead Comments
  app.get("/api/leads/:leadId/comments", isAuthenticated, async (req: any, res) => {
    try {
      const commentsList = await storage.getLeadCommentsByLead(req.params.leadId);
      res.json(commentsList);
    } catch (error) {
      console.error('Get lead comments error:', error);
      res.status(500).json({ error: "Failed to fetch lead comments" });
    }
  });

  app.post("/api/leads/:leadId/comments", isAuthenticated, async (req: any, res) => {
    try {
      const data = insertLeadCommentSchema.parse({
        ...req.body,
        leadId: req.params.leadId,
        authorId: req.user.id,
        authorName: req.user.firstName ? `${req.user.firstName} ${req.user.lastName || ''}`.trim() : req.user.email,
        createdAt: new Date(),
      });
      const comment = await storage.createLeadComment(data);
      
      // Update the lead's updatedAt timestamp to power the "Last Contacted" badge
      await storage.updateLead(req.params.leadId, { updatedAt: new Date() });

      if (req.user?.id) {
        await storage.createActivityLog({
          entityType: 'lead',
          entityId: req.params.leadId,
          action: 'commented',
          userId: req.user.id,
          details: `Added a note to lead: ${req.body.body.substring(0, 50)}...`,
        });
      }

      res.status(201).json(comment);
    } catch (error) {
      if (error instanceof ZodError) {
        return res.status(400).json({ error: error.errors });
      }
      console.error('Create lead comment error:', error);
      res.status(500).json({ error: "Failed to add note to lead" });
    }
  });

  // AI Proposal Analysis (protected)
  app.post("/api/analyze-proposal", isAuthenticated, async (req: any, res) => {
    try {
      const { proposalText, clientName } = req.body;

      if (typeof proposalText !== 'string' || typeof clientName !== 'string' || !proposalText || !clientName) {
        return res.status(400).json({ error: "proposalText and clientName are required" });
      }
      if (proposalText.length > 30000 || clientName.length > 200) {
        return res.status(400).json({ error: "Input too long" });
      }

      const analysis = await analyzeProposal(proposalText, clientName);
      res.json(analysis);
    } catch (error) {
      console.error('Analyze proposal error:', error);
      res.status(500).json({ error: "Failed to analyze proposal" });
    }
  });

  // Create tasks from proposal analysis (protected)
  app.post("/api/clients/:clientId/create-tasks-from-proposal", isAuthenticated, async (req: any, res) => {
    try {
      const { clientId } = req.params;
      const { tasks } = req.body;

      if (!Array.isArray(tasks) || tasks.length === 0 || tasks.length > 50) {
        return res.status(400).json({ error: "tasks array is required (max 50)" });
      }
      if (!(await storage.getClient(clientId))) {
        return res.status(404).json({ error: "Client not found" });
      }

      const createdStories = [];
      const errors = [];

      for (const task of tasks) {
        try {
          const storyInput = {
            clientId,
            title: task.title || 'Untitled Task',
            description: task.description || '',
            priority: task.priority || 'Medium',
            status: 'To Do',
            person: '',
            assignedTo: null,
            estimatedEffortHours: typeof task.estimatedHours === 'number' ? task.estimatedHours : 0,
            dueDate: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
            progressPercent: 0,
            tags: [],
          };

          const validatedData = insertStorySchema.parse(storyInput);
          const story = await storage.createStory(validatedData);
          createdStories.push(story);
        } catch (taskError) {
          console.error('Failed to create task:', task.title, taskError);
          errors.push({ title: task.title, error: String(taskError) });
        }
      }

      if (createdStories.length === 0) {
        return res.status(400).json({
          error: "Failed to create any tasks",
          details: errors
        });
      }

      res.status(201).json({
        message: `Created ${createdStories.length} tasks from proposal`,
        stories: createdStories,
        errors: errors.length > 0 ? errors : undefined
      });
    } catch (error) {
      console.error('Create tasks from proposal error:', error);
      res.status(500).json({ error: "Failed to create tasks from proposal" });
    }
  });

  // Activity Log (protected)
  app.get("/api/activity", isAuthenticated, async (req: any, res) => {
    try {
      const parsedLimit = parseInt(req.query.limit as string, 10);
      const limit = Number.isFinite(parsedLimit) ? Math.min(Math.max(parsedLimit, 1), 200) : 10;
      // Invoice entries carry amounts (finance roles only); leave / work-from-home / overtime entries are private
      // to the people who decide them, plus the person who raised them
      const seeInvoices = perms.viewFinance(req.user);
      const seeRequests = perms.approveRequests(req.user);
      const seeAllWork = perms.viewAllStories(req.user);
      const seeTeamAdmin = perms.manageTeam(req.user);
      const mine = (l: any) => l.userId === req.user.id;
      // Story work follows the same rule as the boards: founders and the chief of staff see everyone's,
      // a team lead their team's, everyone else only their own.
      let visibleStory = (_id: string) => true;
      if (!seeAllWork) {
        const [allStories, mates] = await Promise.all([storage.getStories(), teamMatesFor(req.user)]);
        const ok = new Set(allStories.filter((s) => canSeeStory(req.user, s, mates)).map((s) => s.id));
        visibleStory = (id) => ok.has(id);
      }
      const hidden = (l: any) =>
        (l.entityType === 'invoice' && !seeInvoices) ||
        (l.entityType === 'request' && !seeRequests && !mine(l)) ||
        (l.entityType === 'story' && !mine(l) && !visibleStory(l.entityId)) ||
        (l.entityType === 'comment' && !seeAllWork && !mine(l)) ||
        (l.entityType === 'recurring' && !seeAllWork && !mine(l)) ||
        (l.entityType === 'user' && !seeTeamAdmin && !mine(l));
      const unfiltered = seeInvoices && seeRequests && seeAllWork && seeTeamAdmin;
      const logs = (await storage.getActivityLog(unfiltered ? limit : Math.min(limit * 10, 500))).filter((l) => !hidden(l)).slice(0, limit);
      res.json(logs);
    } catch (error) {
      console.error('Get activity error:', error);
      res.status(500).json({ error: "Failed to fetch activity log" });
    }
  });

  // Invoices (all protected with authentication)
  app.get("/api/clients/:clientId/invoices", isAuthenticated, async (req: any, res) => {
    try {
      if (!perms.viewFinance(req.user)) {
        return res.status(403).json({ error: "Access denied. Only founders and accountants can access invoices." });
      }
      const invoicesList = await storage.getInvoicesByClient(req.params.clientId);
      res.json(invoicesList);
    } catch (error) {
      console.error('Get invoices error:', error);
      res.status(500).json({ error: "Failed to fetch invoices" });
    }
  });

  app.post("/api/clients/:clientId/invoices", isAuthenticated, async (req: any, res) => {
    try {
      if (!perms.viewFinance(req.user)) {
        return res.status(403).json({ error: "Access denied. Only founders and accountants can access invoices." });
      }
      const data = insertInvoiceSchema.parse({
        ...req.body,
        clientId: req.params.clientId,
        issuedOn: req.body.issuedOn ? new Date(req.body.issuedOn) : new Date(),
      });
      const invoice = await storage.createInvoice(data);

      if (req.user?.id) {
        const client = await storage.getClient(req.params.clientId);
        await storage.createActivityLog({
          entityType: 'invoice',
          entityId: invoice.id,
          action: 'created',
          userId: req.user.id,
          details: `Added invoice "${invoice.label}" (₹${parseFloat(invoice.amount).toLocaleString('en-IN')}) to ${client?.name || 'client'}`,
        });
      }

      res.status(201).json(invoice);
    } catch (error) {
      if (error instanceof ZodError) {
        return res.status(400).json({ error: error.errors });
      }
      console.error('Create invoice error:', error);
      res.status(500).json({ error: "Failed to create invoice" });
    }
  });

  app.patch("/api/invoices/:id", isAuthenticated, async (req: any, res) => {
    try {
      if (!perms.viewFinance(req.user)) {
        return res.status(403).json({ error: "Access denied. Only founders and accountants can access invoices." });
      }
      const data = updateInvoiceSchema.parse({
        ...req.body,
        issuedOn: req.body.issuedOn ? new Date(req.body.issuedOn) : undefined,
      });
      const invoice = await storage.updateInvoice(req.params.id, data);

      if (!invoice) {
        return res.status(404).json({ error: "Invoice not found" });
      }

      if (req.user?.id) {
        const client = await storage.getClient(invoice.clientId);
        await storage.createActivityLog({
          entityType: 'invoice',
          entityId: invoice.id,
          action: 'updated',
          userId: req.user.id,
          details: `Updated invoice "${invoice.label}" (₹${parseFloat(invoice.amount).toLocaleString('en-IN')}) for ${client?.name || 'client'}`,
        });
      }

      res.json(invoice);
    } catch (error) {
      if (error instanceof ZodError) {
        return res.status(400).json({ error: error.errors });
      }
      console.error('Update invoice error:', error);
      res.status(500).json({ error: "Failed to update invoice" });
    }
  });

  app.delete("/api/invoices/:id", isAuthenticated, async (req: any, res) => {
    try {
      if (!perms.viewFinance(req.user)) {
        return res.status(403).json({ error: "Access denied. Only founders and accountants can access invoices." });
      }
      const invoice = await storage.getInvoice(req.params.id);
      const success = await storage.deleteInvoice(req.params.id);
      if (!success) {
        return res.status(404).json({ error: "Invoice not found" });
      }
      await removeStoredFiles([invoice?.fileData]);

      if (req.user?.id && invoice) {
        const client = await storage.getClient(invoice.clientId);
        await storage.createActivityLog({
          entityType: 'invoice',
          entityId: invoice.id,
          action: 'deleted',
          userId: req.user.id,
          details: `Deleted invoice "${invoice.label}" (₹${parseFloat(invoice.amount).toLocaleString('en-IN')}) from ${client?.name || 'client'}`,
        });
      }

      res.status(204).send();
    } catch (error) {
      console.error('Delete invoice error:', error);
      res.status(500).json({ error: "Failed to delete invoice" });
    }
  });

  // ---- Repeating tasks: founders and the chief of staff for anyone; a team lead for people in their own
  // team (or the whole team); everyone else only for themselves. Each sees and edits the rules they made. ----
  const allRepeating = (u: any) => perms.manageAllRepeating(u);
  // Every change to a repeating task is recorded (who, what), so a task that stopped can always be traced
  const logRule = (req: any, rule: { id: string; title: string }, action: string, details: string) =>
    storage.createActivityLog({ entityType: 'recurring', entityId: rule.id, action, userId: req.user.id, details }).catch((e) => console.error('Repeating task log failed:', e));
  const leadsTeam = (u: any) => (perms.isTeamLead(u) && u.team ? (u.team as string) : null);
  const forSelf = (data: any, u: any) => (allRepeating(u) || leadsTeam(u) ? data : { ...data, team: null, excludeIds: [], assigneeIds: [u.id] });
  /** A team lead may only target their own team or people in it. */
  const leadTargetsOk = async (data: { team?: string | null; assigneeIds: string[] }, u: any) => {
    const team = leadsTeam(u);
    if (!team || allRepeating(u)) return null;
    if (data.team) return data.team === team ? null : `You can only set up repeating tasks for the ${team} team.`;
    const mates = new Set(teamMatesOf(u, await storage.getAllUsers()).map((m) => m.id));
    mates.add(u.id);
    return data.assigneeIds.every((id) => mates.has(id)) ? null : `You can only set up repeating tasks for people in the ${team} team.`;
  };
  const ownRule = async (req: any, res: any, next: any) => {
    if (allRepeating(req.user)) return next();
    const rule = (await storage.listRecurringTasks()).find((t) => t.id === req.params.id);
    if (!rule || rule.createdBy !== req.user.id) return res.status(404).json({ error: "Repeating task not found" });
    next();
  };
  const validTargets = async (data: { team?: string | null; assigneeIds: string[] }) => {
    if (data.team && !isTeam(data.team)) return "Unknown team.";
    if (!data.team) {
      const ids = new Set((await storage.getAllUsers()).map((u) => u.id));
      if (data.assigneeIds.some((id) => !ids.has(id))) return "One of the chosen people no longer exists.";
    }
    return null;
  };

  app.get("/api/recurring-tasks", isAuthenticated, async (req: any, res) => {
    try {
      const rules = await storage.listRecurringTasks();
      res.json(allRepeating(req.user) ? rules : rules.filter((t) => t.createdBy === req.user.id));
    } catch (error) {
      console.error('List recurring tasks error:', error);
      res.status(500).json({ error: "Failed to fetch repeating tasks" });
    }
  });

  app.post("/api/recurring-tasks", isAuthenticated, async (req: any, res) => {
    try {
      const data = forSelf(recurringTaskInputSchema.parse(req.body), req.user);
      const bad = (await validTargets(data)) || (await leadTargetsOk(data, req.user));
      if (bad) return res.status(400).json({ error: bad });
      if (data.leadId ? !(await storage.getLead(data.leadId)) : !(await storage.getClient(data.clientId!))) {
        return res.status(404).json({ error: data.leadId ? "Lead not found" : "Client not found" });
      }
      const task = await storage.createRecurringTask({ ...data, startDate: data.startDate || istDate() }, req.user.id);
      await logRule(req, task, 'created', `Set up repeating task: ${task.title}`);
      const created = await generateNextOccurrences(task.id); // its next story appears on the board straight away
      res.status(201).json({ task, created });
    } catch (error) {
      if (error instanceof ZodError) return res.status(400).json({ error: error.errors.map((e) => e.message).join('. ') });
      console.error('Create recurring task error:', error);
      res.status(500).json({ error: "Failed to create the repeating task" });
    }
  });

  app.patch("/api/recurring-tasks/:id", isAuthenticated, ownRule, async (req: any, res) => {
    try {
      const body = req.body || {};
      const onlyToggle = Object.keys(body).length === 1 && typeof body.active === 'boolean';
      let patch: any;
      if (onlyToggle) {
        patch = { active: body.active };
      } else {
        const data = forSelf(recurringTaskInputSchema.parse(body), req.user);
        const bad = (await validTargets(data)) || (await leadTargetsOk(data, req.user));
        if (bad) return res.status(400).json({ error: bad });
        patch = { ...data, clientId: data.clientId || null, leadId: data.leadId || null, assigneeIds: data.team ? [] : data.assigneeIds, excludeIds: data.team ? data.excludeIds : [], team: data.team || null, dueTime: data.dueTime || null, endDate: data.endDate || null };
        if (!data.startDate) delete patch.startDate;
      }
      const task = await storage.updateRecurringTask(req.params.id, patch);
      if (!task) return res.status(404).json({ error: "Repeating task not found" });
      await logRule(req, task, onlyToggle ? (task.active ? 'resumed' : 'paused') : 'updated',
        `${onlyToggle ? (task.active ? 'Resumed' : 'Paused') : 'Changed'} repeating task: ${task.title}`);
      const created = task.active ? await generateNextOccurrences(task.id) : 0;
      res.json({ task, created });
    } catch (error) {
      if (error instanceof ZodError) return res.status(400).json({ error: error.errors.map((e) => e.message).join('. ') });
      console.error('Update recurring task error:', error);
      res.status(500).json({ error: "Failed to update the repeating task" });
    }
  });

  // Stop repeating but keep this one task: the chosen copy becomes an ordinary one-time story; the rule and its other unfinished copies go.
  app.post("/api/recurring-tasks/:id/make-one-time", isAuthenticated, ownRule, async (req: any, res) => {
    try {
      const rule = (await storage.listRecurringTasks()).find((t) => t.id === req.params.id);
      if (!rule) return res.status(404).json({ error: "Repeating task not found" });
      const storyId = String(req.body?.storyId || '');
      if (!storyId) return res.status(400).json({ error: "Which task should stay?" });
      const { removed } = await storage.makeRuleOneTime(rule.id, storyId).catch((e) => { throw Object.assign(new Error(e.message), { status: 400 }); });
      await logRule(req, rule, 'deleted', `Made repeating task one-time: ${rule.title} (${removed} other unfinished cop${removed === 1 ? 'y' : 'ies'} removed)`);
      res.json({ removed });
    } catch (e: any) {
      if (e?.status === 400) return res.status(400).json({ error: e.message });
      console.error('Make one-time error:', e); res.status(500).json({ error: "Failed to make it one-time" });
    }
  });

  // Delete a repeating task for good (whoever set it up, founders, the chief of staff: ownRule checks that).
  // Its unfinished copies go too, so nothing of it is left to do; finished copies stay as history.
  app.delete("/api/recurring-tasks/:id", isAuthenticated, ownRule, async (req: any, res) => {
    try {
      const rule = (await storage.listRecurringTasks()).find((t) => t.id === req.params.id);
      if (!rule) return res.status(404).json({ error: "Repeating task not found" });
      const removed = await storage.deleteOpenRuleCopies(rule.id);
      if (!(await storage.deleteRecurringTask(req.params.id))) return res.status(404).json({ error: "Repeating task not found" });
      await logRule(req, rule, 'deleted', `Deleted repeating task for good: ${rule.title} (${removed} unfinished cop${removed === 1 ? 'y' : 'ies'} removed)`);
      res.status(204).send();
    } catch (error) {
      console.error('Delete recurring task error:', error);
      res.status(500).json({ error: "Failed to delete the repeating task" });
    }
  });

  // ---- Employee services: leave, work from home, overtime ----
  app.get("/api/requests", isAuthenticated, async (req: any, res) => {
    try {
      const seeAll = req.query.scope === 'all' && (perms.approveRequests(req.user) || perms.manageTeam(req.user) || perms.viewPayroll(req.user));
      res.json(await storage.listEmployeeRequests(seeAll ? {} : { userId: req.user.id }));
    } catch (error) {
      console.error('List requests error:', error);
      res.status(500).json({ error: "Failed to fetch requests" });
    }
  });

  app.post("/api/requests", isAuthenticated, async (req: any, res) => {
    try {
      const data = employeeRequestInputSchema.parse(req.body);
      const today = istDate();
      if (data.startDate < addDays(today, -30)) return res.status(400).json({ error: "You can only raise requests for the last 30 days." });
      if (data.startDate > addDays(today, 365)) return res.status(400).json({ error: "That date is too far ahead." });
      if (data.type === 'ot' && data.startDate > today) return res.status(400).json({ error: "Overtime can only be logged for today or earlier." });
      if (data.type !== 'ot' && data.endDate && data.endDate > addDays(data.startDate, 60)) return res.status(400).json({ error: "A single request can cover at most 60 days." });
      const row = await storage.createEmployeeRequest(req.user.id, data);
      await storage.createActivityLog({ entityType: 'request', entityId: row.id, action: 'created', userId: req.user.id, details: `Raised ${data.type === 'ot' ? 'overtime' : data.type === 'wfh' ? 'work from home' : 'leave'} request for ${data.startDate}${row.endDate !== row.startDate ? ' to ' + row.endDate : ''}` });
      // Notifications must never make a request fail
      try { await notifyRequestRaised(row, req.user); } catch (e) { console.error('Notify (raised) failed:', e); }
      res.status(201).json(row);
    } catch (error) {
      if (error instanceof ZodError) return res.status(400).json({ error: error.errors.map((e) => e.message).join('. ') });
      console.error('Create request error:', error);
      res.status(500).json({ error: "Failed to raise the request" });
    }
  });

  app.patch("/api/requests/:id", requireRole(perms.approveRequests, "Access denied. Founder or Chief of Staff role required."), async (req: any, res) => {
    try {
      const status = req.body?.status;
      if (status !== 'approved' && status !== 'rejected') return res.status(400).json({ error: "Status must be approved or rejected." });
      const existing = await storage.getEmployeeRequest(req.params.id);
      if (!existing) return res.status(404).json({ error: "Request not found" });
      if (existing.userId === req.user.id && !perms.isFounder(req.user)) return res.status(403).json({ error: "You cannot approve your own request." });
      const requester = await storage.getUser(existing.userId);
      if (!requester || !canDecideRequest(req.user, requester)) return res.status(403).json({ error: "You are not allowed to decide this person's request." });
      const note = typeof req.body.note === 'string' && req.body.note.trim() ? req.body.note.trim().slice(0, 500) : null;
      const row = await storage.decideEmployeeRequest(req.params.id, status, req.user.id, note);
      if (!row) return res.status(409).json({ error: "This request was already decided." });
      await storage.createActivityLog({ entityType: 'request', entityId: row.id, action: status, userId: req.user.id, details: `${status === 'approved' ? 'Approved' : 'Rejected'} a ${row.type === 'ot' ? 'overtime' : row.type === 'wfh' ? 'work from home' : 'leave'} request` });
      try { await notifyRequestDecided(row, requester, req.user); } catch (e) { console.error('Notify (decided) failed:', e); }
      res.json(row);
    } catch (error) {
      console.error('Decide request error:', error);
      res.status(500).json({ error: "Failed to update the request" });
    }
  });

  app.delete("/api/requests/:id", isAuthenticated, async (req: any, res) => {
    try {
      const existing = await storage.getEmployeeRequest(req.params.id);
      if (!existing) return res.status(404).json({ error: "Request not found" });
      if (existing.userId !== req.user.id) return res.status(403).json({ error: "You can only withdraw your own requests." });
      if (existing.status !== 'pending') return res.status(409).json({ error: "Only pending requests can be withdrawn." });
      await clearWithdrawn(req.params.id);
      await storage.deleteEmployeeRequest(req.params.id);
      res.status(204).send();
    } catch (error) {
      console.error('Delete request error:', error);
      res.status(500).json({ error: "Failed to withdraw the request" });
    }
  });

  // ---- Personal notifications (the bell). Everyone only ever sees their own. ----
  app.get("/api/notifications", isAuthenticated, async (req: any, res) => {
    try {
      const [items, unread] = await Promise.all([storage.listNotifications(req.user.id, 50), storage.countUnreadNotifications(req.user.id)]);
      res.json({ items, unread });
    } catch (error) {
      console.error('List notifications error:', error);
      res.status(500).json({ error: "Failed to fetch notifications" });
    }
  });

  app.post("/api/notifications/read", isAuthenticated, async (req: any, res) => {
    try {
      const ids = Array.isArray(req.body?.ids) ? req.body.ids.filter((x: unknown) => typeof x === 'string' && UUID_RE.test(x)).slice(0, 200) : undefined;
      const marked = await storage.markNotificationsRead(req.user.id, ids);
      res.json({ marked });
    } catch (error) {
      console.error('Mark notifications read error:', error);
      res.status(500).json({ error: "Failed to update notifications" });
    }
  });

  // Founder overview: what happened per team and per person (founders and the chief of staff)
  app.get("/api/overview", isAuthenticated, async (req: any, res) => {
    try {
      const asTeamLead = !perms.viewOverview(req.user) && perms.isTeamLead(req.user) && !!req.user.team;
      if (!perms.viewOverview(req.user) && !asTeamLead) return res.status(403).json({ error: "Founders, the Chief of Staff and team leads only." });
      // A custom range: ?from=YYYY-MM-DD&to=YYYY-MM-DD (India dates, both days included, at most a year)
      const ymdOk = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
      let range: { start: Date; end: Date } | undefined;
      if (ymdOk(req.query.from) && ymdOk(req.query.to)) {
        const a = req.query.from <= req.query.to ? req.query.from : req.query.to;
        const b = req.query.from <= req.query.to ? req.query.to : req.query.from;
        range = { start: new Date(`${a}T00:00:00+05:30`), end: new Date(`${addDays(b, 1)}T00:00:00+05:30`) };
        if (Number.isNaN(range.start.getTime()) || range.end.getTime() - range.start.getTime() > 366 * 86400000) return res.status(400).json({ error: "Pick a range of up to a year." });
      }
      const period = range ? "custom" as const : isPeriod(req.query.period) ? req.query.period : "today";
      // Fetch a bit more than the period so "last active" has something to show
      const startMs = (range ? range.start : periodRange(period as Period).start).getTime();
      const since = new Date(Math.min(startMs, Date.now() - 35 * 86400000));
      const [users, stories, clients, comments, activity, requests, leads] = await Promise.all([
        storage.getAllUsers(), storage.getStories(), storage.getClients(), storage.getCommentsSince(since), storage.getActivitySince(since), storage.listEmployeeRequests(), storage.getLeads(),
      ]);
      if (!asTeamLead) return res.json(computeOverview({ users, stories, clients, leads, comments, activity, requests, period, range }));
      // A team lead gets the same overview, cut down to their own team
      const mates = teamMatesOf(req.user, users);
      const ids = new Set(mates.map((u) => u.id));
      const teamStories = stories.filter((s) => canSeeStory(req.user, s, mates));
      const storyIds = new Set(teamStories.map((s) => s.id));
      const view = computeOverview({
        users: mates, stories: teamStories, clients, leads,
        comments: comments.filter((c: any) => storyIds.has(c.storyId)),
        activity: activity.filter((a: any) => ids.has(a.userId)),
        requests: requests.filter((r: any) => ids.has(r.userId)),
        period, range,
      });
      res.json({ ...view, teams: view.teams.filter((t) => t.team === req.user.team) });
    } catch (error) {
      console.error('Overview error:', error);
      res.status(500).json({ error: "Failed to build the overview" });
    }
  });

  // Comments that @mention the signed-in person (never anyone else's)
  app.get("/api/mentions", isAuthenticated, async (req: any, res) => {
    try {
      // Each mention is "new" until the person replies on that story afterwards ("answered") or ticks it ("done")
      const list = await storage.getMentions(req.user.id, nameOf(req.user), new Date(Date.now() - 14 * 86400000));
      const [lastReply, done] = await Promise.all([
        storage.getMyLastCommentOn(req.user.id, Array.from(new Set(list.map((m) => m.storyId)))),
        storage.getMentionDone(req.user.id, list.map((m) => m.id)),
      ]);
      res.json(list.map((m) => ({
        ...m,
        state: done.has(m.id) ? 'done' : (lastReply.get(m.storyId) ?? 0) > new Date(m.createdAt).getTime() ? 'answered' : 'new',
      })));
    } catch (error) {
      console.error('Mentions error:', error);
      res.status(500).json({ error: "Failed to fetch mentions" });
    }
  });

  // "Done" on a mention that needs no reply. Only for a comment that really mentions this person.
  app.post("/api/mentions/:commentId/done", isAuthenticated, async (req: any, res) => {
    try {
      const list = await storage.getMentions(req.user.id, nameOf(req.user), new Date(Date.now() - 60 * 86400000));
      const m = list.find((x) => x.id === req.params.commentId);
      if (!m) return res.status(404).json({ error: "Mention not found" });
      await storage.addMentionDone(req.user.id, m.id);
      await storage.markMyStoryNotificationsRead(req.user.id, m.storyId, ['mention']);
      res.json({ ok: true });
    } catch (error) {
      console.error('Mention done error:', error);
      res.status(500).json({ error: "Failed to update the mention" });
    }
  });

  // Users (for internal dashboard - founders only, verified by email allowlist)
  app.get("/api/analytics/team", isAuthenticated, async (req: any, res) => {
    try {
      if (!perms.viewTeamStats(req.user)) {
        return res.status(403).json({ error: "Access denied. Founder or Chief of Staff role required." });
      }

      const allUsers = await storage.getAllUsers();
      const allStories = await storage.getStories();
      
      const teamStats = allUsers.map(u => {
        const userStories = allStories.filter(s => s.assignedTo === u.id || (!s.assignedTo && s.person?.toLowerCase() === `${u.firstName || ''} ${u.lastName || ''}`.trim().toLowerCase()));
        
        const completedStories = userStories.filter(s => s.status === 'Done');
        const overdueStories = userStories.filter(s => s.status !== 'Done' && new Date(s.dueDate) < new Date());
        const totalEstimatedHours = userStories.reduce((acc, s) => acc + (s.estimatedEffortHours || 0), 0);
        
        return {
          user: u,
          totalAssigned: userStories.length,
          completed: completedStories.length,
          overdue: overdueStories.length,
          totalEstimatedHours,
        };
      });

      res.json(teamStats);
    } catch (error) {
      console.error('Get team analytics error:', error);
      res.status(500).json({ error: "Failed to fetch team analytics" });
    }
  });

  app.get("/api/users", isAuthenticated, async (req: any, res) => {
    try {
      const usersList = await storage.getAllUsers();
      // Everyone needs names to assign tasks; contact details and shareholding are for managers only
      if (!perms.viewContactDetails(req.user)) {
        return res.json(usersList.map((u) => ({
          id: u.id,
          firstName: u.firstName,
          lastName: u.lastName,
          profileImageUrl: u.profileImageUrl,
          userType: u.userType,
          role: u.role,
          team: u.team, // team leads filter their board by the people in their team
        })));
      }
      res.json(usersList);
    } catch (error) {
      console.error('Get users error:', error);
      res.status(500).json({ error: "Failed to fetch users" });
    }
  });

  app.post("/api/users", requireTeamManager, async (req: any, res) => {
    try {
      const { userType } = req.body;
      const firstName = String(req.body.firstName ?? '').trim();
      const lastName = String(req.body.lastName ?? '').trim(); // optional: many people go by one name
      const email = String(req.body.email ?? '').trim().toLowerCase();
      if (!firstName) {
        return res.status(400).json({ error: "Enter the first name." });
      }
      if (email && !isEmail(email)) {
        return res.status(400).json({ error: "That email address does not look right." });
      }
      const type = userType || 'employee';
      if (!isRole(type)) {
        return res.status(400).json({ error: `Invalid userType. Use one of: ${ROLES.join(', ')}` });
      }
      if (type === 'founder' && !isFounder(req.user)) {
        return res.status(403).json({ error: "Only founders can create founders." });
      }
      if (email && (await storage.getUserByEmail(email))) {
        return res.status(409).json({ error: "A team member with this email already exists." });
      }
      const user = await storage.createEmployee({
        firstName,
        lastName,
        email: email || null,
        userType: type,
        role: legacyRoleColumn(type),
      });
      await storage.createActivityLog({ entityType: 'user', entityId: user.id, action: 'created', userId: req.user.id, details: `Added team member: ${fullNameOf(user)}` });
      res.status(201).json(user);
    } catch (error) {
      if (((error as any)?.code ?? (error as any)?.cause?.code) === '23505') {
        return res.status(409).json({ error: "A team member with this email already exists." });
      }
      console.error('Create employee error:', error);
      res.status(500).json({ error: "Failed to create employee" });
    }
  });

  app.patch("/api/users/:id", isAuthenticated, async (req: any, res) => {
    try {
      if (!perms.manageTeam(req.user)) {
        return res.status(403).json({ error: "Access denied. Founder or HR role required." });
      }

      const data = updateUserProfileSchema.parse(req.body);
      if (data.userType !== undefined && !isRole(data.userType)) {
        return res.status(400).json({ error: `Invalid userType. Use one of: ${ROLES.join(', ')}` });
      }
      if (data.team !== undefined && data.team !== null && data.team !== '' && !isTeam(data.team)) {
        return res.status(400).json({ error: "Unknown team." });
      }
      if (data.team === '') data.team = null;
      if (data.workPattern !== undefined && !isWorkPattern(data.workPattern)) {
        return res.status(400).json({ error: "Unknown work pattern." });
      }

      const target = await storage.getUser(req.params.id);
      if (!target) {
        return res.status(404).json({ error: "User not found" });
      }

      // Promoting to, demoting, or editing a founder is reserved for founders (HR must not self-escalate)
      if (!isFounder(req.user)) {
        if (data.userType === 'founder' || isFounder(target) || data.shareholdingPercent !== undefined) {
          return res.status(403).json({ error: "Only founders can change founder status or shareholding." });
        }
      }
      // Never leave the company without a founder
      if (isFounder(target) && data.userType !== undefined && data.userType !== 'founder') {
        const founders = (await storage.getAllUsers()).filter((u) => isFounder(u));
        if (founders.length <= 1) {
          return res.status(400).json({ error: "There must be at least one founder." });
        }
      }
      const user = await storage.updateUserProfile(
        req.params.id,
        (data.userType ? { ...data, role: legacyRoleColumn(data.userType) } : data) as any
      );

      if (!user) {
        return res.status(404).json({ error: "User not found" });
      }

      if (req.user?.id) {
        await storage.createActivityLog({
          entityType: 'user',
          entityId: user.id,
          action: 'updated',
          userId: req.user.id,
          details: `Updated user profile for ${user.firstName || user.email}`,
        });
      }

      res.json(user);
    } catch (error) {
      if (error instanceof ZodError) {
        return res.status(400).json({ error: error.errors });
      }
      console.error('Update user error:', error);
      res.status(500).json({ error: "Failed to update user" });
    }
  });

  // Founder Investments (verified by email allowlist)
  app.get("/api/founder-investments", isAuthenticated, async (req: any, res) => {
    try {
      if (!perms.manageInternal(req.user)) {
        return res.status(403).json({ error: "Only founders can view investments" });
      }

      const investments = await storage.getFounderInvestments();
      res.json(investments);
    } catch (error) {
      console.error('Get investments error:', error);
      res.status(500).json({ error: "Failed to fetch investments" });
    }
  });

  app.post("/api/founder-investments", isAuthenticated, async (req: any, res) => {
    try {
      if (!perms.manageInternal(req.user)) {
        return res.status(403).json({ error: "Only founders can add investments" });
      }

      const data = insertFounderInvestmentSchema.parse({
        ...req.body,
        investedOn: req.body.investedOn ? new Date(req.body.investedOn) : new Date(),
      });
      const investment = await storage.createFounderInvestment(data);

      res.status(201).json(investment);
    } catch (error) {
      if (error instanceof ZodError) {
        return res.status(400).json({ error: error.errors });
      }
      console.error('Create investment error:', error);
      res.status(500).json({ error: "Failed to create investment" });
    }
  });

  app.patch("/api/founder-investments/:id", isAuthenticated, async (req: any, res) => {
    try {
      if (!perms.manageInternal(req.user)) {
        return res.status(403).json({ error: "Only founders can update investments" });
      }

      const data = updateFounderInvestmentSchema.parse({
        ...req.body,
        investedOn: req.body.investedOn ? new Date(req.body.investedOn) : undefined,
      });
      const investment = await storage.updateFounderInvestment(req.params.id, data);

      if (!investment) {
        return res.status(404).json({ error: "Investment not found" });
      }

      res.json(investment);
    } catch (error) {
      if (error instanceof ZodError) {
        return res.status(400).json({ error: error.errors });
      }
      console.error('Update investment error:', error);
      res.status(500).json({ error: "Failed to update investment" });
    }
  });

  app.delete("/api/founder-investments/:id", isAuthenticated, async (req: any, res) => {
    try {
      if (!perms.manageInternal(req.user)) {
        return res.status(403).json({ error: "Only founders can delete investments" });
      }

      const success = await storage.deleteFounderInvestment(req.params.id);
      if (!success) {
        return res.status(404).json({ error: "Investment not found" });
      }

      res.status(204).send();
    } catch (error) {
      console.error('Delete investment error:', error);
      res.status(500).json({ error: "Failed to delete investment" });
    }
  });

  // Internal Documents (founders only)
  app.get("/api/internal-documents", isAuthenticated, async (req: any, res) => {
    try {
      if (!perms.manageInternal(req.user)) {
        return res.status(403).json({ error: "Only founders can view documents" });
      }

      const documents = await storage.getInternalDocuments();
      res.json(documents);
    } catch (error) {
      console.error('Get documents error:', error);
      res.status(500).json({ error: "Failed to fetch documents" });
    }
  });

  app.post("/api/internal-documents", isAuthenticated, async (req: any, res) => {
    try {
      if (!perms.manageInternal(req.user)) {
        return res.status(403).json({ error: "Only founders can add documents" });
      }

      const data = insertInternalDocumentSchema.parse({
        ...req.body,
        uploadedById: req.user.id,
      });
      const document = await storage.createInternalDocument(data);
      res.status(201).json(document);
    } catch (error) {
      if (error instanceof ZodError) {
        return res.status(400).json({ error: error.errors });
      }
      console.error('Create document error:', error);
      res.status(500).json({ error: "Failed to create document" });
    }
  });

  app.patch("/api/internal-documents/:id", isAuthenticated, async (req: any, res) => {
    try {
      if (!perms.manageInternal(req.user)) {
        return res.status(403).json({ error: "Only founders can update documents" });
      }

      const data = updateInternalDocumentSchema.parse(req.body);
      const document = await storage.updateInternalDocument(req.params.id, data);

      if (!document) {
        return res.status(404).json({ error: "Document not found" });
      }

      res.json(document);
    } catch (error) {
      if (error instanceof ZodError) {
        return res.status(400).json({ error: error.errors });
      }
      console.error('Update document error:', error);
      res.status(500).json({ error: "Failed to update document" });
    }
  });

  app.delete("/api/internal-documents/:id", isAuthenticated, async (req: any, res) => {
    try {
      if (!perms.manageInternal(req.user)) {
        return res.status(403).json({ error: "Only founders can delete documents" });
      }

      const doc = await storage.getInternalDocument(req.params.id);
      const success = await storage.deleteInternalDocument(req.params.id);
      if (!success) {
        return res.status(404).json({ error: "Document not found" });
      }
      await removeStoredFiles([doc?.fileData]);

      res.status(204).send();
    } catch (error) {
      console.error('Delete document error:', error);
      res.status(500).json({ error: "Failed to delete document" });
    }
  });

  // Leads (read: all authenticated; write: founders only)
  app.get("/api/leads", isAuthenticated, async (req: any, res) => {
    try {
      const leadsList = await storage.getLeads();
      res.json(leadsList);
    } catch (error) {
      console.error('Get leads error:', error);
      res.status(500).json({ error: "Failed to fetch leads" });
    }
  });

  app.get("/api/leads/:id", isAuthenticated, async (req: any, res) => {
    try {
      const lead = await storage.getLead(req.params.id);
      if (!lead) {
        return res.status(404).json({ error: "Lead not found" });
      }
      res.json(lead);
    } catch (error) {
      console.error('Get lead error:', error);
      res.status(500).json({ error: "Failed to fetch lead" });
    }
  });

  app.post("/api/leads", isAuthenticated, async (req: any, res) => {
    try {
      const data = insertLeadSchema.parse({ ...req.body, ownerId: req.user.id });
      const lead = await storage.createLead(data);

      if (req.user?.id) {
        await storage.createActivityLog({
          entityType: 'lead',
          entityId: lead.id,
          action: 'created',
          userId: req.user.id,
          details: `Created lead: ${lead.name}`,
        });
      }

      res.status(201).json(lead);
    } catch (error) {
      if (error instanceof ZodError) {
        return res.status(400).json({ error: error.errors });
      }
      console.error('Create lead error:', error);
      res.status(500).json({ error: "Failed to create lead" });
    }
  });

  app.patch("/api/leads/:id", isAuthenticated, async (req: any, res) => {
    try {
      const data = updateLeadSchema.parse(req.body);
      const lead = await storage.updateLead(req.params.id, data);
      if (!lead) {
        return res.status(404).json({ error: "Lead not found" });
      }
      res.json(lead);
    } catch (error) {
      if (error instanceof ZodError) {
        return res.status(400).json({ error: error.errors });
      }
      console.error('Update lead error:', error);
      res.status(500).json({ error: "Failed to update lead" });
    }
  });

  app.delete("/api/leads/:id", isAuthenticated, async (req: any, res) => {
    try {
      if (!UUID_RE.test(req.params.id)) return res.status(404).json({ error: "Lead not found" });
      const lead = await storage.getLead(req.params.id);
      if (!lead) {
        return res.status(404).json({ error: "Lead not found" });
      }
      // Deleting a lead takes its tasks with it, so only founders may delete one that has any
      const leadStories = await storage.getStoriesByLead(lead.id);
      const hasRules = (await storage.listRecurringTasks()).some((t) => t.leadId === lead.id);
      if ((leadStories.length || hasRules) && !perms.isFounder(req.user)) {
        return res.status(403).json({ error: "This lead has tasks, so only a founder can delete it. Move it to Lost instead." });
      }
      const fileUrls = await collectLeadFileUrls(leadStories);
      if (!(await storage.deleteLead(lead.id))) {
        return res.status(404).json({ error: "Lead not found" });
      }
      await removeStoredFiles(fileUrls);
      await storage.createActivityLog({
        entityType: 'lead', entityId: lead.id, action: 'deleted', userId: req.user.id,
        details: `Deleted lead: ${lead.name}${leadStories.length ? ` (with ${leadStories.length} task${leadStories.length === 1 ? '' : 's'})` : ''}`,
      });
      res.status(204).send();
    } catch (error) {
      console.error('Delete lead error:', error);
      res.status(500).json({ error: "Failed to delete lead" });
    }
  });

  // Revenue Targets (founders only)
  app.get("/api/revenue-targets", isAuthenticated, async (req: any, res) => {
    try {
      if (!perms.viewFinance(req.user)) {
        return res.status(403).json({ error: "Only founders and accountants can view revenue targets" });
      }
      const targets = await storage.getRevenueTargets();
      res.json(targets);
    } catch (error) {
      console.error('Get revenue targets error:', error);
      res.status(500).json({ error: "Failed to fetch revenue targets" });
    }
  });

  app.post("/api/revenue-targets", isAuthenticated, async (req: any, res) => {
    try {
      if (!perms.setRevenueTargets(req.user)) {
        return res.status(403).json({ error: "Only founders can set revenue targets" });
      }
      const data = insertRevenueTargetSchema.parse({
        ...req.body,
        ownerId: req.user.id,
      });
      const target = await storage.upsertRevenueTarget(data);
      res.status(201).json(target);
    } catch (error) {
      if (error instanceof ZodError) {
        return res.status(400).json({ error: error.errors });
      }
      console.error('Upsert revenue target error:', error);
      res.status(500).json({ error: "Failed to save revenue target" });
    }
  });

  // Client Communications (all authenticated)
  app.get("/api/clients/:clientId/communications", isAuthenticated, async (req: any, res) => {
    try {
      const comms = await storage.getCommunicationsByClient(req.params.clientId);
      res.json(comms);
    } catch (error) {
      console.error('Get communications error:', error);
      res.status(500).json({ error: "Failed to fetch communications" });
    }
  });

  app.post("/api/clients/:clientId/communications", isAuthenticated, async (req: any, res) => {
    try {
      const data = insertClientCommunicationSchema.parse({
        ...req.body,
        clientId: req.params.clientId,
        loggedBy: req.user.firstName || req.user.email || req.user.id,
      });
      const comm = await storage.createClientCommunication(data);
      res.status(201).json(comm);
    } catch (error) {
      if (error instanceof ZodError) {
        return res.status(400).json({ error: error.errors });
      }
      console.error('Create communication error:', error);
      res.status(500).json({ error: "Failed to create communication" });
    }
  });

  app.delete("/api/communications/:id", isAuthenticated, async (req: any, res) => {
    try {
      if (!perms.manageTeam(req.user)) {
        return res.status(403).json({ error: "Access denied. Only admins can delete communication logs." });
      }
      if (!UUID_RE.test(req.params.id)) {
        return res.status(404).json({ error: "Communication not found" });
      }
      const success = await storage.deleteClientCommunication(req.params.id);
      if (!success) {
        return res.status(404).json({ error: "Communication not found" });
      }
      res.status(204).send();
    } catch (error) {
      console.error('Delete communication error:', error);
      res.status(500).json({ error: "Failed to delete communication" });
    }
  });

  // Announcements (read: all authenticated; write: founders only)
  app.get("/api/announcements", isAuthenticated, async (req: any, res) => {
    try {
      const announcementsList = await storage.getAnnouncements();
      res.json(announcementsList);
    } catch (error) {
      console.error('Get announcements error:', error);
      res.status(500).json({ error: "Failed to fetch announcements" });
    }
  });

  app.post("/api/announcements", isAuthenticated, async (req: any, res) => {
    try {
      if (!perms.manageAnnouncements(req.user)) {
        return res.status(403).json({ error: "Only founders, the Chief of Staff or HR can post announcements" });
      }
      const data = insertAnnouncementSchema.parse({
        ...req.body,
        postedBy: req.user.firstName || req.user.email || req.user.id,
      });
      const announcement = await storage.createAnnouncement(data);
      // Pop-up for everyone else (a failure here must not undo the announcement)
      try {
        const everyone = (await storage.getAllUsers()).filter((u) => u.id !== req.user.id);
        await storage.createNotifications(everyone.map((u) => ({
          userId: u.id, type: "announcement", entityType: "announcement", entityId: announcement.id, link: "/announcements",
          title: `📢 ${announcement.title}`,
          message: `${announcement.postedBy}: ${String(announcement.body).slice(0, 160)}`,
        })));
      } catch (e) {
        console.error('Announcement notifications error:', e);
      }
      res.status(201).json(announcement);
    } catch (error) {
      if (error instanceof ZodError) {
        return res.status(400).json({ error: error.errors });
      }
      console.error('Create announcement error:', error);
      res.status(500).json({ error: "Failed to create announcement" });
    }
  });

  app.patch("/api/announcements/:id", isAuthenticated, async (req: any, res) => {
    try {
      if (!perms.manageAnnouncements(req.user)) {
        return res.status(403).json({ error: "Only founders, the Chief of Staff or HR can edit announcements" });
      }
      const data = updateAnnouncementSchema.parse(req.body);
      const announcement = await storage.updateAnnouncement(req.params.id, data);
      if (!announcement) {
        return res.status(404).json({ error: "Announcement not found" });
      }
      res.json(announcement);
    } catch (error) {
      if (error instanceof ZodError) {
        return res.status(400).json({ error: error.errors });
      }
      console.error('Update announcement error:', error);
      res.status(500).json({ error: "Failed to update announcement" });
    }
  });

  app.delete("/api/announcements/:id", isAuthenticated, async (req: any, res) => {
    try {
      if (!perms.manageAnnouncements(req.user)) {
        return res.status(403).json({ error: "Only founders, the Chief of Staff or HR can delete announcements" });
      }
      const success = await storage.deleteAnnouncement(req.params.id);
      if (!success) {
        return res.status(404).json({ error: "Announcement not found" });
      }
      res.status(204).send();
    } catch (error) {
      console.error('Delete announcement error:', error);
      res.status(500).json({ error: "Failed to delete announcement" });
    }
  });

  // ─── Salary Records (Owner + HR only) ───────────────────────────────────────
  app.get("/api/salary-records", requirePayrollView, async (req: any, res) => {
    try {
      const { employeeId } = req.query;
      const records = await storage.getSalaryRecords(employeeId as string | undefined);
      res.json(records);
    } catch (error) {
      console.error('Get salary records error:', error);
      res.status(500).json({ error: "Failed to fetch salary records" });
    }
  });

  app.post("/api/salary-records", requirePayrollEdit, async (req: any, res) => {
    try {
      const data = insertSalaryRecordSchema.parse({ ...req.body, createdBy: req.user.id });
      const record = await storage.createSalaryRecord(data);
      res.status(201).json(record);
    } catch (error) {
      if (error instanceof ZodError) return res.status(400).json({ error: error.errors });
      console.error('Create salary record error:', error);
      res.status(500).json({ error: "Failed to create salary record" });
    }
  });

  app.patch("/api/salary-records/:id", requirePayrollEdit, async (req: any, res) => {
    try {
      const data = updateSalaryRecordSchema.parse(req.body);
      const record = await storage.updateSalaryRecord(req.params.id, data);
      if (!record) return res.status(404).json({ error: "Salary record not found" });
      res.json(record);
    } catch (error) {
      if (error instanceof ZodError) return res.status(400).json({ error: error.errors });
      console.error('Update salary record error:', error);
      res.status(500).json({ error: "Failed to update salary record" });
    }
  });

  app.delete("/api/salary-records/:id", requirePayrollEdit, async (req: any, res) => {
    try {
      const success = await storage.deleteSalaryRecord(req.params.id);
      if (!success) return res.status(404).json({ error: "Salary record not found" });
      res.status(204).send();
    } catch (error) {
      console.error('Delete salary record error:', error);
      res.status(500).json({ error: "Failed to delete salary record" });
    }
  });

  // ─── Incentives (Owner + HR only) ───────────────────────────────────────────
  app.get("/api/incentives", requirePayrollView, async (req: any, res) => {
    try {
      const { employeeId } = req.query;
      const records = await storage.getIncentives(employeeId as string | undefined);
      res.json(records);
    } catch (error) {
      console.error('Get incentives error:', error);
      res.status(500).json({ error: "Failed to fetch incentives" });
    }
  });

  app.post("/api/incentives", requirePayrollEdit, async (req: any, res) => {
    try {
      const data = insertIncentiveSchema.parse({ ...req.body, createdBy: req.user.id });
      const incentive = await storage.createIncentive(data);
      res.status(201).json(incentive);
    } catch (error) {
      if (error instanceof ZodError) return res.status(400).json({ error: error.errors });
      console.error('Create incentive error:', error);
      res.status(500).json({ error: "Failed to create incentive" });
    }
  });

  app.patch("/api/incentives/:id", requirePayrollEdit, async (req: any, res) => {
    try {
      const data = updateIncentiveSchema.parse(req.body);
      const incentive = await storage.updateIncentive(req.params.id, data);
      if (!incentive) return res.status(404).json({ error: "Incentive not found" });
      res.json(incentive);
    } catch (error) {
      if (error instanceof ZodError) return res.status(400).json({ error: error.errors });
      console.error('Update incentive error:', error);
      res.status(500).json({ error: "Failed to update incentive" });
    }
  });

  app.delete("/api/incentives/:id", requirePayrollEdit, async (req: any, res) => {
    try {
      const success = await storage.deleteIncentive(req.params.id);
      if (!success) return res.status(404).json({ error: "Incentive not found" });
      res.status(204).send();
    } catch (error) {
      console.error('Delete incentive error:', error);
      res.status(500).json({ error: "Failed to delete incentive" });
    }
  });

  // ─── Cron: Deadline Notifications ───────────────────────────────────────────
  // Called by Vercel Cron daily — sends email reminders for tasks due within 24h
  app.get("/api/cron/check-deadlines", async (req: any, res) => {
    try {
      // Verify cron secret to prevent unauthorized calls
      const cronSecret = process.env.CRON_SECRET;
      if (!cronSecret) {
        return res.status(503).json({ error: "Cron is disabled: CRON_SECRET is not configured" });
      }
      if (req.headers.authorization !== `Bearer ${cronSecret}`) {
        return res.status(401).json({ error: "Unauthorized" });
      }
      const result = await sendDeadlineReminders();
      res.json({ success: true, ...result });
    } catch (error) {
      console.error('Cron deadline check error:', error);
      res.status(500).json({ error: "Failed to run deadline check" });
    }
  });

  // ---- Present / absent ----
  // Per person and day, from the daily (repeating) stories: updated one = present, nothing by the end of the day = absent.
  // Founders and the Chief of Staff see and mark everyone, a team lead their own team, everyone else only themselves.
  const attendancePeople = async (viewer: any) => {
    const all = await storage.getAllUsers();
    if (perms.manageTeam(viewer)) return { all, seen: all, canMark: (t: any) => true };
    const mates = teamMatesOf(viewer, all);
    const seen = mates.length ? mates : all.filter((u) => u.id === viewer.id);
    return { all, seen, canMark: (t: any) => mates.length > 0 && t.id !== viewer.id && mates.some((m) => m.id === t.id) };
  };
  app.get("/api/attendance", isAuthenticated, async (req: any, res) => {
    try {
      if (!ymdOk(req.query.from) || !ymdOk(req.query.to) || req.query.from > req.query.to || Date.parse(req.query.to) - Date.parse(req.query.from) > 100 * 86400000) return res.status(400).json({ error: "Pick a valid date range (up to 100 days)." });
      const { seen, canMark } = await attendancePeople(req.user);
      const byId = new Map(seen.map((u) => [u.id, u]));
      const { days, marks } = await storage.getAttendanceDays(req.query.from, req.query.to, seen.map((u) => u.id));
      const markOf = new Map(marks.map((m) => [`${m.userId}|${m.markDate}`, m]));
      const today = istDate();
      const rows = new Map<string, AttRow>();
      for (const d of days) {
        const u = byId.get(d.userId); if (!u) continue;
        const m = markOf.get(`${d.userId}|${d.date}`);
        rows.set(`${d.userId}|${d.date}`, { userId: u.id, userName: fullNameOf(u), team: u.team ?? null, date: d.date, stories: d.stories, updated: d.updated, mark: (m?.mark as AttMark) ?? null, markedByName: m?.markedByName ?? null,
          status: attendanceStatus({ date: d.date, today, updated: d.updated, mark: (m?.mark as AttMark) ?? null }) });
      }
      // a hand mark on a day without daily stories still counts
      for (const m of marks) {
        const u = byId.get(m.userId); if (!u || rows.has(`${m.userId}|${m.markDate}`)) continue;
        rows.set(`${m.userId}|${m.markDate}`, { userId: u.id, userName: fullNameOf(u), team: u.team ?? null, date: m.markDate, stories: 0, updated: 0, mark: m.mark as AttMark, markedByName: m.markedByName, status: m.mark as AttMark as AttStatus });
      }
      res.json({ today, rows: Array.from(rows.values()), canMarkIds: seen.filter((u) => canMark(u)).map((u) => u.id) });
    } catch (e) { console.error('Attendance error:', e); res.status(500).json({ error: "Failed to load attendance" }); }
  });
  app.put("/api/attendance/mark", isAuthenticated, async (req: any, res) => {
    try {
      const { userId, date, mark } = req.body ?? {};
      if (typeof userId !== 'string' || !ymdOk(date) || !(mark === null || mark === 'absent' || mark === 'present')) return res.status(400).json({ error: "Choose a person, a day and Absent, Present or none." });
      if (date > istDate()) return res.status(400).json({ error: "A day in the future cannot be marked." });
      const { seen, canMark } = await attendancePeople(req.user);
      const target = seen.find((u) => u.id === userId);
      if (!target || !canMark(target)) return res.status(403).json({ error: "You can mark the people of your own team. Founders and the Chief of Staff can mark anyone." });
      await storage.setAttendanceMark(userId, date, mark, { id: req.user.id, name: fullNameOf(req.user) });
      await storage.createActivityLog({ entityType: 'user', entityId: userId, action: 'updated', userId: req.user.id, details: mark ? `Marked ${fullNameOf(target)} ${mark} for ${date}` : `Removed the present/absent mark of ${fullNameOf(target)} for ${date}` });
      res.json({ ok: true });
    } catch (e) { console.error('Attendance mark error:', e); res.status(500).json({ error: "Failed to save the mark" }); }
  });

  // Once after every start: fill the Agentix daily reports of past days from what the Sales people did in the Lead Desk.
  // Safe to repeat: reports typed by hand are never touched, and a day with no Desk work gets no report.
  setTimeout(async () => {
    try {
      const today = istDate(), from = addDays(today, -90);
      const acts = await storage.getDeskActivitiesBetween(istStart(from), istStart(addDays(today, 1)));
      const pairs = new Set<string>();
      for (const a of acts) if (a.userId) pairs.add(`${a.userId}|${istDate(new Date(a.at))}`);
      for (const p of Array.from(pairs)) { const [uid, d] = p.split('|'); await syncDeskReport(uid, d); }
      console.log(`Desk report backfill: checked ${pairs.size} person-day(s)`);
    } catch (e: any) { console.warn('Desk report backfill failed:', e?.message || e); }
  }, 20_000);

  return httpServer;
}
