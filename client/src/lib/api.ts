// API client utilities
const API_BASE = '/api';

async function fetchAPI(endpoint: string, options: RequestInit = {}) {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> || {}),
  };

  const response = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers,
    credentials: 'include', // Important: include cookies for session auth
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({ error: 'Request failed' }));
    throw new Error(error.error || 'Request failed');
  }

  if (response.status === 204) {
    return null;
  }

  return response.json();
}

// Auth API
export const authAPI = {
  login: async (email: string) => {
    return fetchAPI('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },
};

// Clients API
export const clientsAPI = {
  getAll: () => fetchAPI('/clients'),
  getOne: (id: string) => fetchAPI(`/clients/${id}`),
  create: (data: any) => fetchAPI('/clients', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  update: (id: string, data: any) => fetchAPI(`/clients/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  }),
  delete: (id: string) => fetchAPI(`/clients/${id}`, {
    method: 'DELETE',
  }),
  convertToLead: (id: string) => fetchAPI(`/clients/${id}/convert-to-lead`, {
    method: 'POST',
  }),
};

// Stories API
export const storiesAPI = {
  getAll: (clientId?: string) => {
    const query = clientId ? `?clientId=${clientId}` : '';
    return fetchAPI(`/stories${query}`);
  },
  getOne: (id: string) => fetchAPI(`/stories/${id}`),
  create: (data: any) => fetchAPI('/stories', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  update: (id: string, data: any) => fetchAPI(`/stories/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  }),
  delete: (id: string) => fetchAPI(`/stories/${id}`, {
    method: 'DELETE',
  }),
  accept: (id: string, dueDate?: string) => fetchAPI(`/stories/${id}/accept`, { method: 'POST', body: JSON.stringify(dueDate ? { dueDate } : {}) }),
  decline: (id: string, reason: string) => fetchAPI(`/stories/${id}/decline`, { method: 'POST', body: JSON.stringify({ reason }) }),
  feedback: (id: string, message: string) => fetchAPI(`/stories/${id}/feedback`, {
    method: 'POST',
    body: JSON.stringify({ message }),
  }),
};

// Comments API
export const commentsAPI = {
  getByStory: (storyId: string) => fetchAPI(`/stories/${storyId}/comments`),
  create: (storyId: string, data: any) => fetchAPI(`/stories/${storyId}/comments`, {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  edit: (id: string, body: string) => fetchAPI(`/comments/${id}`, { method: 'PATCH', body: JSON.stringify({ body }) }),
  remove: (id: string) => fetchAPI(`/comments/${id}`, { method: 'DELETE' }),
};

// Activity Log API
export const activityAPI = {
  getAll: (limit = 10) => fetchAPI(`/activity?limit=${limit}`),
};

// AI Proposal Analysis API
export const aiAPI = {
  analyzeProposal: (proposalText: string, clientName: string) => 
    fetchAPI('/analyze-proposal', {
      method: 'POST',
      body: JSON.stringify({ proposalText, clientName }),
    }),
  createTasksFromProposal: (clientId: string, tasks: any[]) =>
    fetchAPI(`/clients/${clientId}/create-tasks-from-proposal`, {
      method: 'POST',
      body: JSON.stringify({ tasks }),
    }),
};

// Invoices API
export const invoicesAPI = {
  getByClient: (clientId: string) => fetchAPI(`/clients/${clientId}/invoices`),
  create: (clientId: string, data: any) => fetchAPI(`/clients/${clientId}/invoices`, {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  update: (id: string, data: any) => fetchAPI(`/invoices/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  }),
  delete: (id: string) => fetchAPI(`/invoices/${id}`, {
    method: 'DELETE',
  }),
};

// Users API
export const usersAPI = {
  getAll: () => fetchAPI('/users'),
  create: (data: any) => fetchAPI('/users', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: any) => fetchAPI(`/users/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  }),
  delete: (id: string) => fetchAPI(`/users/${id}`, { method: 'DELETE' }),
};

// Founder Investments API
export const founderInvestmentsAPI = {
  getAll: () => fetchAPI('/founder-investments'),
  create: (data: any) => fetchAPI('/founder-investments', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  update: (id: string, data: any) => fetchAPI(`/founder-investments/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  }),
  delete: (id: string) => fetchAPI(`/founder-investments/${id}`, {
    method: 'DELETE',
  }),
};

// Sent Emails API
export const sentEmailsAPI = {
  getByStory: (storyId: string) => fetchAPI(`/stories/${storyId}/emails`),
  create: (storyId: string, data: any) => fetchAPI(`/stories/${storyId}/emails`, {
    method: 'POST',
    body: JSON.stringify(data),
  }),
};

// Internal Documents API
export const internalDocumentsAPI = {
  getAll: () => fetchAPI('/internal-documents'),
  create: (data: any) => fetchAPI('/internal-documents', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  update: (id: string, data: any) => fetchAPI(`/internal-documents/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  }),
  delete: (id: string) => fetchAPI(`/internal-documents/${id}`, {
    method: 'DELETE',
  }),
};

// Leads API
export const leadsAPI = {
  getAll: () => fetchAPI('/leads'),
  getOne: (id: string) => fetchAPI(`/leads/${id}`),
  create: (data: any) => fetchAPI('/leads', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: any) => fetchAPI(`/leads/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  delete: (id: string) => fetchAPI(`/leads/${id}`, { method: 'DELETE' }),
  convertToClient: (id: string, data: any) => fetchAPI(`/leads/${id}/convert-to-client`, { method: 'POST', body: JSON.stringify(data) }),
};

// Lead Comments API
export const leadCommentsAPI = {
  getByLead: (leadId: string) => fetchAPI(`/leads/${leadId}/comments`),
  create: (leadId: string, data: any) => fetchAPI(`/leads/${leadId}/comments`, { method: 'POST', body: JSON.stringify(data) }),
};

// Revenue Targets API
export const revenueTargetsAPI = {
  getAll: () => fetchAPI('/revenue-targets'),
  upsert: (data: any) => fetchAPI('/revenue-targets', { method: 'POST', body: JSON.stringify(data) }),
};

// Client Communications API
export const communicationsAPI = {
  getByClient: (clientId: string) => fetchAPI(`/clients/${clientId}/communications`),
  create: (clientId: string, data: any) => fetchAPI(`/clients/${clientId}/communications`, { method: 'POST', body: JSON.stringify(data) }),
  delete: (id: string) => fetchAPI(`/communications/${id}`, { method: 'DELETE' }),
};

// Announcements API
export const announcementsAPI = {
  getAll: () => fetchAPI('/announcements'),
  create: (data: any) => fetchAPI('/announcements', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: any) => fetchAPI(`/announcements/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  delete: (id: string) => fetchAPI(`/announcements/${id}`, { method: 'DELETE' }),
};

// Salary Records API (Owner + HR only)
export const salaryAPI = {
  getAll: (employeeId?: string) => fetchAPI(`/salary-records${employeeId ? `?employeeId=${employeeId}` : ''}`),
  create: (data: any) => fetchAPI('/salary-records', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: any) => fetchAPI(`/salary-records/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  delete: (id: string) => fetchAPI(`/salary-records/${id}`, { method: 'DELETE' }),
};

// Incentives API (Owner + HR only)
export const incentivesAPI = {
  getAll: (employeeId?: string) => fetchAPI(`/incentives${employeeId ? `?employeeId=${employeeId}` : ''}`),
  create: (data: any) => fetchAPI('/incentives', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: any) => fetchAPI(`/incentives/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  delete: (id: string) => fetchAPI(`/incentives/${id}`, { method: 'DELETE' }),
};

// Analytics API
export const analyticsAPI = {
  getTeamStats: () => fetchAPI('/analytics/team'),
};
