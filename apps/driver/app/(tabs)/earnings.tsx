import { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useDriverStore } from '../../src/store';
import dayjs from 'dayjs';

export default function EarningsScreen() {
  const { earnings, fetchEarnings } = useDriverStore();
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    fetchEarnings();
  }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchEarnings();
    setRefreshing(false);
  }, []);

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        <View style={styles.header}>
          <Text style={styles.title}>Earnings</Text>
        </View>

        {/* Total Earnings Card */}
        <View style={styles.totalCard}>
          <Text style={styles.totalLabel}>Total Earnings</Text>
          <Text style={styles.totalAmount}>
            ${earnings?.totalEarnings?.toFixed(2) || '0.00'}
          </Text>
          <Text style={styles.totalJobs}>
            {earnings?.totalJobs || 0} jobs completed
          </Text>
        </View>

        {/* Weekly Stats */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>This Week</Text>
          <View style={styles.weeklyCard}>
            <View style={styles.weeklyRow}>
              <View style={styles.weeklyStat}>
                <Ionicons name="cash-outline" size={24} color="#4caf50" />
                <Text style={styles.weeklyValue}>
                  ${earnings?.weeklyEarnings?.toFixed(2) || '0.00'}
                </Text>
                <Text style={styles.weeklyLabel}>Earned</Text>
              </View>
              <View style={styles.divider} />
              <View style={styles.weeklyStat}>
                <Ionicons name="checkmark-done" size={24} color="#2196f3" />
                <Text style={styles.weeklyValue}>{earnings?.weeklyJobs || 0}</Text>
                <Text style={styles.weeklyLabel}>Jobs</Text>
              </View>
              <View style={styles.divider} />
              <View style={styles.weeklyStat}>
                <Ionicons name="star" size={24} color="#ffc107" />
                <Text style={styles.weeklyValue}>
                  {earnings?.rating?.toFixed(1) || '5.0'}
                </Text>
                <Text style={styles.weeklyLabel}>Rating</Text>
              </View>
            </View>
          </View>
        </View>

        {/* Recent Payouts */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Recent Payouts</Text>
          {earnings?.recentPayouts && earnings.recentPayouts.length > 0 ? (
            earnings.recentPayouts.map((payout: any) => (
              <View key={payout.id} style={styles.payoutCard}>
                <View style={styles.payoutInfo}>
                  <Text style={styles.payoutPeriod}>
                    {dayjs(payout.periodStart).format('MMM D')} - {dayjs(payout.periodEnd).format('MMM D')}
                  </Text>
                  <Text style={styles.payoutJobs}>{payout.jobCount} jobs</Text>
                </View>
                <View style={styles.payoutAmountContainer}>
                  <Text style={styles.payoutAmount}>
                    ${parseFloat(payout.amount).toFixed(2)}
                  </Text>
                  <View style={[styles.payoutStatus, { backgroundColor: payout.status === 'completed' ? '#e8f5e9' : '#fff3e0' }]}>
                    <Text style={[styles.payoutStatusText, { color: payout.status === 'completed' ? '#4caf50' : '#ff9800' }]}>
                      {payout.status}
                    </Text>
                  </View>
                </View>
              </View>
            ))
          ) : (
            <View style={styles.emptyPayouts}>
              <Ionicons name="wallet-outline" size={48} color="#ccc" />
              <Text style={styles.emptyText}>No payouts yet</Text>
              <Text style={styles.emptySubtext}>Complete jobs to start earning</Text>
            </View>
          )}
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
    marginBottom: 20,
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#333',
  },
  totalCard: {
    backgroundColor: '#4caf50',
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    marginBottom: 20,
  },
  totalLabel: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.8)',
  },
  totalAmount: {
    fontSize: 48,
    fontWeight: 'bold',
    color: '#fff',
    marginVertical: 8,
  },
  totalJobs: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.8)',
  },
  section: {
    marginBottom: 20,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#333',
    marginBottom: 12,
  },
  weeklyCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  weeklyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  weeklyStat: {
    flex: 1,
    alignItems: 'center',
  },
  weeklyValue: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#333',
    marginTop: 8,
  },
  weeklyLabel: {
    fontSize: 12,
    color: '#666',
    marginTop: 4,
  },
  divider: {
    width: 1,
    backgroundColor: '#e0e0e0',
    marginHorizontal: 16,
  },
  payoutCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  payoutInfo: {
    flex: 1,
  },
  payoutPeriod: {
    fontSize: 16,
    fontWeight: '500',
    color: '#333',
  },
  payoutJobs: {
    fontSize: 12,
    color: '#666',
    marginTop: 4,
  },
  payoutAmountContainer: {
    alignItems: 'flex-end',
  },
  payoutAmount: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
  },
  payoutStatus: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
    marginTop: 4,
  },
  payoutStatusText: {
    fontSize: 10,
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  emptyPayouts: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 32,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 16,
    fontWeight: '500',
    color: '#333',
    marginTop: 12,
  },
  emptySubtext: {
    fontSize: 14,
    color: '#666',
    marginTop: 4,
  },
});
