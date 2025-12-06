import { useEffect, useState, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Linking,
  Image,
  Animated,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import MapView, { Marker, Polyline, PROVIDER_GOOGLE } from 'react-native-maps';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useServiceStore } from '../../src/store';
import { useSocket } from '../../src/api/socket';

interface DriverLocation {
  latitude: number;
  longitude: number;
  heading?: number;
}

const STATUS_CONFIG: Record<string, { label: string; color: string; icon: string }> = {
  requested: { label: 'Finding Driver', color: '#ff9800', icon: 'search' },
  driver_assigned: { label: 'Driver Assigned', color: '#2196f3', icon: 'person' },
  en_route: { label: 'Driver En Route', color: '#1a73e8', icon: 'car' },
  arrived: { label: 'Driver Arrived', color: '#4caf50', icon: 'checkmark-circle' },
  in_progress: { label: 'In Progress', color: '#9c27b0', icon: 'snow' },
  completed: { label: 'Completed', color: '#4caf50', icon: 'checkmark-done' },
};

export default function TrackingScreen() {
  const router = useRouter();
  const mapRef = useRef<MapView>(null);
  const { activeService, fetchActiveService, setDriverLocation, driverLocation } = useServiceStore();
  const { isConnected, subscribeToService, unsubscribeFromService } = useSocket();

  const [isLoading, setIsLoading] = useState(true);
  const pulseAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    loadActiveService();
  }, []);

  useEffect(() => {
    if (activeService?.id) {
      subscribeToService(activeService.id);
      return () => unsubscribeFromService(activeService.id);
    }
  }, [activeService?.id]);

  // Animate pulse for driver marker
  useEffect(() => {
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1.2,
          duration: 1000,
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 1000,
          useNativeDriver: true,
        }),
      ])
    );
    pulse.start();
    return () => pulse.stop();
  }, []);

  const loadActiveService = async () => {
    setIsLoading(true);
    try {
      await fetchActiveService();
    } finally {
      setIsLoading(false);
    }
  };

  const fitToMarkers = useCallback(() => {
    if (!activeService?.address || !mapRef.current) return;

    const coords = [
      {
        latitude: activeService.address.latitude,
        longitude: activeService.address.longitude,
      },
    ];

    if (driverLocation) {
      coords.push({
        latitude: driverLocation.latitude,
        longitude: driverLocation.longitude,
      });
    }

    mapRef.current.fitToCoordinates(coords, {
      edgePadding: { top: 100, right: 50, bottom: 200, left: 50 },
      animated: true,
    });
  }, [activeService, driverLocation]);

  const handleCallDriver = () => {
    if (activeService?.driver?.user?.phone) {
      Linking.openURL(`tel:${activeService.driver.user.phone}`);
    }
  };

  const handleCancelService = () => {
    Alert.alert(
      'Cancel Service',
      'Are you sure you want to cancel this service request?',
      [
        { text: 'No', style: 'cancel' },
        {
          text: 'Yes, Cancel',
          style: 'destructive',
          onPress: async () => {
            try {
              // Cancel service logic
              await fetchActiveService();
            } catch (error) {
              Alert.alert('Error', 'Failed to cancel service');
            }
          },
        },
      ]
    );
  };

  const getETA = () => {
    if (!activeService?.estimatedArrival) return null;
    const eta = new Date(activeService.estimatedArrival);
    const now = new Date();
    const diffMs = eta.getTime() - now.getTime();
    const diffMins = Math.max(0, Math.round(diffMs / 60000));

    if (diffMins === 0) return 'Arriving now';
    if (diffMins < 60) return `${diffMins} min`;
    return `${Math.floor(diffMins / 60)}h ${diffMins % 60}m`;
  };

  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#1a73e8" />
        <Text style={styles.loadingText}>Loading service status...</Text>
      </View>
    );
  }

  if (!activeService) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.emptyContainer}>
          <View style={styles.emptyIcon}>
            <Ionicons name="location-outline" size={64} color="#ccc" />
          </View>
          <Text style={styles.emptyTitle}>No Active Service</Text>
          <Text style={styles.emptySubtitle}>
            Request a service to track your driver in real-time
          </Text>
          <TouchableOpacity
            style={styles.requestButton}
            onPress={() => router.push('/service/request')}
          >
            <Ionicons name="snow" size={20} color="#fff" />
            <Text style={styles.requestButtonText}>Request Service</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  const statusConfig = STATUS_CONFIG[activeService.status] || STATUS_CONFIG.requested;

  return (
    <View style={styles.container}>
      {/* Map */}
      <MapView
        ref={mapRef}
        style={styles.map}
        provider={PROVIDER_GOOGLE}
        initialRegion={{
          latitude: activeService.address.latitude,
          longitude: activeService.address.longitude,
          latitudeDelta: 0.02,
          longitudeDelta: 0.02,
        }}
        onMapReady={fitToMarkers}
        showsUserLocation
        showsMyLocationButton={false}
      >
        {/* Destination Marker (User's Address) */}
        <Marker
          coordinate={{
            latitude: activeService.address.latitude,
            longitude: activeService.address.longitude,
          }}
          title={activeService.address.label || 'Service Address'}
          description={activeService.address.streetAddress}
        >
          <View style={styles.destinationMarker}>
            <Ionicons name="home" size={20} color="#fff" />
          </View>
        </Marker>

        {/* Driver Marker */}
        {driverLocation && (
          <Marker
            coordinate={{
              latitude: driverLocation.latitude,
              longitude: driverLocation.longitude,
            }}
            title="Your Driver"
            anchor={{ x: 0.5, y: 0.5 }}
            rotation={driverLocation.heading || 0}
          >
            <Animated.View style={[styles.driverMarker, { transform: [{ scale: pulseAnim }] }]}>
              <Ionicons name="car" size={24} color="#fff" />
            </Animated.View>
          </Marker>
        )}

        {/* Route Line */}
        {driverLocation && (
          <Polyline
            coordinates={[
              { latitude: driverLocation.latitude, longitude: driverLocation.longitude },
              { latitude: activeService.address.latitude, longitude: activeService.address.longitude },
            ]}
            strokeColor="#1a73e8"
            strokeWidth={4}
            lineDashPattern={[1]}
          />
        )}
      </MapView>

      {/* Status Header */}
      <SafeAreaView style={styles.statusHeader}>
        <View style={styles.connectionIndicator}>
          <View style={[styles.connectionDot, { backgroundColor: isConnected ? '#4caf50' : '#ff5722' }]} />
          <Text style={styles.connectionText}>{isConnected ? 'Live' : 'Connecting...'}</Text>
        </View>
      </SafeAreaView>

      {/* Recenter Button */}
      <TouchableOpacity style={styles.recenterButton} onPress={fitToMarkers}>
        <Ionicons name="locate" size={24} color="#333" />
      </TouchableOpacity>

      {/* Bottom Sheet */}
      <View style={styles.bottomSheet}>
        {/* Status Badge */}
        <View style={[styles.statusBadge, { backgroundColor: statusConfig.color }]}>
          <Ionicons name={statusConfig.icon as any} size={20} color="#fff" />
          <Text style={styles.statusBadgeText}>{statusConfig.label}</Text>
        </View>

        {/* ETA */}
        {activeService.status === 'en_route' && (
          <View style={styles.etaContainer}>
            <Text style={styles.etaLabel}>Estimated Arrival</Text>
            <Text style={styles.etaValue}>{getETA()}</Text>
          </View>
        )}

        {/* Driver Info */}
        {activeService.driver && (
          <View style={styles.driverCard}>
            <View style={styles.driverAvatar}>
              {activeService.driver.user.avatarUrl ? (
                <Image
                  source={{ uri: activeService.driver.user.avatarUrl }}
                  style={styles.driverImage}
                />
              ) : (
                <Ionicons name="person" size={28} color="#666" />
              )}
            </View>
            <View style={styles.driverInfo}>
              <Text style={styles.driverName}>
                {activeService.driver.user.firstName} {activeService.driver.user.lastName}
              </Text>
              <View style={styles.driverMeta}>
                <View style={styles.ratingContainer}>
                  <Ionicons name="star" size={14} color="#ffc107" />
                  <Text style={styles.ratingText}>
                    {parseFloat(activeService.driver.rating || '5').toFixed(1)}
                  </Text>
                </View>
                <Text style={styles.vehicleType}>
                  {activeService.driver.vehicleType?.replace(/_/g, ' ')}
                </Text>
              </View>
            </View>
            <TouchableOpacity style={styles.callButton} onPress={handleCallDriver}>
              <Ionicons name="call" size={20} color="#1a73e8" />
            </TouchableOpacity>
          </View>
        )}

        {/* Service Details */}
        <View style={styles.serviceDetails}>
          <View style={styles.serviceDetailRow}>
            <Ionicons name="location" size={18} color="#666" />
            <Text style={styles.serviceDetailText} numberOfLines={1}>
              {activeService.address.streetAddress}
            </Text>
          </View>
          {activeService.estimatedPrice && (
            <View style={styles.serviceDetailRow}>
              <Ionicons name="cash" size={18} color="#666" />
              <Text style={styles.serviceDetailText}>
                ${parseFloat(activeService.estimatedPrice).toFixed(2)}
              </Text>
            </View>
          )}
        </View>

        {/* Actions */}
        {['requested', 'driver_assigned', 'en_route'].includes(activeService.status) && (
          <TouchableOpacity style={styles.cancelButton} onPress={handleCancelService}>
            <Text style={styles.cancelButtonText}>Cancel Service</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#fff',
  },
  loadingText: {
    marginTop: 12,
    color: '#666',
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  emptyIcon: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: '#f5f5f5',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 24,
  },
  emptyTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 8,
  },
  emptySubtitle: {
    fontSize: 16,
    color: '#666',
    textAlign: 'center',
    marginBottom: 24,
  },
  requestButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1a73e8',
    paddingHorizontal: 24,
    paddingVertical: 14,
    borderRadius: 12,
    gap: 8,
  },
  requestButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  map: {
    flex: 1,
  },
  statusHeader: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 16,
  },
  connectionIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.95)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    alignSelf: 'flex-start',
    marginTop: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  connectionDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 6,
  },
  connectionText: {
    fontSize: 12,
    color: '#666',
    fontWeight: '500',
  },
  recenterButton: {
    position: 'absolute',
    right: 16,
    bottom: 320,
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#fff',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  destinationMarker: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#4caf50',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 3,
    borderColor: '#fff',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 3,
  },
  driverMarker: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#1a73e8',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 3,
    borderColor: '#fff',
    shadowColor: '#1a73e8',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 3,
  },
  bottomSheet: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#fff',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    paddingBottom: 36,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 5,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    gap: 6,
    marginBottom: 16,
  },
  statusBadgeText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },
  etaContainer: {
    backgroundColor: '#e3f2fd',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    alignItems: 'center',
  },
  etaLabel: {
    fontSize: 12,
    color: '#666',
    marginBottom: 4,
  },
  etaValue: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#1a73e8',
  },
  driverCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f5f5f5',
    borderRadius: 12,
    padding: 12,
    marginBottom: 16,
  },
  driverAvatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#e0e0e0',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  driverImage: {
    width: '100%',
    height: '100%',
  },
  driverInfo: {
    flex: 1,
    marginLeft: 12,
  },
  driverName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
  },
  driverMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
    gap: 12,
  },
  ratingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  ratingText: {
    fontSize: 14,
    color: '#666',
  },
  vehicleType: {
    fontSize: 12,
    color: '#999',
    textTransform: 'capitalize',
  },
  callButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#e3f2fd',
    justifyContent: 'center',
    alignItems: 'center',
  },
  serviceDetails: {
    gap: 8,
    marginBottom: 16,
  },
  serviceDetailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  serviceDetailText: {
    fontSize: 14,
    color: '#666',
    flex: 1,
  },
  cancelButton: {
    alignItems: 'center',
    paddingVertical: 12,
  },
  cancelButtonText: {
    color: '#f44336',
    fontSize: 14,
    fontWeight: '500',
  },
});
