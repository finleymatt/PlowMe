import { create } from 'zustand';
import * as SecureStore from 'expo-secure-store';
import * as Location from 'expo-location';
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

interface Driver {
  id: string;
  userId: string;
  status: 'offline' | 'available' | 'busy' | 'on_job';
  vehicleType: string;
  vehicleMake?: string;
  vehicleModel?: string;
  vehiclePlate?: string;
  rating: string;
  totalJobs: number;
  totalEarnings: string;
  isVerified: boolean;
  stripeConnectOnboarded: boolean;
}

interface Job {
  id: string;
  status: string;
  serviceType: string;
  estimatedPrice?: string;
  driverEarnings?: string;
  includeSalting: boolean;
  includePathClearing: boolean;
  isRush: boolean;
  notes?: string;
  address: {
    id: string;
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
  };
  user: {
    firstName: string;
    lastName: string;
    phone?: string;
  };
  distance?: number;
  estimatedArrival?: number;
}

interface Earnings {
  totalEarnings: number;
  totalJobs: number;
  rating: number;
  weeklyEarnings: number;
  weeklyJobs: number;
  recentPayouts: any[];
}

// Auth Store
interface AuthState {
  user: User | null;
  driver: Driver | null;
  tokens: { accessToken: string; refreshToken: string } | null;
  isLoading: boolean;
  isAuthenticated: boolean;

  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  loadStoredAuth: () => Promise<void>;
  fetchDriverProfile: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  driver: null,
  tokens: null,
  isLoading: true,
  isAuthenticated: false,

  login: async (email, password) => {
    const response = await api.post('/auth/login', { email, password });
    const { user, tokens } = response.data.data;

    if (user.role !== 'driver') {
      throw new Error('This app is for drivers only');
    }

    await SecureStore.setItemAsync('tokens', JSON.stringify(tokens));
    api.defaults.headers.common['Authorization'] = `Bearer ${tokens.accessToken}`;

    set({ user, tokens, isAuthenticated: true });

    // Fetch driver profile
    await get().fetchDriverProfile();
  },

  logout: async () => {
    await SecureStore.deleteItemAsync('tokens');
    delete api.defaults.headers.common['Authorization'];
    set({ user: null, driver: null, tokens: null, isAuthenticated: false });
  },

  loadStoredAuth: async () => {
    try {
      const storedTokens = await SecureStore.getItemAsync('tokens');

      if (storedTokens) {
        const tokens = JSON.parse(storedTokens);
        api.defaults.headers.common['Authorization'] = `Bearer ${tokens.accessToken}`;

        const response = await api.get('/users/me');
        const user = response.data.data;

        if (user.role !== 'driver') {
          await SecureStore.deleteItemAsync('tokens');
          set({ isLoading: false });
          return;
        }

        set({ user, tokens, isAuthenticated: true, isLoading: false });
        await get().fetchDriverProfile();
      } else {
        set({ isLoading: false });
      }
    } catch (error) {
      await SecureStore.deleteItemAsync('tokens');
      set({ isLoading: false });
    }
  },

  fetchDriverProfile: async () => {
    try {
      const response = await api.get('/drivers/me');
      set({ driver: response.data.data });
    } catch (error) {
      console.error('Failed to fetch driver profile:', error);
    }
  },
}));

// Driver Store
interface DriverState {
  status: 'offline' | 'available' | 'busy' | 'on_job';
  isLocationTracking: boolean;
  currentLocation: { latitude: number; longitude: number } | null;
  availableJobs: Job[];
  activeJob: Job | null;
  jobHistory: Job[];
  earnings: Earnings | null;

  updateStatus: (status: 'offline' | 'available' | 'busy') => Promise<void>;
  updateLocation: (location: { latitude: number; longitude: number }) => Promise<void>;
  startLocationTracking: () => Promise<void>;
  stopLocationTracking: () => void;
  fetchAvailableJobs: () => Promise<void>;
  fetchActiveJob: () => Promise<void>;
  acceptJob: (jobId: string) => Promise<void>;
  declineJob: (jobId: string) => Promise<void>;
  updateJobStatus: (jobId: string, status: string) => Promise<void>;
  fetchJobHistory: () => Promise<void>;
  fetchEarnings: () => Promise<void>;
}

let locationSubscription: Location.LocationSubscription | null = null;

export const useDriverStore = create<DriverState>((set, get) => ({
  status: 'offline',
  isLocationTracking: false,
  currentLocation: null,
  availableJobs: [],
  activeJob: null,
  jobHistory: [],
  earnings: null,

  updateStatus: async (status) => {
    await api.patch('/drivers/status', { status });
    set({ status });

    // Start/stop location tracking based on status
    if (status === 'available' || status === 'on_job') {
      await get().startLocationTracking();
    } else {
      get().stopLocationTracking();
    }
  },

  updateLocation: async (location) => {
    set({ currentLocation: location });
    try {
      await api.post('/drivers/location', location);
    } catch (error) {
      console.error('Failed to update location:', error);
    }
  },

  startLocationTracking: async () => {
    if (get().isLocationTracking) return;

    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') {
      throw new Error('Location permission denied');
    }

    // Get initial location
    const location = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.High,
    });

    set({
      currentLocation: {
        latitude: location.coords.latitude,
        longitude: location.coords.longitude,
      },
      isLocationTracking: true,
    });

    // Start watching location
    locationSubscription = await Location.watchPositionAsync(
      {
        accuracy: Location.Accuracy.High,
        timeInterval: 5000, // Update every 5 seconds
        distanceInterval: 10, // Or every 10 meters
      },
      (location) => {
        const coords = {
          latitude: location.coords.latitude,
          longitude: location.coords.longitude,
          heading: location.coords.heading || undefined,
          speed: location.coords.speed || undefined,
          accuracy: location.coords.accuracy || undefined,
        };
        get().updateLocation(coords);
      }
    );
  },

  stopLocationTracking: () => {
    if (locationSubscription) {
      locationSubscription.remove();
      locationSubscription = null;
    }
    set({ isLocationTracking: false });
  },

  fetchAvailableJobs: async () => {
    try {
      const response = await api.get('/drivers/jobs/available');
      set({ availableJobs: response.data.data });
    } catch (error) {
      console.error('Failed to fetch available jobs:', error);
    }
  },

  fetchActiveJob: async () => {
    try {
      const response = await api.get('/drivers/jobs/active');
      set({ activeJob: response.data.data });
    } catch (error) {
      set({ activeJob: null });
    }
  },

  acceptJob: async (jobId) => {
    await api.post('/drivers/jobs/accept', { serviceRequestId: jobId });
    await get().fetchActiveJob();
    set({ status: 'on_job' });
  },

  declineJob: async (jobId) => {
    // Remove from available jobs list
    set({
      availableJobs: get().availableJobs.filter(j => j.id !== jobId)
    });
  },

  updateJobStatus: async (jobId, status) => {
    await api.patch(`/drivers/jobs/${jobId}/status`, { status });
    await get().fetchActiveJob();

    if (status === 'completed') {
      set({ activeJob: null, status: 'available' });
    }
  },

  fetchJobHistory: async () => {
    try {
      const response = await api.get('/drivers/jobs/history');
      set({ jobHistory: response.data.data.items });
    } catch (error) {
      console.error('Failed to fetch job history:', error);
    }
  },

  fetchEarnings: async () => {
    try {
      const response = await api.get('/drivers/earnings');
      set({ earnings: response.data.data });
    } catch (error) {
      console.error('Failed to fetch earnings:', error);
    }
  },
}));
