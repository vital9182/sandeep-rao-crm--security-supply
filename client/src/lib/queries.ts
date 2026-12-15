import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { clientsAPI, storiesAPI, commentsAPI, activityAPI, invoicesAPI, usersAPI, founderInvestmentsAPI, sentEmailsAPI, internalDocumentsAPI, leadsAPI, revenueTargetsAPI, communicationsAPI, announcementsAPI, salaryAPI, incentivesAPI, leadCommentsAPI, analyticsAPI } from "./api";
import { useToast } from "@/hooks/use-toast";

// Clients queries
export function useClients() {
  return useQuery({
    queryKey: ['clients'],
    queryFn: clientsAPI.getAll,
  });
}

export function useClient(id: string) {
  return useQuery({
    queryKey: ['clients', id],
    queryFn: () => clientsAPI.getOne(id),
    enabled: !!id,
  });
}

export function useClientTimeline(id: string) {
  return useQuery({
    queryKey: ['clients', id, 'timeline'],
    queryFn: async () => {
      const res = await fetch(`/api/clients/${id}/timeline`);
      if (!res.ok) throw new Error('Failed to fetch timeline');
      return res.json();
    },
    enabled: !!id,
  });
}

export function useCreateClient() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: clientsAPI.create,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      toast({ title: "Client created successfully" });
    },
    onError: (error: Error) => {
      toast({ title: "Failed to create client", description: error.message, variant: "destructive" });
    },
  });
}

export function useUpdateClient() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: any }) => clientsAPI.update(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      toast({ title: "Client updated successfully" });
    },
    onError: (error: Error) => {
      toast({ title: "Failed to update client", description: error.message, variant: "destructive" });
    },
  });
}

export function useDeleteClient() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: (id: string) => clientsAPI.delete(id),
    onSuccess: (_data, id) => {
      queryClient.removeQueries({ queryKey: ['clients', id] });
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      queryClient.invalidateQueries({ predicate: (query) => query.queryKey[0] === 'stories' });
      queryClient.invalidateQueries({ predicate: (query) => query.queryKey[0] === 'comments' });
      queryClient.invalidateQueries({ queryKey: ['activity'] });
      toast({ title: "Client deleted successfully" });
    },
    onError: (error: Error) => {
      toast({ title: "Failed to delete client", description: error.message, variant: "destructive" });
    },
  });
}

export function useConvertToLead() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: (id: string) => clientsAPI.convertToLead(id),
    onSuccess: (_data, id) => {
      queryClient.removeQueries({ queryKey: ['clients', id] });
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      queryClient.invalidateQueries({ queryKey: ['stories'] });
      queryClient.invalidateQueries({ queryKey: ['recurring-tasks'] });
      queryClient.invalidateQueries({ queryKey: ['activity'] });
      toast({ title: "Client converted back to Lead successfully" });
    },
    onError: (error: Error) => {
      toast({ title: "Failed to convert client to lead", description: error.message, variant: "destructive" });
    },
  });
}

// Stories queries
export function useStories(clientId?: string) {
  return useQuery({
    queryKey: clientId ? ['stories', 'client', clientId] : ['stories'],
    queryFn: () => storiesAPI.getAll(clientId),
  });
}

export function useStory(id: string) {
  return useQuery({
    queryKey: ['stories', id],
    queryFn: () => storiesAPI.getOne(id),
    enabled: !!id,
  });
}

export function useCreateStory() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: storiesAPI.create,
    onSuccess: () => {
      // Invalidate ALL story-related queries to ensure sync across all views
      queryClient.invalidateQueries({ predicate: (query) => query.queryKey[0] === 'stories' });
      // Also invalidate clients (for average progress) and activity log (for Dashboard)
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      queryClient.invalidateQueries({ queryKey: ['activity'] });
      toast({ title: "Story created successfully" });
    },
    onError: (error: Error) => {
      toast({ title: "Failed to create story", description: error.message, variant: "destructive" });
    },
  });
}

export function useUpdateStory() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: any }) => storiesAPI.update(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['stories'] });
      queryClient.invalidateQueries({ queryKey: ['activity'] });
    },
  });
}

/** "Assigned to me": take on a story somebody gave you. */
export function useAcceptStory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, dueDate }: { id: string; dueDate?: string }) => storiesAPI.accept(id, dueDate),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['stories'] });
      queryClient.invalidateQueries({ queryKey: ['activity'] });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });
}

/** "Assigned to me": decline with a reason (the story goes back to whoever assigned it). */
export function useDeclineStory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => storiesAPI.decline(id, reason),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['stories'] });
      queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] === 'comments' });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });
}

/** "Assigned to me": a note back to whoever assigned the story (saved as a comment). */
export function useStoryFeedback() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, message }: { id: string; message: string }) => storiesAPI.feedback(id, message),
    onSuccess: (_d, v) => {
      queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] === 'comments' });
      queryClient.invalidateQueries({ queryKey: ['stories', v.id] });
    },
  });
}

export function useDeleteStory() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: (id: string) => storiesAPI.delete(id),
    onSuccess: (_data, id) => {
      queryClient.removeQueries({ queryKey: ['stories', id] });
      queryClient.invalidateQueries({ predicate: (query) => query.queryKey[0] === 'stories' });
      queryClient.invalidateQueries({ predicate: (query) => query.queryKey[0] === 'comments' });
      queryClient.invalidateQueries({ queryKey: ['activity'] });
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      toast({ title: "Story deleted successfully" });
    },
    onError: (error: Error) => {
      toast({ title: "Failed to delete story", description: error.message, variant: "destructive" });
    },
  });
}

// Comments queries
export function useComments(storyId: string) {
  return useQuery({
    queryKey: ['comments', storyId],
    queryFn: () => commentsAPI.getByStory(storyId),
    enabled: !!storyId,
  });
}

export function useCreateComment() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: ({ storyId, data }: { storyId: string; data: any }) =>
      commentsAPI.create(storyId, data),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['comments', variables.storyId] });
      toast({ title: "Comment added" });
    },
    onError: (error: Error) => {
      toast({ title: "Failed to add comment", description: error.message, variant: "destructive" });
    },
  });
}

export function useEditComment(storyId: string) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: string }) => commentsAPI.edit(id, body),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['comments', storyId] }); toast({ title: "Comment updated" }); },
    onError: (error: Error) => toast({ title: "Could not edit the comment", description: error.message, variant: "destructive" }),
  });
}

export function useDeleteComment(storyId: string) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: (id: string) => commentsAPI.remove(id),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['comments', storyId] }); toast({ title: "Comment deleted" }); },
    onError: (error: Error) => toast({ title: "Could not delete the comment", description: error.message, variant: "destructive" }),
  });
}

// Activity log queries
export function useActivityLog(limit = 10) {
  return useQuery({
    queryKey: ['activity', limit],
    queryFn: () => activityAPI.getAll(limit),
  });
}

// Invoice queries
/** Invoices are for founders and the accountant; others skip the request (it would only be refused, 4 times). */
export function useInvoices(clientId: string, allowed = true) {
  return useQuery({
    queryKey: ['invoices', clientId],
    queryFn: () => invoicesAPI.getByClient(clientId),
    enabled: !!clientId && allowed,
  });
}

export function useCreateInvoice() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: ({ clientId, data }: { clientId: string; data: any }) =>
      invoicesAPI.create(clientId, data),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['invoices', variables.clientId] });
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      queryClient.invalidateQueries({ queryKey: ['activity'] });
      toast({ title: "Invoice added successfully" });
    },
    onError: (error: Error) => {
      toast({ title: "Failed to add invoice", description: error.message, variant: "destructive" });
    },
  });
}

export function useUpdateInvoice() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: any }) => invoicesAPI.update(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ predicate: (query) => query.queryKey[0] === 'invoices' });
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      queryClient.invalidateQueries({ queryKey: ['activity'] });
      toast({ title: "Invoice updated successfully" });
    },
    onError: (error: Error) => {
      toast({ title: "Failed to update invoice", description: error.message, variant: "destructive" });
    },
  });
}

export function useDeleteInvoice() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: (id: string) => invoicesAPI.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ predicate: (query) => query.queryKey[0] === 'invoices' });
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      queryClient.invalidateQueries({ queryKey: ['activity'] });
      toast({ title: "Invoice deleted successfully" });
    },
    onError: (error: Error) => {
      toast({ title: "Failed to delete invoice", description: error.message, variant: "destructive" });
    },
  });
}

// Users queries (for internal dashboard)
export function useUsers() {
  return useQuery({
    queryKey: ['users'],
    queryFn: usersAPI.getAll,
  });
}

export function useCreateUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: any) => usersAPI.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
    },
  });
}

export function useUpdateUser() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: any }) => usersAPI.update(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      toast({ title: "User updated successfully" });
    },
    onError: (error: Error) => {
      toast({ title: "Failed to update user", description: error.message, variant: "destructive" });
    },
  });
}

export function useDeleteUser() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: (id: string) => usersAPI.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      toast({ title: "User deleted" });
    },
    onError: (e: Error) => toast({ title: "Deletion failed", description: e.message, variant: "destructive" }),
  });
}

// Founder Investment queries
export function useFounderInvestments() {
  return useQuery({
    queryKey: ['founder-investments'],
    queryFn: founderInvestmentsAPI.getAll,
  });
}

export function useCreateFounderInvestment() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: founderInvestmentsAPI.create,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['founder-investments'] });
      toast({ title: "Investment added successfully" });
    },
    onError: (error: Error) => {
      toast({ title: "Failed to add investment", description: error.message, variant: "destructive" });
    },
  });
}

export function useUpdateFounderInvestment() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: any }) => founderInvestmentsAPI.update(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['founder-investments'] });
      toast({ title: "Investment updated successfully" });
    },
    onError: (error: Error) => {
      toast({ title: "Failed to update investment", description: error.message, variant: "destructive" });
    },
  });
}

export function useDeleteFounderInvestment() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: (id: string) => founderInvestmentsAPI.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['founder-investments'] });
      toast({ title: "Investment deleted successfully" });
    },
    onError: (error: Error) => {
      toast({ title: "Failed to delete investment", description: error.message, variant: "destructive" });
    },
  });
}

// Sent Emails queries
export function useSentEmails(storyId: string) {
  return useQuery({
    queryKey: ['sent-emails', storyId],
    queryFn: () => sentEmailsAPI.getByStory(storyId),
    enabled: !!storyId,
  });
}

export function useCreateSentEmail() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ storyId, data }: { storyId: string; data: any }) =>
      sentEmailsAPI.create(storyId, data),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['sent-emails', variables.storyId] });
    },
  });
}

// Internal Documents queries
export function useInternalDocuments() {
  return useQuery({
    queryKey: ['internal-documents'],
    queryFn: internalDocumentsAPI.getAll,
  });
}

export function useCreateInternalDocument() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: internalDocumentsAPI.create,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['internal-documents'] });
      toast({ title: "Document added successfully" });
    },
    onError: (error: Error) => {
      toast({ title: "Failed to add document", description: error.message, variant: "destructive" });
    },
  });
}

export function useUpdateInternalDocument() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: any }) => internalDocumentsAPI.update(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['internal-documents'] });
      toast({ title: "Document updated successfully" });
    },
    onError: (error: Error) => {
      toast({ title: "Failed to update document", description: error.message, variant: "destructive" });
    },
  });
}

// Leads queries
export function useLeads() {
  return useQuery({ queryKey: ['leads'], queryFn: leadsAPI.getAll });
}
export function useCreateLead() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: leadsAPI.create,
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['leads'] }); toast({ title: "Lead created" }); },
    onError: (e: Error) => toast({ title: "Failed to create lead", description: e.message, variant: "destructive" }),
  });
}
export function useUpdateLead() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: any }) => leadsAPI.update(id, data),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['leads'] }); toast({ title: "Lead updated" }); },
    onError: (e: Error) => toast({ title: "Failed to update lead", description: e.message, variant: "destructive" }),
  });
}
export function useDeleteLead() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: leadsAPI.delete,
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['leads'] }); queryClient.invalidateQueries({ queryKey: ['stories'] }); toast({ title: "Lead deleted" }); },
    onError: (e: Error) => toast({ title: "Failed to delete lead", description: e.message, variant: "destructive" }),
  });
}

export function useConvertLeadToClient() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: ({ leadId, data }: { leadId: string; data: any }) => leadsAPI.convertToClient(leadId, data),
    // Everything that showed the lead now shows the client
    onSuccess: () => queryClient.invalidateQueries(),
    onError: (e: Error) => toast({ title: "Failed to convert the lead", description: e.message, variant: "destructive" }),
  });
}

export function useLeadComments(leadId: string) {
  return useQuery({
    queryKey: ['lead-comments', leadId],
    queryFn: () => leadCommentsAPI.getByLead(leadId),
    enabled: !!leadId,
  });
}

export function useCreateLeadComment() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: ({ leadId, body }: { leadId: string, body: string }) => leadCommentsAPI.create(leadId, { body }),
    onSuccess: (_, { leadId }) => {
      queryClient.invalidateQueries({ queryKey: ['lead-comments', leadId] });
      queryClient.invalidateQueries({ queryKey: ['leads'] }); // for updatedAt badge
      toast({ title: "Note added" });
    },
    onError: (e: Error) => toast({ title: "Failed to add note", description: e.message, variant: "destructive" }),
  });
}

// Revenue Targets queries
export function useRevenueTargets(options?: { enabled?: boolean }) {
  return useQuery({ queryKey: ['revenue-targets'], queryFn: revenueTargetsAPI.getAll, enabled: options?.enabled ?? true });
}
export function useUpsertRevenueTarget() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: revenueTargetsAPI.upsert,
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['revenue-targets'] }); toast({ title: "Target saved" }); },
    onError: (e: Error) => toast({ title: "Failed to save target", description: e.message, variant: "destructive" }),
  });
}

// Client Communications queries
export function useCommunications(clientId: string) {
  return useQuery({ queryKey: ['communications', clientId], queryFn: () => communicationsAPI.getByClient(clientId), enabled: !!clientId });
}
export function useCreateCommunication() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: ({ clientId, data }: { clientId: string; data: any }) => communicationsAPI.create(clientId, data),
    onSuccess: (_, v) => { queryClient.invalidateQueries({ queryKey: ['communications', v.clientId] }); toast({ title: "Log added" }); },
    onError: (e: Error) => toast({ title: "Failed to add log", description: e.message, variant: "destructive" }),
  });
}
export function useDeleteCommunication() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: communicationsAPI.delete,
    onSuccess: () => { queryClient.invalidateQueries({ predicate: q => q.queryKey[0] === 'communications' }); toast({ title: "Log deleted" }); },
    onError: (e: Error) => toast({ title: "Failed to delete log", description: e.message, variant: "destructive" }),
  });
}

// Announcements queries
export function useAnnouncements() {
  return useQuery({ queryKey: ['announcements'], queryFn: announcementsAPI.getAll });
}
export function useCreateAnnouncement() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: announcementsAPI.create,
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['announcements'] }); toast({ title: "Announcement posted" }); },
    onError: (e: Error) => toast({ title: "Failed to post", description: e.message, variant: "destructive" }),
  });
}
export function useUpdateAnnouncement() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: any }) => announcementsAPI.update(id, data),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['announcements'] }); toast({ title: "Announcement updated" }); },
    onError: (e: Error) => toast({ title: "Failed to update", description: e.message, variant: "destructive" }),
  });
}
export function useDeleteAnnouncement() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: announcementsAPI.delete,
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['announcements'] }); toast({ title: "Announcement deleted" }); },
    onError: (e: Error) => toast({ title: "Failed to delete", description: e.message, variant: "destructive" }),
  });
}

export function useDeleteInternalDocument() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: (id: string) => internalDocumentsAPI.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['internal-documents'] });
      toast({ title: "Document deleted successfully" });
    },
    onError: (error: Error) => {
      toast({ title: "Failed to delete document", description: error.message, variant: "destructive" });
    },
  });
}

// ─── Salary Records ──────────────────────────────────────────────────────────
export function useSalaryRecords(employeeId?: string, options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: ['salary-records', employeeId],
    queryFn: () => salaryAPI.getAll(employeeId),
    enabled: options?.enabled ?? true,
  });
}

export function useCreateSalaryRecord() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: salaryAPI.create,
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['salary-records'] }); toast({ title: "Salary record saved" }); },
    onError: (e: Error) => toast({ title: "Failed to save salary record", description: e.message, variant: "destructive" }),
  });
}

export function useUpdateSalaryRecord() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: any }) => salaryAPI.update(id, data),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['salary-records'] }); toast({ title: "Salary record updated" }); },
    onError: (e: Error) => toast({ title: "Failed to update", description: e.message, variant: "destructive" }),
  });
}

export function useDeleteSalaryRecord() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: (id: string) => salaryAPI.delete(id),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['salary-records'] }); toast({ title: "Salary record deleted" }); },
    onError: (e: Error) => toast({ title: "Failed to delete", description: e.message, variant: "destructive" }),
  });
}

// ─── Incentives ──────────────────────────────────────────────────────────────
export function useIncentives(employeeId?: string, options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: ['incentives', employeeId],
    queryFn: () => incentivesAPI.getAll(employeeId),
    enabled: options?.enabled ?? true,
  });
}

export function useCreateIncentive() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: incentivesAPI.create,
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['incentives'] }); toast({ title: "Incentive added" }); },
    onError: (e: Error) => toast({ title: "Failed to add incentive", description: e.message, variant: "destructive" }),
  });
}

export function useUpdateIncentive() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: any }) => incentivesAPI.update(id, data),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['incentives'] }); toast({ title: "Incentive updated" }); },
    onError: (e: Error) => toast({ title: "Failed to update", description: e.message, variant: "destructive" }),
  });
}

export function useDeleteIncentive() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: (id: string) => incentivesAPI.delete(id),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['incentives'] }); toast({ title: "Incentive deleted" }); },
    onError: (e: Error) => toast({ title: "Failed to delete", description: e.message, variant: "destructive" }),
  });
}

// ─── Analytics ───────────────────────────────────────────────────────────────
export function useTeamAnalytics() {
  return useQuery({
    queryKey: ['team-analytics'],
    queryFn: analyticsAPI.getTeamStats,
  });
}

export function useCreateEmployee() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: async (data: any) => usersAPI.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      toast({ title: "Employee added successfully" });
    },
    onError: (error: Error) => {
      toast({ title: "Failed to add employee", description: error.message, variant: "destructive" });
    },
  });
}
