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
        // Refresh failed, logout user
        await SecureStore.deleteItemAsync('tokens');
        // Navigate to login - handled by auth state
      }
    }

    return Promise.reject(error);
  }
);

// API methods
export const authApi = {
  login: (data: { email?: string; phone?: string; password: string }) =>
    api.post('/auth/login', data),

  register: (data: { email?: string; phone?: string; password: string; firstName: string; lastName: string }) =>
    api.post('/auth/register', data),

  socialLogin: (data: { provider: string; token: string; email?: string; firstName?: string; lastName?: string }) =>
    api.post('/auth/social', data),

  refresh: (refreshToken: string) =>
    api.post('/auth/refresh', { refreshToken }),

  forgotPassword: (email: string) =>
    api.post('/auth/forgot-password', { email }),
};

export const userApi = {
  getProfile: () => api.get('/users/me'),
  updateProfile: (data: Partial<{ firstName: string; lastName: string; email: string; phone: string; avatarUrl: string }>) =>
    api.patch('/users/me', data),
  updatePushToken: (pushToken: string) =>
    api.post('/users/me/push-token', { pushToken }),
  getServiceHistory: (page = 1, limit = 20) =>
    api.get('/users/me/services', { params: { page, limit } }),
  getPaymentHistory: (page = 1, limit = 20) =>
    api.get('/users/me/payments', { params: { page, limit } }),
};

export const serviceApi = {
  getEstimate: (data: { addressId: string; snowfallAmount?: number; includeSalting?: boolean; includePathClearing?: boolean; isRush?: boolean }) =>
    api.post('/services/estimate', data),

  createService: (data: {
    addressId: string;
    serviceType: 'subscription' | 'on_demand';
    subscriptionId?: string;
    includeSalting?: boolean;
    includePathClearing?: boolean;
    isRush?: boolean;
    notes?: string;
  }) => api.post('/services', data),

  getService: (id: string) => api.get(`/services/${id}`),
  getActiveService: () => api.get('/services/active'),
  getServices: (params?: { page?: number; limit?: number; status?: string }) =>
    api.get('/services', { params }),
  cancelService: (id: string, reason?: string) =>
    api.post(`/services/${id}/cancel`, { reason }),
  rateService: (id: string, data: { rating: number; comment?: string }) =>
    api.post(`/services/${id}/rate`, data),
  tipDriver: (id: string, amount: number) =>
    api.post(`/services/${id}/tip`, { amount }),
};

export const addressApi = {
  getAddresses: () => api.get('/addresses'),
  getAddress: (id: string) => api.get(`/addresses/${id}`),
  createAddress: (data: {
    label?: string;
    streetAddress: string;
    unit?: string;
    city: string;
    state: string;
    zipCode: string;
    latitude: number;
    longitude: number;
    drivewaySizeEnum?: string;
    specialInstructions?: string;
    gateCode?: string;
    isDefault?: boolean;
  }) => api.post('/addresses', data),
  updateAddress: (id: string, data: Partial<Parameters<typeof addressApi.createAddress>[0]>) =>
    api.patch(`/addresses/${id}`, data),
  deleteAddress: (id: string) => api.delete(`/addresses/${id}`),
  setDefault: (id: string) => api.post(`/addresses/${id}/default`),
  geocode: (address: string) => api.post('/addresses/geocode', { address }),
};

export const subscriptionApi = {
  getPlans: () => api.get('/subscriptions/plans'),
  getPlan: (id: string) => api.get(`/subscriptions/plans/${id}`),
  getSubscriptions: () => api.get('/subscriptions'),
  getSubscription: (id: string) => api.get(`/subscriptions/${id}`),
  createSubscription: (data: { planId: string; addressId: string; paymentMethodId?: string }) =>
    api.post('/subscriptions', data),
  updateSubscription: (id: string, data: { snowfallThreshold?: number; autoDispatch?: boolean }) =>
    api.patch(`/subscriptions/${id}`, data),
  pauseSubscription: (id: string) => api.post(`/subscriptions/${id}/pause`),
  resumeSubscription: (id: string) => api.post(`/subscriptions/${id}/resume`),
  cancelSubscription: (id: string) => api.post(`/subscriptions/${id}/cancel`),
  changePlan: (id: string, planId: string) =>
    api.post(`/subscriptions/${id}/change-plan`, { planId }),
};

export const paymentApi = {
  getPaymentMethods: () => api.get('/payments/methods'),
  addPaymentMethod: (paymentMethodId: string, setAsDefault = true) =>
    api.post('/payments/methods', { paymentMethodId, setAsDefault }),
  removePaymentMethod: (id: string) => api.delete(`/payments/methods/${id}`),
  setDefaultPaymentMethod: (id: string) =>
    api.post(`/payments/methods/${id}/default`),
  createPaymentIntent: (serviceRequestId: string, paymentMethodId?: string) =>
    api.post('/payments/intent', { serviceRequestId, paymentMethodId }),
  createSetupIntent: () => api.post('/payments/setup-intent'),
  getPaymentHistory: (page = 1, limit = 20) =>
    api.get('/payments/history', { params: { page, limit } }),
  getReceipt: (id: string) => api.get(`/payments/${id}/receipt`),
};
