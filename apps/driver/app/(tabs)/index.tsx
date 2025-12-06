import { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Alert,
  Linking,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import MapView, { Marker, PROVIDER_GOOGLE } from 'react-native-maps';
import { Ionicons } from '@expo/vector-icons';
import { useAuthStore, useDriverStore } from '../../src/store';

const STATUS_CONFIG = {
  offline: { label: 'Offline', color: '#9e9e9e', icon: 'power' },
  available: { label: 'Available', color: '#4caf50', icon: 'checkmark-circle' },
  busy: { label: 'Busy', color: '#ff9800', icon: 'pause-circle' },
  on_job: { label: 'On Job', color: '#2196f3', icon: 'navigate-circle' },
};

export default function DriverHomeScreen() {
  const router = useRouter();
  const { user, driver } = useAuthStore();
  const {
    status,
    updateStatus,
    currentLocation,
    startLocationTracking,
    activeJob,
    fetchActiveJob,
    fetchAvailableJobs,
    availableJobs,
  } = useDriverStore();
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    await Promise.all([
      fetchActiveJob(),
      fetchAvailableJobs(),
    ]);
  };

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  }, []);

  const handleStatusToggle = async () => {
    if (status === 'on_job') {
      Alert.alert('Cannot Change Status', 'You have an active job. Complete it first.');
      return;
    }

    const newStatus = status === 'available' ? 'offline' : 'available';

    if (newStatus === 'available') {
      try {
        await startLocationTracking();
        await updateStatus('available');
      } catch (error) {
        Alert.alert('Location Required', 'Please enable location services to go online.');
      }
    } else {
      await updateStatus('offline');
    }
  };

  const handleOpenNavigation = () => {
    if (!activeJob?.address) return;

    const { latitude, longitude } = activeJob.address;
    const url = Platform.select({
      ios: `maps://app?daddr=${latitude},${longitude}`,
      android: `google.navigation:q=${latitude},${longitude}`,
    });

    if (url) {
      Linking.openURL(url);
    }
  };

  const statusConfig = STATUS_CONFIG[status] || STATUS_CONFIG.offline;

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        {/* Header */}
        <View style={styles.header}>
          <View>
            <Text style={styles.greeting}>Hello, {user?.firstName}!</Text>
            <Text style={styles.subtitle}>Ready to earn?</Text>
          </View>
          <TouchableOpacity style={styles.notificationButton}>
            <Ionicons name="notifications-outline" size={24} color="#333" />
          </TouchableOpacity>
        </View>

        {/* Status Toggle */}
        <TouchableOpacity
          style={[styles.statusCard, { borderColor: statusConfig.color }]}
          onPress={handleStatusToggle}
          disabled={status === 'on_job'}
        >
          <View style={[styles.statusIcon, { backgroundColor: statusConfig.color }]}>
            <Ionicons name={statusConfig.icon as any} size={32} color="#fff" />
          </View>
          <View style={styles.statusInfo}>
            <Text style={styles.statusLabel}>Current Status</Text>
            <Text style={[styles.statusText, { color: statusConfig.color }]}>
              {statusConfig.label}
            </Text>
          </View>
          {status !== 'on_job' && (
            <View style={styles.toggleHint}>
              <Text style={styles.toggleHintText}>
                Tap to {status === 'available' ? 'go offline' : 'go online'}
              </Text>
              <Ionicons name="chevron-forward" size={16} color="#999" />
            </View>
          )}
        </TouchableOpacity>

        {/* Active Job */}
        {activeJob && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Active Job</Text>
            <View style={styles.activeJobCard}>
              <View style={styles.jobHeader}>
                <View style={styles.rushBadge}>
                  {activeJob.isRush && (
                    <View style={styles.rushTag}>
                      <Ionicons name="flash" size={12} color="#fff" />
                      <Text style={styles.rushText}>RUSH</Text>
                    </View>
                  )}
                  <Text style={styles.jobStatus}>
                    {activeJob.status.replace(/_/g, ' ').toUpperCase()}
                  </Text>
                </View>
                <Text style={styles.jobEarnings}>
                  ${parseFloat(activeJob.driverEarnings || '0').toFixed(2)}
                </Text>
              </View>

              <View style={styles.jobAddress}>
                <Ionicons name="location" size={20} color="#4caf50" />
                <View style={styles.addressInfo}>
                  <Text style={styles.addressStreet}>{activeJob.address.streetAddress}</Text>
                  <Text style={styles.addressCity}>
                    {activeJob.address.city}, {activeJob.address.state}
                  </Text>
                </View>
              </View>

              {activeJob.address.specialInstructions && (
                <View style={styles.instructionsContainer}>
                  <Ionicons name="information-circle" size={16} color="#666" />
                  <Text style={styles.instructionsText}>
                    {activeJob.address.specialInstructions}
                  </Text>
                </View>
              )}

              <View style={styles.jobActions}>
                <TouchableOpacity
                  style={styles.navigationButton}
                  onPress={handleOpenNavigation}
                >
                  <Ionicons name="navigate" size={20} color="#fff" />
                  <Text style={styles.navigationButtonText}>Navigate</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.detailsButton}
                  onPress={() => router.push(`/job/${activeJob.id}`)}
                >
                  <Text style={styles.detailsButtonText}>View Details</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        )}

        {/* Map Preview */}
        {currentLocation && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Your Location</Text>
            <View style={styles.mapContainer}>
              <MapView
                style={styles.map}
                provider={PROVIDER_GOOGLE}
                region={{
                  latitude: currentLocation.latitude,
                  longitude: currentLocation.longitude,
                  latitudeDelta: 0.02,
                  longitudeDelta: 0.02,
                }}
                scrollEnabled={false}
                zoomEnabled={false}
              >
                <Marker
                  coordinate={currentLocation}
                  title="You are here"
                >
                  <View style={styles.driverMarker}>
                    <Ionicons name="car" size={20} color="#fff" />
                  </View>
                </Marker>
              </MapView>
            </View>
          </View>
        )}

        {/* Available Jobs */}
        {status === 'available' && availableJobs.length > 0 && (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Available Jobs</Text>
              <Text style={styles.jobCount}>{availableJobs.length} nearby</Text>
            </View>
            {availableJobs.slice(0, 3).map(job => (
              <TouchableOpacity
                key={job.id}
                style={styles.jobCard}
                onPress={() => router.push(`/job/${job.id}`)}
              >
                <View style={styles.jobCardHeader}>
                  <View style={styles.distanceBadge}>
                    <Ionicons name="location" size={14} color="#4caf50" />
                    <Text style={styles.distanceText}>{job.distance?.toFixed(1)} mi</Text>
                  </View>
                  {job.isRush && (
                    <View style={[styles.rushTag, { backgroundColor: '#ff5722' }]}>
                      <Ionicons name="flash" size={10} color="#fff" />
                      <Text style={[styles.rushText, { fontSize: 10 }]}>RUSH</Text>
                    </View>
                  )}
                </View>
                <Text style={styles.jobCardAddress}>{job.address.streetAddress}</Text>
                <View style={styles.jobCardFooter}>
                  <Text style={styles.jobCardType}>
                    {job.address.drivewaySizeEnum?.replace(/_/g, ' ')} driveway
                  </Text>
                  <Text style={styles.jobCardEarnings}>
                    ~${parseFloat(job.driverEarnings || '0').toFixed(0)}
                  </Text>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {/* Stats Preview */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Today's Stats</Text>
          <View style={styles.statsGrid}>
            <View style={styles.statCard}>
              <Ionicons name="checkmark-done" size={24} color="#4caf50" />
              <Text style={styles.statValue}>{driver?.totalJobs || 0}</Text>
              <Text style={styles.statLabel}>Jobs</Text>
            </View>
            <View style={styles.statCard}>
              <Ionicons name="star" size={24} color="#ffc107" />
              <Text style={styles.statValue}>
                {parseFloat(driver?.rating || '5').toFixed(1)}
              </Text>
              <Text style={styles.statLabel}>Rating</Text>
            </View>
            <View style={styles.statCard}>
              <Ionicons name="cash" size={24} color="#4caf50" />
              <Text style={styles.statValue}>
                ${parseFloat(driver?.totalEarnings || '0').toFixed(0)}
              </Text>
              <Text style={styles.statLabel}>Earnings</Text>
            </View>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  scrollContent: {
    padding: 16,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  greeting: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#333',
  },
  subtitle: {
    fontSize: 14,
    color: '#666',
    marginTop: 4,
  },
  notificationButton: {
    padding: 8,
  },
  statusCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 16,
    marginBottom: 20,
    borderWidth: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  statusIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    justifyContent: 'center',
    alignItems: 'center',
  },
  statusInfo: {
    flex: 1,
    marginLeft: 16,
  },
  statusLabel: {
    fontSize: 12,
    color: '#666',
  },
  statusText: {
    fontSize: 20,
    fontWeight: 'bold',
    marginTop: 2,
  },
  toggleHint: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  toggleHintText: {
    fontSize: 12,
    color: '#999',
  },
  section: {
    marginBottom: 20,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#333',
    marginBottom: 12,
  },
  jobCount: {
    fontSize: 14,
    color: '#666',
  },
  activeJobCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    borderLeftWidth: 4,
    borderLeftColor: '#4caf50',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  jobHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  rushBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  rushTag: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ff5722',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
    gap: 4,
  },
  rushText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: 'bold',
  },
  jobStatus: {
    fontSize: 12,
    color: '#4caf50',
    fontWeight: '600',
  },
  jobEarnings: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#4caf50',
  },
  jobAddress: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  addressInfo: {
    marginLeft: 8,
    flex: 1,
  },
  addressStreet: {
    fontSize: 16,
    fontWeight: '500',
    color: '#333',
  },
  addressCity: {
    fontSize: 14,
    color: '#666',
    marginTop: 2,
  },
  instructionsContainer: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#fff3e0',
    padding: 12,
    borderRadius: 8,
    marginBottom: 12,
    gap: 8,
  },
  instructionsText: {
    flex: 1,
    fontSize: 14,
    color: '#e65100',
  },
  jobActions: {
    flexDirection: 'row',
    gap: 12,
  },
  navigationButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#4caf50',
    paddingVertical: 12,
    borderRadius: 8,
    gap: 8,
  },
  navigationButtonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },
  detailsButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f5f5f5',
    paddingVertical: 12,
    borderRadius: 8,
  },
  detailsButtonText: {
    color: '#333',
    fontSize: 14,
    fontWeight: '600',
  },
  mapContainer: {
    height: 150,
    borderRadius: 12,
    overflow: 'hidden',
  },
  map: {
    flex: 1,
  },
  driverMarker: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#4caf50',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 3,
    borderColor: '#fff',
  },
  jobCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  jobCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  distanceBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  distanceText: {
    fontSize: 14,
    color: '#4caf50',
    fontWeight: '600',
  },
  jobCardAddress: {
    fontSize: 16,
    fontWeight: '500',
    color: '#333',
    marginBottom: 8,
  },
  jobCardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  jobCardType: {
    fontSize: 12,
    color: '#666',
    textTransform: 'capitalize',
  },
  jobCardEarnings: {
    fontSize: 16,
    fontWeight: '600',
    color: '#4caf50',
  },
  statsGrid: {
    flexDirection: 'row',
    gap: 12,
  },
  statCard: {
    flex: 1,
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  statValue: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#333',
    marginTop: 8,
  },
  statLabel: {
    fontSize: 12,
    color: '#666',
    marginTop: 4,
  },
});
