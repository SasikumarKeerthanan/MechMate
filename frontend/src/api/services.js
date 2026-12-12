import api from './axios';

// ── Auth / Registration / Email Verification / Password Reset ─────────────────
export const authApi = {
  login: (payload) => api.post('/auth/login', payload),
  adminLogin: (credentials) => api.post('/auth/admin/login', credentials),
  registerVehicleOwner: (payload) => api.post('/auth/register/vehicle-owner', payload),
  registerProvider: (payload) => api.post('/auth/register/provider', payload),
  me: () => api.get('/auth/me'),
  emailStatus: () => api.get('/auth/email/status'),
  syncEmailVerification: (idToken) => api.post('/auth/email/sync-verification', { idToken }),
  forgotPassword: (emailOrData) => {
    const payload = typeof emailOrData === 'string' ? { email: emailOrData } : emailOrData;
    return api.post('/auth/forgot-password', payload);
  },
  verifyCode: (data) => api.post('/auth/verify-code', data),
  resetPassword: (data) => api.post('/auth/reset-password', data),
};

// ── Provider Onboarding & Document Verification ───────────────────────────────
export const providerOnboardingApi = {
  getStatus: () => api.get('/provider/onboarding'),
  uploadDocument: (formData) =>
    api.post('/provider/onboarding/documents', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }),
  downloadDocument: (docId) =>
    api.get(`/provider/onboarding/documents/${docId}`, { responseType: 'blob' }),
  resubmit: (data) => api.post('/provider/onboarding/resubmit', data),
};

// ── Dashboard ─────────────────────────────────────────────────────────────────
export const dashboardApi = {
  getStats: () => api.get('/admin/dashboard-stats'),
};

// ── Users ─────────────────────────────────────────────────────────────────────
export const usersApi = {
  getAll: (params) => api.get('/admin/users', { params }),
  getById: (id) => api.get(`/admin/users/${id}`),
  update: (id, data) => api.put(`/admin/users/${id}`, data),
  updateStatus: (id, status) => api.put(`/admin/users/${id}/status`, { status }),
  delete: (id) => api.delete(`/admin/users/${id}`),
  deactivate: (id) => api.patch(`/admin/users/${id}/deactivate`),
  activate: (id) => api.patch(`/admin/users/${id}/activate`),
};

// ── Providers ─────────────────────────────────────────────────────────────────
export const providersApi = {
  getAll: (params) => api.get('/admin/providers', { params }),
  getPending: () => api.get('/admin/providers/pending'),
  getById: (id) => api.get(`/admin/providers/${id}`),
  approve: (id) => api.post(`/admin/providers/${id}/approve`),
  reject: (id, reason) => api.post(`/admin/providers/${id}/reject`, { reason }),
  requestInfo: (id, feedback) => api.post(`/admin/providers/${id}/request-info`, { feedback }),
  downloadDocument: (id, docId) =>
    api.get(`/admin/providers/${id}/documents/${docId}`, { responseType: 'blob' }),
  updateStatus: (id, status) => api.put(`/admin/providers/${id}/status`, { status }),
  getEmailVerificationStatus: () => api.get('/admin/providers/email-verification-status'),
};

// ── Categories (Spare Parts & Services) ───────────────────────────────────────
export const categoriesApi = {
  getAll: () => api.get('/admin/categories'),
  create: (data) => api.post('/admin/categories', data),
  update: (id, data) => api.put(`/admin/categories/${id}`, data),
  delete: (id) => api.delete(`/admin/categories/${id}`),

  // Spare Parts Categories
  getParts: () => api.get('/admin/categories/parts'),
  createPart: (data) => api.post('/admin/categories/parts', data),
  updatePart: (id, data) => api.put(`/admin/categories/parts/${id}`, data),
  deletePart: (id) => api.delete(`/admin/categories/parts/${id}`),

  // Garage Service Categories
  getServices: () => api.get('/admin/categories/services'),
  createService: (data) => api.post('/admin/categories/services', data),
  updateService: (id, data) => api.put(`/admin/categories/services/${id}`, data),
  deleteService: (id) => api.delete(`/admin/categories/services/${id}`),
};

// ── Diagnosis Reference Data & Search History ────────────────────────────────
export const diagnosisApi = {
  getAll: (params) => api.get('/admin/diagnosis-data', { params }),
  create: (data) => api.post('/admin/diagnosis-data', data),
  update: (id, data) => api.put(`/admin/diagnosis-data/${id}`, data),
  delete: (id) => api.delete(`/admin/diagnosis-data/${id}`),
  getHistory: () => api.get('/admin/diagnosis-history'),
};

// ── Reports & System Analytics ────────────────────────────────────────────────
export const reportsApi = {
  getSummary: (params) => api.get('/admin/reports/summary', { params }),
  getExport: (format = 'csv') => api.get('/admin/reports/export', { params: { format } }),
};

// ── Ratings & Reviews Moderation ──────────────────────────────────────────────
export const reviewsApi = {
  getAll: (params) => api.get('/admin/reviews', { params }),
  getFlagged: () => api.get('/admin/reviews/flagged'),
  updateStatus: (id, status) => api.put(`/admin/reviews/${id}/status`, { status }),
  approve: (id) => api.patch(`/admin/reviews/${id}/approve`),
  remove: (id) => api.delete(`/admin/reviews/${id}`),
};

// ── API Usage & System Health Monitoring ──────────────────────────────────────
export const monitoringApi = {
  getLive: () => api.get('/admin/monitoring'),
  getApiLogs: (params) => api.get('/admin/monitoring/api-logs', { params }),
  getAlerts: () => api.get('/admin/monitoring/alerts'),
};

// ── Spare Part Shop Owner ─────────────────────────────────────────────────────
export const shopApi = {
  getProfile: (shopId) => api.get('/shop/profile', { params: shopId ? { shop_id: shopId } : {} }),
  updateProfile: (data, shopId) => api.put('/shop/profile', data, { params: shopId ? { shop_id: shopId } : {} }),
  getParts: (params) => api.get('/shop/parts', { params }),
  addPart: (data, shopId) => api.post('/shop/parts', data, { params: shopId ? { shop_id: shopId } : {} }),
  updatePart: (id, data) => api.put(`/shop/parts/${id}`, data),
  deletePart: (id) => api.delete(`/shop/parts/${id}`),
  getPartHistory: (id) => api.get(`/shop/parts/${id}/history`),
  getInquiries: (params) => api.get('/shop/inquiries', { params }),
  replyInquiry: (id, response) => api.post(`/shop/inquiries/${id}/reply`, { response }),
  getReviews: (params) => api.get('/shop/reviews', { params }),
  getAnalytics: (params) => api.get('/shop/analytics', { params }),
};

// ── Service Centre / Garage Owner ─────────────────────────────────────────────
export const garageApi = {
  getProfile: (garageId) => api.get('/garage/profile', { params: garageId ? { garage_id: garageId } : {} }),
  updateProfile: (data, garageId) => api.put('/garage/profile', data, { params: garageId ? { garage_id: garageId } : {} }),
  getVehicles: (garageId) => api.get('/garage/vehicles', { params: garageId ? { garage_id: garageId } : {} }),
  updateVehicles: (vehicles, garageId) => api.put('/garage/vehicles', { vehicles }, { params: garageId ? { garage_id: garageId } : {} }),
  getServices: (params) => api.get('/garage/services', { params }),
  addService: (data, garageId) => api.post('/garage/services', data, { params: garageId ? { garage_id: garageId } : {} }),
  updateService: (id, data) => api.put(`/garage/services/${id}`, data),
  deleteService: (id) => api.delete(`/garage/services/${id}`),
  getInquiries: (params) => api.get('/garage/inquiries', { params }),
  replyInquiry: (id, reply) => api.post(`/garage/inquiries/${id}/reply`, { reply }),
  getReviews: (params) => api.get('/garage/reviews', { params }),
  getAnalytics: (params) => api.get('/garage/analytics', { params }),
};

// ── Vehicle Owner (Phase 06.2: Profile, Avatar & Preferences) ─────────────────
export const vehicleOwnerApi = {
  getProfile: () => api.get('/vehicle-owner/profile'),
  updateProfile: (data) => api.patch('/vehicle-owner/profile', data),
  uploadAvatar: (formData) =>
    api.post('/vehicle-owner/profile/avatar', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }),
  getAvatar: () => api.get('/vehicle-owner/profile/avatar', { responseType: 'blob' }),
  removeAvatar: () => api.delete('/vehicle-owner/profile/avatar'),
  getPreferences: () => api.get('/vehicle-owner/preferences'),
  updatePreferences: (data) => api.patch('/vehicle-owner/preferences', data),
  getVehicleReferenceData: () => api.get('/vehicle-owner/vehicle-reference-data'),
  getVehicles: () => api.get('/vehicle-owner/vehicles'),
  getVehicle: (id) => api.get(`/vehicle-owner/vehicles/${encodeURIComponent(id)}`),
  createVehicle: (data) => api.post('/vehicle-owner/vehicles', data),
  updateVehicle: (id, data) => api.patch(`/vehicle-owner/vehicles/${encodeURIComponent(id)}`, data),
  removeVehicle: (id) => api.delete(`/vehicle-owner/vehicles/${encodeURIComponent(id)}`),
  setDefaultVehicle: (id) => api.patch(`/vehicle-owner/vehicles/${encodeURIComponent(id)}/default`),
  uploadVehicleImage: (id, formData) =>
    api.post(`/vehicle-owner/vehicles/${encodeURIComponent(id)}/image`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }),
  getVehicleImage: (id) =>
    api.get(`/vehicle-owner/vehicles/${encodeURIComponent(id)}/image`, { responseType: 'blob' }),
  removeVehicleImage: (id) => api.delete(`/vehicle-owner/vehicles/${encodeURIComponent(id)}/image`),
  getSpareParts: (params, signal) => api.get('/vehicle-owner/spare-parts', { params, signal }),
  getSparePart: (id, params) => api.get(`/vehicle-owner/spare-parts/${encodeURIComponent(id)}`, { params }),
  getPartCategories: () => api.get('/vehicle-owner/part-categories'),
  getSparePartFilters: () => api.get('/vehicle-owner/spare-parts/filters'),
  compareSpareParts: (payload) => api.post('/vehicle-owner/spare-parts/compare', payload),
  getSparePartShop: (id) => api.get(`/vehicle-owner/spare-part-shops/${encodeURIComponent(id)}`),
  getServiceCategories: () => api.get('/vehicle-owner/service-categories'),
  getProviderFilterOptions: () => api.get('/vehicle-owner/providers/filters'),
  getProviders: (params = {}, config = {}) => api.get('/vehicle-owner/providers', { params, ...config }),
  getProvider: (id, params = {}, config = {}) => api.get(`/vehicle-owner/providers/${encodeURIComponent(id)}`, { params, ...config }),
  getProviderServices: (id, config = {}) => api.get(`/vehicle-owner/providers/${encodeURIComponent(id)}/services`, config),
  getProviderSupportedVehicles: (id, config = {}) => api.get(`/vehicle-owner/providers/${encodeURIComponent(id)}/supported-vehicles`, config),
  getProviderReviews: (id, config = {}) => api.get(`/vehicle-owner/providers/${encodeURIComponent(id)}/reviews`, config),
  getDiagnoses: (params = {}, config = {}) => api.get('/vehicle-owner/diagnoses', { params, ...config }),
  getDiagnosis: (id, config = {}) => api.get(`/vehicle-owner/diagnoses/${encodeURIComponent(id)}`, config),
  getServiceBookings: (params = {}, config = {}) => api.get('/vehicle-owner/service-bookings', { params, ...config }),
  getServiceBooking: (id, config = {}) => api.get(`/vehicle-owner/service-bookings/${encodeURIComponent(id)}`, config),
  getMechanicRequests: (params = {}, config = {}) => api.get('/vehicle-owner/mechanic-requests', { params, ...config }),
  getMechanicRequest: (id, config = {}) => api.get(`/vehicle-owner/mechanic-requests/${encodeURIComponent(id)}`, config),
  getReviews: (params = {}, config = {}) => api.get('/vehicle-owner/reviews', { params, ...config }),
  getReview: (id, config = {}) => api.get(`/vehicle-owner/reviews/${encodeURIComponent(id)}`, config),
  createReview: (payload) => api.post('/vehicle-owner/reviews', payload),
  updateReview: (id, payload) => api.patch(`/vehicle-owner/reviews/${encodeURIComponent(id)}`, payload),
  removeReview: (id) => api.delete(`/vehicle-owner/reviews/${encodeURIComponent(id)}`),
  getInquiries: (params = {}, config = {}) => api.get('/vehicle-owner/inquiries', { params, ...config }),
  getInquiry: (id, config = {}) => api.get(`/vehicle-owner/inquiries/${encodeURIComponent(id)}`, config),
  createInquiry: (payload) => api.post('/vehicle-owner/inquiries', payload),
  replyToInquiry: (id, payload) => api.post(`/vehicle-owner/inquiries/${encodeURIComponent(id)}/replies`, payload),
  closeInquiry: (id) => api.patch(`/vehicle-owner/inquiries/${encodeURIComponent(id)}/close`),
  getSupportTickets: (params = {}, config = {}) => api.get('/vehicle-owner/support-tickets', { params, ...config }),
  getSupportTicket: (id, config = {}) => api.get(`/vehicle-owner/support-tickets/${encodeURIComponent(id)}`, config),
  createSupportTicket: (payload) => api.post('/vehicle-owner/support-tickets', payload),
  replyToSupportTicket: (id, payload) => api.post(`/vehicle-owner/support-tickets/${encodeURIComponent(id)}/replies`, payload),
  closeSupportTicket: (id) => api.patch(`/vehicle-owner/support-tickets/${encodeURIComponent(id)}/close`),
  getDashboard: (config = {}) => api.get('/vehicle-owner/dashboard', config),
  getDashboardRecentActivities: (params = {}, config = {}) => api.get('/vehicle-owner/dashboard/recent-activities', { params, ...config }),
};

// ── Mechanic (Phase 08.2: Profile, Professional Details & Avatar) ────────────
export const mechanicApi = {
  getProfile: (config = {}) => api.get('/mechanic/profile', config),
  updateProfile: (data, config = {}) => api.patch('/mechanic/profile', data, config),
  getProfessionalDetails: (config = {}) => api.get('/mechanic/profile/professional', config),
  updateProfessionalDetails: (data, config = {}) => api.patch('/mechanic/profile/professional', data, config),
  uploadAvatar: (formData, config = {}) =>
    api.post('/mechanic/profile/avatar', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      ...config,
    }),
  getAvatar: (config = {}) => api.get('/mechanic/profile/avatar', { responseType: 'blob', ...config }),
  deleteAvatar: (config = {}) => api.delete('/mechanic/profile/avatar', config),
  getPreferences: (config = {}) => api.get('/mechanic/preferences', config),
  updatePreferences: (data, config = {}) => api.patch('/mechanic/preferences', data, config),
  getWorkingHours: (config = {}) => api.get('/mechanic/working-hours', config),
  updateWorkingHours: (data, config = {}) => api.patch('/mechanic/working-hours', data, config),
  getServiceAreas: (config = {}) => api.get('/mechanic/service-areas', config),
  updateServiceAreas: (data, config = {}) => api.patch('/mechanic/service-areas', data, config),
  getAvailability: (config = {}) => api.get('/mechanic/availability', config),
  updateAvailability: (data, config = {}) => api.patch('/mechanic/availability', data, config),
  getAssistanceRequests: (params = {}, config = {}) => api.get('/mechanic/assistance-requests', { params, ...config }),
  getAssistanceRequest: (id, config = {}) => api.get(`/mechanic/assistance-requests/${encodeURIComponent(id)}`, config),
  getActiveJobs: (params = {}, config = {}) => api.get('/mechanic/active-jobs', { params, ...config }),
  getActiveJob: (id, config = {}) => api.get(`/mechanic/active-jobs/${encodeURIComponent(id)}`, config),
  getJobHistory: (params = {}, config = {}) => api.get('/mechanic/job-history', { params, ...config }),
  getJobHistoryDetails: (id, config = {}) => api.get(`/mechanic/job-history/${encodeURIComponent(id)}`, config),
  getReviews: (params = {}, config = {}) => api.get('/mechanic/reviews', { params, ...config }),
  getReviewSummary: (config = {}) => api.get('/mechanic/reviews/summary', config),
  getReview: (id, config = {}) => api.get(`/mechanic/reviews/${encodeURIComponent(id)}`, config),
  submitReviewReply: (id, payload, config = {}) => api.post(`/mechanic/reviews/${encodeURIComponent(id)}/reply`, payload, config),
  getSupportTickets: (params = {}, config = {}) => api.get('/mechanic/support-tickets', { params, ...config }),
  getSupportTicketSummary: (config = {}) => api.get('/mechanic/support-tickets/summary', config),
  getSupportTicket: (id, params = {}, config = {}) => api.get(`/mechanic/support-tickets/${encodeURIComponent(id)}`, { params, ...config }),
  createSupportTicket: (payload, config = {}) => api.post('/mechanic/support-tickets', payload, config),
  replyToSupportTicket: (id, payload, config = {}) => api.post(`/mechanic/support-tickets/${encodeURIComponent(id)}/reply`, payload, config),
  closeSupportTicket: (id, config = {}) => api.patch(`/mechanic/support-tickets/${encodeURIComponent(id)}/close`, {}, config),
  getDashboard: (config = {}) => api.get('/mechanic/dashboard', config),
  getDashboardRecentActivities: (params = {}, config = {}) => api.get('/mechanic/dashboard/recent-activities', { params, ...config }),
};


