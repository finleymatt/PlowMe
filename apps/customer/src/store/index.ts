import { create } from 'zustand';
import * as SecureStore from 'expo-secure-store';
import { api } from '../api/client';

// Types
interface User {
  id: string;
  email?: string;
  phone?: string;
  firstName?: string;
  lastName?: string;
  avatarUrl?: string;
  role: string;
}

interface Address {
  id: string;
  label?: string;
  streetAddress: string;
  unit?: string;
  city: string;
  state: string;
  zipCode: string;
  latitude: number;
  longitude: number;
  drivewaySizeEnum?: string;
  isDefault: boolean;
}

interface Subscription {
  id: string;
  planId: string;
  status: string;
  plan: {
    name: string;
    tier: string;
    priceMonthly: string;
  };
  address: Address;
}

interface ServiceRequest {
  id: string;
  status: string;
  serviceType: string;
  estimatedPrice?: string;
  address: Address;
  driver?: {
    id: string;
    user: {
      firstName: string;
      lastName: string;
      avatarUrl?: string;
      phone?: string;
    };
    location?: {
      latitude: number;
      longitude: number;
      heading?: number;
    };
    rating: string;
    vehicleType: string;
  };
  createdAt: string;
  estimatedArrival?: string;
}

interface DriverLocation {
  driverId: string;
  latitude: number;
  longitude: number;
  heading?: number;
  speed?: number;
  lastUpdated: Date;
}

// Auth Store
interface AuthState {
  user: User | null;
  tokens: { accessToken: string; refreshToken: string } | null;
  isLoading: boolean;
  isAuthenticated: boolean;

  login: (email: string, password: string) => Promise<void>;
  loginWithPhone: (phone: string, password: string) => Promise<void>;
  socialLogin: (provider: string, token: string) => Promise<void>;
  register: (data: { email?: string; phone?: string; password: string; firstName: string; lastName: string }) => Promise<void>;
  logout: () => Promise<void>;
  loadStoredAuth: () => Promise<void>;
  updateProfile: (data: Partial<User>) => Promise<void>;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  tokens: null,
  isLoading: true,
  isAuthenticated: false,

  login: async (email, password) => {
    const response = await api.post('/auth/login', { email, password });
    const { user, tokens } = response.data.data;

    await SecureStore.setItemAsync('tokens', JSON.stringify(tokens));
    api.defaults.headers.common['Authorization'] = `Bearer ${tokens.accessToken}`;

    set({ user, tokens, isAuthenticated: true });
  },

  loginWithPhone: async (phone, password) => {
    const response = await api.post('/auth/login', { phone, password });
    const { user, tokens } = response.data.data;

    await SecureStore.setItemAsync('tokens', JSON.stringify(tokens));
    api.defaults.headers.common['Authorization'] = `Bearer ${tokens.accessToken}`;

    set({ user, tokens, isAuthenticated: true });
  },

  socialLogin: async (provider, token) => {
    const response = await api.post('/auth/social', { provider, token });
    const { user, tokens } = response.data.data;

    await SecureStore.setItemAsync('tokens', JSON.stringify(tokens));
    api.defaults.headers.common['Authorization'] = `Bearer ${tokens.accessToken}`;

    set({ user, tokens, isAuthenticated: true });
  },

  register: async (data) => {
    const response = await api.post('/auth/register', data);
    const { user, tokens } = response.data.data;

    await SecureStore.setItemAsync('tokens', JSON.stringify(tokens));
    api.defaults.headers.common['Authorization'] = `Bearer ${tokens.accessToken}`;

    set({ user, tokens, isAuthenticated: true });
  },

  logout: async () => {
    await SecureStore.deleteItemAsync('tokens');
    delete api.defaults.headers.common['Authorization'];
    set({ user: null, tokens: null, isAuthenticated: false });
  },

  loadStoredAuth: async () => {
    try {
      const storedTokens = await SecureStore.getItemAsync('tokens');

      if (storedTokens) {
        const tokens = JSON.parse(storedTokens);
        api.defaults.headers.common['Authorization'] = `Bearer ${tokens.accessToken}`;

        // Fetch current user
        const response = await api.get('/users/me');
        const user = response.data.data;

        set({ user, tokens, isAuthenticated: true, isLoading: false });
      } else {
        set({ isLoading: false });
      }
    } catch (error) {
      await SecureStore.deleteItemAsync('tokens');
      set({ isLoading: false });
    }
  },

  updateProfile: async (data) => {
    const response = await api.patch('/users/me', data);
    set({ user: response.data.data });
  },
}));

// Service Store
interface ServiceState {
  activeService: ServiceRequest | null;
  driverLocation: DriverLocation | null;
  services: ServiceRequest[];
  isLoading: boolean;

  fetchActiveService: () => Promise<void>;
  fetchServices: (page?: number) => Promise<void>;
  requestService: (data: {
    addressId: string;
    serviceType: 'subscription' | 'on_demand';
    subscriptionId?: string;
    includeSalting?: boolean;
    includePathClearing?: boolean;
    isRush?: boolean;
  }) => Promise<ServiceRequest>;
  cancelService: (serviceId: string, reason?: string) => Promise<void>;
  rateService: (serviceId: string, rating: number, comment?: string) => Promise<void>;
  tipDriver: (serviceId: string, amount: number) => Promise<{ clientSecret: string }>;
  setDriverLocation: (location: DriverLocation) => void;
  clearActiveService: () => void;
}

export const useServiceStore = create<ServiceState>((set, get) => ({
  activeService: null,
  driverLocation: null,
  services: [],
  isLoading: false,

  fetchActiveService: async () => {
    set({ isLoading: true });
    try {
      const response = await api.get('/services/active');
      set({ activeService: response.data.data, isLoading: false });
    } catch (error) {
      set({ activeService: null, isLoading: false });
    }
  },

  fetchServices: async (page = 1) => {
    const response = await api.get('/services', { params: { page, limit: 20 } });
    set({ services: response.data.data.items });
  },

  requestService: async (data) => {
    const response = await api.post('/services', data);
    const service = response.data.data;
    set({ activeService: service });
    return service;
  },

  cancelService: async (serviceId, reason) => {
    await api.post(`/services/${serviceId}/cancel`, { reason });
    set({ activeService: null });
  },

  rateService: async (serviceId, rating, comment) => {
    await api.post(`/services/${serviceId}/rate`, { rating, comment });
  },

  tipDriver: async (serviceId, amount) => {
    const response = await api.post(`/services/${serviceId}/tip`, { amount });
    return response.data.data;
  },

  setDriverLocation: (location) => {
    set({ driverLocation: location });
  },

  clearActiveService: () => {
    set({ activeService: null, driverLocation: null });
  },
}));

// Address Store
interface AddressState {
  addresses: Address[];
  isLoading: boolean;

  fetchAddresses: () => Promise<void>;
  addAddress: (address: Omit<Address, 'id' | 'isDefault'>) => Promise<Address>;
  updateAddress: (id: string, data: Partial<Address>) => Promise<void>;
  deleteAddress: (id: string) => Promise<void>;
  setDefaultAddress: (id: string) => Promise<void>;
}

export const useAddressStore = create<AddressState>((set, get) => ({
  addresses: [],
  isLoading: false,

  fetchAddresses: async () => {
    set({ isLoading: true });
    const response = await api.get('/addresses');
    set({ addresses: response.data.data, isLoading: false });
  },

  addAddress: async (address) => {
    const response = await api.post('/addresses', address);
    const newAddress = response.data.data;
    set({ addresses: [...get().addresses, newAddress] });
    return newAddress;
  },

  updateAddress: async (id, data) => {
    await api.patch(`/addresses/${id}`, data);
    set({
      addresses: get().addresses.map(a => a.id === id ? { ...a, ...data } : a)
    });
  },

  deleteAddress: async (id) => {
    await api.delete(`/addresses/${id}`);
    set({ addresses: get().addresses.filter(a => a.id !== id) });
  },

  setDefaultAddress: async (id) => {
    await api.post(`/addresses/${id}/default`);
    set({
      addresses: get().addresses.map(a => ({
        ...a,
        isDefault: a.id === id
      }))
    });
  },
}));

// Subscription Store
interface SubscriptionState {
  subscriptions: Subscription[];
  plans: any[];
  isLoading: boolean;

  fetchSubscriptions: () => Promise<void>;
  fetchPlans: () => Promise<void>;
  createSubscription: (planId: string, addressId: string) => Promise<{ clientSecret?: string }>;
  cancelSubscription: (id: string) => Promise<void>;
  pauseSubscription: (id: string) => Promise<void>;
  resumeSubscription: (id: string) => Promise<void>;
}

export const useSubscriptionStore = create<SubscriptionState>((set, get) => ({
  subscriptions: [],
  plans: [],
  isLoading: false,

  fetchSubscriptions: async () => {
    const response = await api.get('/subscriptions');
    set({ subscriptions: response.data.data });
  },

  fetchPlans: async () => {
    const response = await api.get('/subscriptions/plans');
    set({ plans: response.data.data });
  },

  createSubscription: async (planId, addressId) => {
    const response = await api.post('/subscriptions', { planId, addressId });
    await get().fetchSubscriptions();
    return response.data.data;
  },

  cancelSubscription: async (id) => {
    await api.post(`/subscriptions/${id}/cancel`);
    await get().fetchSubscriptions();
  },

  pauseSubscription: async (id) => {
    await api.post(`/subscriptions/${id}/pause`);
    await get().fetchSubscriptions();
  },

  resumeSubscription: async (id) => {
    await api.post(`/subscriptions/${id}/resume`);
    await get().fetchSubscriptions();
  },
}));
