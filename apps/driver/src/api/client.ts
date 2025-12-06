import axios from 'axios';
import * as SecureStore from 'expo-secure-store';
import Constants from 'expo-constants';

const API_URL = Constants.expoConfig?.extra?.apiUrl || 'http://localhost:3000/api';

export const api = axios.create({
  baseURL: API_URL,
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor
api.interceptors.request.use(
  async (config) => {
    try {
      const tokens = await SecureStore.getItemAsync('tokens');
      if (tokens) {
        const { accessToken } = JSON.parse(tokens);
        config.headers.Authorization = `Bearer ${accessToken}`;
      }
    } catch (error) {
      console.error('Error getting tokens:', error);
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response interceptor for token refresh
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    if (error.response?.status === 401 && !originalRequest._retry) {
      originalRequest._retry = true;

      try {
        const tokens = await SecureStore.getItemAsync('tokens');
        if (tokens) {
          const { refreshToken } = JSON.parse(tokens);
          const response = await axios.post(`${API_URL}/auth/refresh`, { refreshToken });

          const newTokens = response.data.data.tokens;
          await SecureStore.setItemAsync('tokens', JSON.stringify(newTokens));

          originalRequest.headers.Authorization = `Bearer ${newTokens.accessToken}`;
          return api(originalRequest);
        }
      } catch (refreshError) {
        await SecureStore.deleteItemAsync('tokens');
      }
    }

    return Promise.reject(error);
  }
);

// API methods
export const driverApi = {
  getProfile: () => api.get('/drivers/me'),

  updateStatus: (status: 'offline' | 'available' | 'busy') =>
    api.patch('/drivers/status', { status }),

  updateLocation: (data: { latitude: number; longitude: number; heading?: number; speed?: number }) =>
    api.post('/drivers/location', data),

  getAvailableJobs: () => api.get('/drivers/jobs/available'),

  getActiveJob: () => api.get('/drivers/jobs/active'),

  acceptJob: (serviceRequestId: string) =>
    api.post('/drivers/jobs/accept', { serviceRequestId }),

  updateJobStatus: (jobId: string, status: string) =>
    api.patch(`/drivers/jobs/${jobId}/status`, { status }),

  uploadPhoto: (jobId: string, photoType: 'before' | 'after', url: string) =>
    api.post(`/services/${jobId}/photos`, { photoType, url }),

  getJobHistory: (page = 1, limit = 20) =>
    api.get('/drivers/jobs/history', { params: { page, limit } }),

  getEarnings: () => api.get('/drivers/earnings'),

  // Stripe Connect
  getConnectAccountLink: () => api.post('/drivers/connect/link'),
};
