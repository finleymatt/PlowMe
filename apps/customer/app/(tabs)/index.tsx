import { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuthStore, useAddressStore, useServiceStore, useSubscriptionStore } from '../../src/store';

export default function HomeScreen() {
  const router = useRouter();
  const { user } = useAuthStore();
  const { addresses, fetchAddresses } = useAddressStore();
  const { activeService, fetchActiveService } = useServiceStore();
  const { subscriptions, fetchSubscriptions } = useSubscriptionStore();
  const [refreshing, setRefreshing] = useState(false);

  const defaultAddress = addresses.find(a => a.isDefault) || addresses[0];
  const hasActiveSubscription = subscriptions.some(s => s.status === 'active');

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      await Promise.all([
        fetchAddresses(),
        fetchActiveService(),
        fetchSubscriptions(),
      ]);
    } catch (error) {
      console.error('Failed to load data:', error);
    }
  };

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  }, []);

  const handleRequestService = () => {
    if (!defaultAddress) {
      Alert.alert('No Address', 'Please add an address first', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Add Address', onPress: () => router.push('/address/add') },
      ]);
      return;
    }
    router.push('/service/request');
  };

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
            <Text style={styles.greeting}>Hello, {user?.firstName || 'there'}!</Text>
            <Text style={styles.subtitle}>Ready for snow removal?</Text>
          </View>
          <TouchableOpacity style={styles.notificationButton}>
            <Ionicons name="notifications-outline" size={24} color="#333" />
          </TouchableOpacity>
        </View>

        {/* Active Service Banner */}
        {activeService && (
          <TouchableOpacity
            style={styles.activeServiceBanner}
            onPress={() => router.push('/service/tracking')}
          >
            <View style={styles.activeServiceIcon}>
              <Ionicons name="snow" size={24} color="#fff" />
            </View>
            <View style={styles.activeServiceInfo}>
              <Text style={styles.activeServiceTitle}>Service in Progress</Text>
              <Text style={styles.activeServiceStatus}>
                {activeService.status.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase())}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color="#fff" />
          </TouchableOpacity>
        )}

        {/* Weather Card */}
        <View style={styles.weatherCard}>
          <View style={styles.weatherIcon}>
            <Ionicons name="snow" size={32} color="#1a73e8" />
          </View>
          <View style={styles.weatherInfo}>
            <Text style={styles.weatherTemp}>28°F</Text>
            <Text style={styles.weatherCondition}>Light Snow</Text>
          </View>
          <View style={styles.weatherForecast}>
            <Text style={styles.forecastLabel}>Expected</Text>
            <Text style={styles.forecastValue}>2-4"</Text>
          </View>
        </View>

        {/* Quick Actions */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Quick Actions</Text>
          <View style={styles.quickActions}>
            <TouchableOpacity
              style={styles.quickActionCard}
              onPress={handleRequestService}
            >
              <View style={[styles.quickActionIcon, { backgroundColor: '#e3f2fd' }]}>
                <Ionicons name="flash" size={28} color="#1a73e8" />
              </View>
              <Text style={styles.quickActionTitle}>Request Now</Text>
              <Text style={styles.quickActionSubtitle}>On-demand service</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.quickActionCard}
              onPress={() => router.push('/subscription')}
            >
              <View style={[styles.quickActionIcon, { backgroundColor: '#e8f5e9' }]}>
                <Ionicons name="calendar" size={28} color="#4caf50" />
              </View>
              <Text style={styles.quickActionTitle}>Subscribe</Text>
              <Text style={styles.quickActionSubtitle}>Auto snow removal</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Current Address */}
        {defaultAddress && (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Service Address</Text>
              <TouchableOpacity onPress={() => router.push('/address')}>
                <Text style={styles.sectionAction}>Manage</Text>
              </TouchableOpacity>
            </View>
            <TouchableOpacity style={styles.addressCard}>
              <Ionicons name="home" size={24} color="#1a73e8" />
              <View style={styles.addressInfo}>
                <Text style={styles.addressLabel}>{defaultAddress.label || 'Home'}</Text>
                <Text style={styles.addressText}>{defaultAddress.streetAddress}</Text>
                <Text style={styles.addressCity}>
                  {defaultAddress.city}, {defaultAddress.state} {defaultAddress.zipCode}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color="#999" />
            </TouchableOpacity>
          </View>
        )}

        {/* Active Subscription */}
        {hasActiveSubscription && (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Your Subscription</Text>
              <TouchableOpacity onPress={() => router.push('/subscription')}>
                <Text style={styles.sectionAction}>View</Text>
              </TouchableOpacity>
            </View>
            {subscriptions.filter(s => s.status === 'active').map(sub => (
              <View key={sub.id} style={styles.subscriptionCard}>
                <View style={styles.subscriptionBadge}>
                  <Ionicons name="shield-checkmark" size={20} color="#4caf50" />
                </View>
                <View style={styles.subscriptionInfo}>
                  <Text style={styles.subscriptionPlan}>{sub.plan.name} Plan</Text>
                  <Text style={styles.subscriptionAddress}>
                    {sub.address.streetAddress}
                  </Text>
                </View>
                <Text style={styles.subscriptionPrice}>
                  ${parseFloat(sub.plan.priceMonthly).toFixed(0)}/mo
                </Text>
              </View>
            ))}
          </View>
        )}

        {/* Pricing Info */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>On-Demand Pricing</Text>
          <View style={styles.pricingCard}>
            <View style={styles.pricingRow}>
              <Text style={styles.pricingLabel}>Small Driveway</Text>
              <Text style={styles.pricingValue}>From $35</Text>
            </View>
            <View style={styles.pricingRow}>
              <Text style={styles.pricingLabel}>Medium Driveway</Text>
              <Text style={styles.pricingValue}>From $50</Text>
            </View>
            <View style={styles.pricingRow}>
              <Text style={styles.pricingLabel}>Large Driveway</Text>
              <Text style={styles.pricingValue}>From $75</Text>
            </View>
            <View style={styles.pricingNote}>
              <Ionicons name="information-circle" size={16} color="#666" />
              <Text style={styles.pricingNoteText}>
                Final price based on snowfall amount and add-ons
              </Text>
            </View>
          </View>
        </View>
      </ScrollView>

      {/* Request Service FAB */}
      {!activeService && (
        <TouchableOpacity
          style={styles.fab}
          onPress={handleRequestService}
        >
          <Ionicons name="snow" size={28} color="#fff" />
          <Text style={styles.fabText}>Request Service</Text>
        </TouchableOpacity>
      )}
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
    paddingBottom: 100,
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
  activeServiceBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1a73e8',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
  },
  activeServiceIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.2)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  activeServiceInfo: {
    flex: 1,
    marginLeft: 12,
  },
  activeServiceTitle: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  activeServiceStatus: {
    color: 'rgba(255,255,255,0.8)',
    fontSize: 14,
    marginTop: 2,
  },
  weatherCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  weatherIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#e3f2fd',
    justifyContent: 'center',
    alignItems: 'center',
  },
  weatherInfo: {
    flex: 1,
    marginLeft: 16,
  },
  weatherTemp: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#333',
  },
  weatherCondition: {
    fontSize: 14,
    color: '#666',
  },
  weatherForecast: {
    alignItems: 'flex-end',
  },
  forecastLabel: {
    fontSize: 12,
    color: '#999',
  },
  forecastValue: {
    fontSize: 18,
    fontWeight: '600',
    color: '#1a73e8',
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
  sectionAction: {
    fontSize: 14,
    color: '#1a73e8',
    fontWeight: '500',
  },
  quickActions: {
    flexDirection: 'row',
    gap: 12,
  },
  quickActionCard: {
    flex: 1,
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  quickActionIcon: {
    width: 52,
    height: 52,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  quickActionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
  },
  quickActionSubtitle: {
    fontSize: 12,
    color: '#666',
    marginTop: 2,
  },
  addressCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  addressInfo: {
    flex: 1,
    marginLeft: 12,
  },
  addressLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#333',
  },
  addressText: {
    fontSize: 14,
    color: '#666',
    marginTop: 2,
  },
  addressCity: {
    fontSize: 12,
    color: '#999',
    marginTop: 2,
  },
  subscriptionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  subscriptionBadge: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#e8f5e9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  subscriptionInfo: {
    flex: 1,
    marginLeft: 12,
  },
  subscriptionPlan: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
  },
  subscriptionAddress: {
    fontSize: 12,
    color: '#666',
    marginTop: 2,
  },
  subscriptionPrice: {
    fontSize: 16,
    fontWeight: '600',
    color: '#4caf50',
  },
  pricingCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  pricingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  pricingLabel: {
    fontSize: 14,
    color: '#666',
  },
  pricingValue: {
    fontSize: 14,
    fontWeight: '600',
    color: '#333',
  },
  pricingNote: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
    gap: 6,
  },
  pricingNoteText: {
    fontSize: 12,
    color: '#666',
  },
  fab: {
    position: 'absolute',
    bottom: 24,
    left: 20,
    right: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1a73e8',
    borderRadius: 16,
    paddingVertical: 16,
    shadowColor: '#1a73e8',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
    gap: 8,
  },
  fabText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
});
