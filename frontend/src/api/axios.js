import axios from 'axios';
import { auth } from '../firebase';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api',
  headers: {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
  },
  withCredentials: false,
});

// ── Request interceptor: attach fresh Firebase Bearer token ───────────────────
api.interceptors.request.use(
  async (config) => {
    let token =
      localStorage.getItem('mechmate_token') ||
      localStorage.getItem('mechmate_admin_token');

    if (auth.currentUser) {
      try {
        token = await auth.currentUser.getIdToken();
        localStorage.setItem('mechmate_token', token);
      } catch {
        // Fall back to stored token if refresh fails
      }
    }

    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error),
);

// ── Response interceptor: handle 401 globally ────────────────────────────────
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      const path = window.location.pathname;
      const isAuthEndpoint = error.config?.url?.includes('/auth/');
      if (!isAuthEndpoint) {
        localStorage.removeItem('mechmate_token');
        localStorage.removeItem('mechmate_user');
        localStorage.removeItem('mechmate_admin_token');
        localStorage.removeItem('mechmate_admin');

        if (path.startsWith('/shop') || path.startsWith('/garage') || path.startsWith('/provider')) {
          window.location.href = '/provider/login';
        } else if (path.startsWith('/vehicle-owner')) {
          window.location.href = '/vehicle-owner/login';
        } else if (path.startsWith('/admin')) {
          window.location.href = '/admin/login';
        }
      }
    }
    return Promise.reject(error);
  },
);

export default api;
