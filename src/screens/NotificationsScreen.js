import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAuth } from '../contexts/AuthContext';
import { colors } from '../theme/colors';
import {
  subscribeToNotifications,
  markNotificationRead,
  markAllNotificationsRead,
} from '../services/notificationsCenter';

const BRAND_SURFACE = '#f0fff8';
const BRAND_SOFT = '#f0fff8';
const BRAND_SHADOW = 'rgba(13,59,36,0.35)';
const BRAND_MUTED_TEXT = '#1f6f49';

function NotificationItem({ item, onPress }) {
  return (
    <TouchableOpacity
      style={[styles.item, !item.read && styles.itemUnread]}
      onPress={() => onPress(item)}
      activeOpacity={0.8}
    >
      <View style={styles.itemIconWrapper}>
        <Ionicons
          name={item.type === 'order' ? 'cube-outline' : 'notifications-outline'}
          size={20}
          color={item.read ? colors.textMedium : colors.primary}
        />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.itemTitle, !item.read && styles.itemTitleUnread]}>
          {item.title || 'Thông báo'}
        </Text>
        {item.body ? (
          <Text style={styles.itemBody} numberOfLines={2}>
            {item.body}
          </Text>
        ) : null}
        <Text style={styles.itemTime}>
          {item.createdAt
            ? item.createdAt.toLocaleString('vi-VN', {
                hour: '2-digit',
                minute: '2-digit',
                day: '2-digit',
                month: '2-digit',
              })
            : ''}
        </Text>
      </View>
      {!item.read && <View style={styles.unreadDot} />}
    </TouchableOpacity>
  );
}

export default function NotificationsScreen() {
  const { user } = useAuth();
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user?.uid) {
      setNotifications([]);
      setLoading(false);
      return;
    }
    const unsub = subscribeToNotifications(user.uid, (items) => {
      setNotifications(items);
      setLoading(false);
    });
    return () => unsub();
  }, [user?.uid]);

  const handlePressItem = useCallback(
    (item) => {
      if (!item.read) {
        markNotificationRead(item.id, user?.uid);
      }
    },
    [user?.uid]
  );

  const handleMarkAll = useCallback(() => {
    const unreadIds = notifications.filter((n) => !n.read).map((n) => n.id);
    markAllNotificationsRead(unreadIds, user?.uid);
  }, [notifications, user?.uid]);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Thông báo</Text>
        <TouchableOpacity
          onPress={handleMarkAll}
          disabled={notifications.every((n) => n.read)}
          style={styles.markAllBtn}
        >
          <Ionicons name="checkmark-done" size={16} color={colors.primary} />
          <Text style={styles.markAllText}>Đã đọc tất cả</Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.loadingBox}>
          <ActivityIndicator color={colors.primary} />
          <Text style={styles.loadingText}>Đang tải thông báo...</Text>
        </View>
      ) : notifications.length === 0 ? (
        <View style={styles.empty}>
          <Ionicons name="notifications-off-outline" size={48} color={BRAND_SOFT} />
          <Text style={styles.emptyTitle}>Chưa có thông báo</Text>
          <Text style={styles.emptySubtitle}>Các cập nhật mới sẽ xuất hiện tại đây.</Text>
        </View>
      ) : (
        <FlatList
          data={notifications}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => <NotificationItem item={item} onPress={handlePressItem} />}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: BRAND_SURFACE,
    paddingTop: 50,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    marginBottom: 16,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: colors.textDark,
  },
  markAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  markAllText: {
    fontSize: 13,
    color: colors.primary,
    fontWeight: '600',
  },
  loadingBox: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 40,
    gap: 10,
  },
  loadingText: {
    color: colors.textMedium,
    fontSize: 14,
  },
  empty: {
    marginTop: 80,
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textDark,
  },
  emptySubtitle: {
    fontSize: 13,
    color: colors.textMedium,
  },
  item: {
    flexDirection: 'row',
    padding: 16,
    marginBottom: 12,
    backgroundColor: BRAND_SURFACE,
    borderRadius: 16,
    shadowColor: BRAND_SHADOW,
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
    gap: 12,
    alignItems: 'center',
  },
  itemUnread: {
    borderLeftWidth: 4,
    borderLeftColor: colors.primary,
  },
  itemIconWrapper: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: BRAND_SOFT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.textDark,
  },
  itemTitleUnread: {
    color: colors.primary,
  },
  itemBody: {
    fontSize: 12,
    color: colors.textMedium,
    marginTop: 4,
  },
  itemTime: {
    fontSize: 11,
    color: BRAND_MUTED_TEXT,
    marginTop: 6,
  },
  unreadDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.primary,
  },
});
