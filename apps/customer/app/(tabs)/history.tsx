import { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  RefreshControl,
  Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useServiceStore } from '../../src/store';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';

dayjs.extend(relativeTime);

interface ServiceItem {
  id: string;
  status: string;
  serviceType: string;
  createdAt: string;
  completedAt?: string;
  finalPrice?: string;
  estimatedPrice?: string;
  address: {
    streetAddress: string;
    city: string;
  };
  driver?: {
    user: {
      firstName: string;
      lastName: string;
      avatarUrl?: string;
    };
    rating: string;
  };
  rating?: {
    rating: number;
  };
}

const STATUS_COLORS: Record<string, string> = {
  requested: '#ff9800',
  driver_assigned: '#2196f3',
  en_route: '#1a73e8',
  arrived: '#4caf50',
  in_progress: '#9c27b0',
  completed: '#4caf50',
  cancelled: '#f44336',
};

export default function HistoryScreen() {
  const router = useRouter();
  const { services, fetchServices } = useServiceStore();
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<'all' | 'completed' | 'cancelled'>('all');

  useEffect(() => {
    fetchServices();
  }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchServices();
    setRefreshing(false);
  }, []);

  const filteredServices = services.filter(service => {
    if (filter === 'all') return true;
    return service.status === filter;
  });

  const renderServiceItem = ({ item }: { item: ServiceItem }) => {
    const isCompleted = item.status === 'completed';
    const isCancelled = item.status === 'cancelled';
    const price = item.finalPrice || item.estimatedPrice;

    return (
      <TouchableOpacity
        style={styles.serviceCard}
        onPress={() => router.push(`/service/${item.id}`)}
      >
        <View style={styles.serviceHeader}>
          <View style={[styles.statusBadge, { backgroundColor: STATUS_COLORS[item.status] }]}>
            <Text style={styles.statusText}>
              {item.status.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase())}
            </Text>
          </View>
          <Text style={styles.serviceDate}>
            {dayjs(item.createdAt).fromNow()}
          </Text>
        </View>

        <View style={styles.serviceContent}>
          <View style={styles.addressContainer}>
            <Ionicons name="location" size={18} color="#666" />
            <View style={styles.addressInfo}>
              <Text style={styles.addressText} numberOfLines={1}>
                {item.address.streetAddress}
              </Text>
              <Text style={styles.cityText}>{item.address.city}</Text>
            </View>
          </View>

          {item.driver && (
            <View style={styles.driverContainer}>
              <View style={styles.driverAvatar}>
                {item.driver.user.avatarUrl ? (
                  <Image
                    source={{ uri: item.driver.user.avatarUrl }}
                    style={styles.driverImage}
                  />
                ) : (
                  <Ionicons name="person" size={16} color="#666" />
                )}
              </View>
              <Text style={styles.driverName}>
                {item.driver.user.firstName} {item.driver.user.lastName}
              </Text>
            </View>
          )}
        </View>

        <View style={styles.serviceFooter}>
          <View style={styles.serviceType}>
            <Ionicons
              name={item.serviceType === 'subscription' ? 'calendar' : 'flash'}
              size={14}
              color="#666"
            />
            <Text style={styles.serviceTypeText}>
              {item.serviceType === 'subscription' ? 'Subscription' : 'On-Demand'}
            </Text>
          </View>

          {price && (
            <Text style={[styles.priceText, isCancelled && styles.priceStrikethrough]}>
              ${parseFloat(price).toFixed(2)}
            </Text>
          )}
        </View>

        {isCompleted && !item.rating && (
          <TouchableOpacity
            style={styles.rateButton}
            onPress={() => router.push(`/service/${item.id}/rate`)}
          >
            <Ionicons name="star-outline" size={16} color="#1a73e8" />
            <Text style={styles.rateButtonText}>Rate Service</Text>
          </TouchableOpacity>
        )}

        {item.rating && (
          <View style={styles.ratingDisplay}>
            {[1, 2, 3, 4, 5].map(star => (
              <Ionicons
                key={star}
                name={star <= item.rating!.rating ? 'star' : 'star-outline'}
                size={14}
                color="#ffc107"
              />
            ))}
          </View>
        )}
      </TouchableOpacity>
    );
  };

  const renderEmpty = () => (
    <View style={styles.emptyContainer}>
      <Ionicons name="time-outline" size={64} color="#ccc" />
      <Text style={styles.emptyTitle}>No Service History</Text>
      <Text style={styles.emptySubtitle}>
        Your completed services will appear here
      </Text>
    </View>
  );

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Service History</Text>
      </View>

      {/* Filter Tabs */}
      <View style={styles.filterContainer}>
        <TouchableOpacity
          style={[styles.filterTab, filter === 'all' && styles.filterTabActive]}
          onPress={() => setFilter('all')}
        >
          <Text style={[styles.filterText, filter === 'all' && styles.filterTextActive]}>
            All
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.filterTab, filter === 'completed' && styles.filterTabActive]}
          onPress={() => setFilter('completed')}
        >
          <Text style={[styles.filterText, filter === 'completed' && styles.filterTextActive]}>
            Completed
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.filterTab, filter === 'cancelled' && styles.filterTabActive]}
          onPress={() => setFilter('cancelled')}
        >
          <Text style={[styles.filterText, filter === 'cancelled' && styles.filterTextActive]}>
            Cancelled
          </Text>
        </TouchableOpacity>
      </View>

      <FlatList
        data={filteredServices}
        renderItem={renderServiceItem}
        keyExtractor={item => item.id}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
        ListEmptyComponent={renderEmpty}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  header: {
    padding: 16,
    paddingBottom: 8,
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#333',
  },
  filterContainer: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingBottom: 12,
    gap: 8,
  },
  filterTab: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: '#fff',
  },
  filterTabActive: {
    backgroundColor: '#1a73e8',
  },
  filterText: {
    fontSize: 14,
    color: '#666',
    fontWeight: '500',
  },
  filterTextActive: {
    color: '#fff',
  },
  listContent: {
    padding: 16,
    paddingTop: 0,
  },
  serviceCard: {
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
  serviceHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  statusText: {
    fontSize: 12,
    color: '#fff',
    fontWeight: '600',
  },
  serviceDate: {
    fontSize: 12,
    color: '#999',
  },
  serviceContent: {
    marginBottom: 12,
  },
  addressContainer: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  addressInfo: {
    marginLeft: 8,
    flex: 1,
  },
  addressText: {
    fontSize: 14,
    color: '#333',
    fontWeight: '500',
  },
  cityText: {
    fontSize: 12,
    color: '#666',
    marginTop: 2,
  },
  driverContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
  },
  driverAvatar: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#e0e0e0',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  driverImage: {
    width: '100%',
    height: '100%',
  },
  driverName: {
    fontSize: 12,
    color: '#666',
    marginLeft: 8,
  },
  serviceFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#f0f0f0',
  },
  serviceType: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  serviceTypeText: {
    fontSize: 12,
    color: '#666',
  },
  priceText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
  },
  priceStrikethrough: {
    textDecorationLine: 'line-through',
    color: '#999',
  },
  rateButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: '#f0f0f0',
    gap: 6,
  },
  rateButtonText: {
    fontSize: 14,
    color: '#1a73e8',
    fontWeight: '500',
  },
  ratingDisplay: {
    flexDirection: 'row',
    marginTop: 12,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#f0f0f0',
    gap: 2,
  },
  emptyContainer: {
    alignItems: 'center',
    paddingTop: 60,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#333',
    marginTop: 16,
  },
  emptySubtitle: {
    fontSize: 14,
    color: '#666',
    marginTop: 4,
  },
});
