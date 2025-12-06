import { io, Socket } from 'socket.io-client';
import * as SecureStore from 'expo-secure-store';
import Constants from 'expo-constants';

const SOCKET_URL = Constants.expoConfig?.extra?.socketUrl || 'http://localhost:3000';

let socket: Socket | null = null;

interface DriverLocation {
  driverId: string;
  latitude: number;
  longitude: number;
  heading?: number;
  speed?: number;
  lastUpdated: Date;
}

interface ServiceStatus {
  requestId: string;
  status: string;
  eta?: number;
}

interface ServiceAssigned {
  requestId: string;
  driverId: string;
  driverInfo?: {
    firstName: string;
    lastName: string;
    avatarUrl?: string;
    vehicleType: string;
    rating: string;
  };
}

type SocketEventHandlers = {
  onDriverLocation?: (location: DriverLocation) => void;
  onServiceStatus?: (status: ServiceStatus) => void;
  onServiceAssigned?: (data: ServiceAssigned) => void;
  onNotification?: (notification: { type: string; title: string; body: string; data?: any }) => void;
  onConnect?: () => void;
  onDisconnect?: () => void;
  onError?: (error: Error) => void;
};

let eventHandlers: SocketEventHandlers = {};

export const socketClient = {
  async connect(): Promise<void> {
    if (socket?.connected) return;

    try {
      const tokens = await SecureStore.getItemAsync('tokens');
      if (!tokens) {
        throw new Error('No auth tokens');
      }

      const { accessToken } = JSON.parse(tokens);

      socket = io(SOCKET_URL, {
        auth: { token: accessToken },
        transports: ['websocket'],
        reconnection: true,
        reconnectionAttempts: 5,
        reconnectionDelay: 1000,
      });

      // Connection events
      socket.on('connect', () => {
        console.log('Socket connected');
        eventHandlers.onConnect?.();
      });

      socket.on('disconnect', () => {
        console.log('Socket disconnected');
        eventHandlers.onDisconnect?.();
      });

      socket.on('connect_error', (error) => {
        console.error('Socket connection error:', error);
        eventHandlers.onError?.(error);
      });

      // App events
      socket.on('driver:location', (location: DriverLocation) => {
        eventHandlers.onDriverLocation?.(location);
      });

      socket.on('service:status', (status: ServiceStatus) => {
        eventHandlers.onServiceStatus?.(status);
      });

      socket.on('service:assigned', (data: ServiceAssigned) => {
        eventHandlers.onServiceAssigned?.(data);
      });

      socket.on('notification', (notification) => {
        eventHandlers.onNotification?.(notification);
      });

    } catch (error) {
      console.error('Failed to connect socket:', error);
      throw error;
    }
  },

  disconnect(): void {
    if (socket) {
      socket.disconnect();
      socket = null;
    }
  },

  isConnected(): boolean {
    return socket?.connected || false;
  },

  setEventHandlers(handlers: SocketEventHandlers): void {
    eventHandlers = { ...eventHandlers, ...handlers };
  },

  // Subscribe to a service for real-time updates
  subscribeToService(requestId: string): void {
    if (!socket?.connected) {
      console.warn('Socket not connected');
      return;
    }
    socket.emit('service:subscribe', { requestId });
  },

  // Unsubscribe from service updates
  unsubscribeFromService(requestId: string): void {
    if (!socket?.connected) return;
    socket.emit('service:unsubscribe', { requestId });
  },

  // Send ping to keep connection alive
  ping(): void {
    if (socket?.connected) {
      socket.emit('ping');
    }
  },
};

// Hook for React components
import { useEffect, useCallback, useState } from 'react';

export function useSocket() {
  const [isConnected, setIsConnected] = useState(false);
  const [driverLocation, setDriverLocation] = useState<DriverLocation | null>(null);

  useEffect(() => {
    socketClient.setEventHandlers({
      onConnect: () => setIsConnected(true),
      onDisconnect: () => setIsConnected(false),
      onDriverLocation: setDriverLocation,
    });

    socketClient.connect().catch(console.error);

    // Ping every 30 seconds to keep alive
    const pingInterval = setInterval(() => {
      socketClient.ping();
    }, 30000);

    return () => {
      clearInterval(pingInterval);
    };
  }, []);

  const subscribeToService = useCallback((requestId: string) => {
    socketClient.subscribeToService(requestId);
  }, []);

  const unsubscribeFromService = useCallback((requestId: string) => {
    socketClient.unsubscribeFromService(requestId);
  }, []);

  return {
    isConnected,
    driverLocation,
    subscribeToService,
    unsubscribeFromService,
  };
}
