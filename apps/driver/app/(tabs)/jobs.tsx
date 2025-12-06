import { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useDriverStore } from '../../src/store';
import dayjs from 'dayjs';

export default function JobsScreen() {
  const router = useRouter();
  const { jobHistory, fetchJobHistory, availableJobs, fetchAvailableJobs, status } = useDriverStore();
  const [refreshing, setRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState<'available' | 'history'>('available');

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    await Promise.all([
      fetchAvailableJobs(),
      fetchJobHistory(),
    ]);
  };

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  }, []);

  const renderAvailableJob = ({ item }: { item: any }) => (
    <TouchableOpacity
      style={styles.jobCard}
      onPress={() => router.push(`/job/${item.id}`)}
    >
      <View style={styles.jobHeader}>
        <View style={styles.distanceBadge}>
          <Ionicons name="location" size={14} color="#4caf50" />
          <Text style={styles.distanceText}>{item.distance?.toFixed(1)} mi</Text>
        </View>
        {item.isRush && (
          <View style={styles.rushTag}>
            <Ionicons name="flash" size={12} color="#fff" />
            <Text style={styles.rushText}>RUSH</Text>
          </View>
        )}
      </View>

      <Text style={styles.jobAddress}>{item.address.streetAddress}</Text>
      <Text style={styles.jobCity}>{item.address.city}, {item.address.state}</Text>

      <View style={styles.jobFooter}>
        <View style={styles.jobDetails}>
          <Text style={styles.jobSize}>{item.address.drivewaySizeEnum?.replace(/_/g, ' ')}</Text>
          {item.includeSalting && <Text style={styles.addon}>+ Salting</Text>}
          {item.includePathClearing && <Text style={styles.addon}>+ Path</Text>}
        </View>
        <Text style={styles.jobEarnings}>
          ${parseFloat(item.driverEarnings || '0').toFixed(2)}
        </Text>
      </View>
    </TouchableOpacity>
  );

  const renderHistoryJob = ({ item }: { item: any }) => (
    <TouchableOpacity
      style={styles.historyCard}
      onPress={() => router.push(`/job/${item.id}`)}
    >
      <View style={styles.historyHeader}>
        <View style={[styles.statusBadge, { backgroundColor: item.status === 'completed' ? '#e8f5e9' : '#ffebee' }]}>
          <Text style={[styles.statusText, { color: item.status === 'completed' ? '#4caf50' : '#f44336' }]}>
            {item.status}
          </Text>
        </View>
        <Text style={styles.historyDate}>{dayjs(item.completedAt || item.createdAt).format('MMM D, h:mm A')}</Text>
      </View>

      <Text style={styles.historyAddress}>{item.address.streetAddress}</Text>

      <View style={styles.historyFooter}>
        <View style={styles.historyStats}>
          {item.rating && (
            <View style={styles.ratingBadge}>
              <Ionicons name="star" size={12} color="#ffc107" />
              <Text style={styles.ratingText}>{item.rating.rating}</Text>
            </View>
          )}
        </View>
        <Text style={styles.historyEarnings}>
          ${parseFloat(item.driverEarnings || '0').toFixed(2)}
        </Text>
      </View>
    </TouchableOpacity>
  );

  const renderEmpty = () => (
    <View style={styles.emptyContainer}>
      <Ionicons name={activeTab === 'available' ? 'snow-outline' : 'time-outline'} size={64} color="#ccc" />
      <Text style={styles.emptyTitle}>
        {activeTab === 'available' ? 'No Available Jobs' : 'No Job History'}
      </Text>
      <Text style={styles.emptySubtitle}>
        {activeTab === 'available'
          ? status === 'available' ? 'New jobs will appear here' : 'Go online to see available jobs'
          : 'Completed jobs will appear here'}
      </Text>
    </View>
  );

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Jobs</Text>
      </View>

      {/* Tabs */}
      <View style={styles.tabs}>
        <TouchableOpacity
          style={[styles.tab, activeTab === 'available' && styles.tabActive]}
          onPress={() => setActiveTab('available')}
        >
          <Text style={[styles.tabText, activeTab === 'available' && styles.tabTextActive]}>
            Available ({availableJobs.length})
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tab, activeTab === 'history' && styles.tabActive]}
          onPress={() => setActiveTab('history')}
        >
          <Text style={[styles.tabText, activeTab === 'history' && styles.tabTextActive]}>
            History
          </Text>
        </TouchableOpacity>
      </View>

      <FlatList
        data={activeTab === 'available' ? availableJobs : jobHistory}
        renderItem={activeTab === 'available' ? renderAvailableJob : renderHistoryJob}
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
  tabs: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    marginBottom: 12,
    gap: 8,
  },
  tab: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: '#fff',
    alignItems: 'center',
  },
  tabActive: {
    backgroundColor: '#4caf50',
  },
  tabText: {
    fontSize: 14,
    fontWeight: '500',
    color: '#666',
  },
  tabTextActive: {
    color: '#fff',
  },
  listContent: {
    padding: 16,
    paddingTop: 0,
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
  jobHeader: {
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
  jobAddress: {
    fontSize: 16,
    fontWeight: '500',
    color: '#333',
  },
  jobCity: {
    fontSize: 14,
    color: '#666',
    marginTop: 2,
  },
  jobFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#f0f0f0',
  },
  jobDetails: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  jobSize: {
    fontSize: 12,
    color: '#666',
    textTransform: 'capitalize',
  },
  addon: {
    fontSize: 10,
    color: '#4caf50',
    backgroundColor: '#e8f5e9',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  jobEarnings: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#4caf50',
  },
  historyCard: {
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
  historyHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
  },
  statusText: {
    fontSize: 10,
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  historyDate: {
    fontSize: 12,
    color: '#999',
  },
  historyAddress: {
    fontSize: 14,
    color: '#333',
  },
  historyFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
  },
  historyStats: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  ratingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  ratingText: {
    fontSize: 12,
    color: '#666',
  },
  historyEarnings: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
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
    textAlign: 'center',
  },
});
