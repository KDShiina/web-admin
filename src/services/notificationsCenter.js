import {
  arrayUnion,
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  updateDoc,
} from 'firebase/firestore';
import db from './firestore';

const NOTIFICATIONS_COLLECTION = 'notifications';

export function subscribeToNotifications(uid, callback) {
  if (!uid) {
    callback([]);
    return () => {};
  }

  const q = query(collection(db, NOTIFICATIONS_COLLECTION), orderBy('createdAt', 'desc'));

  return onSnapshot(q, (snapshot) => {
    const items = snapshot.docs.map((docSnap) => {
      const data = docSnap.data() || {};
      const readBy = data.readBy || [];
      const createdAt = data.createdAt?.toDate ? data.createdAt.toDate() : null;
      return {
        id: docSnap.id,
        title: data.title || 'Thông báo',
        body: data.body || '',
        type: data.type || 'general',
        orderId: data.orderId || null,
        createdAt,
        read: readBy.includes(uid),
      };
    });
    callback(items);
  });
}

export async function markNotificationRead(notificationId, uid) {
  if (!notificationId || !uid) return;
  const ref = doc(db, NOTIFICATIONS_COLLECTION, notificationId);
  await updateDoc(ref, {
    readBy: arrayUnion(uid),
  });
}

export async function markAllNotificationsRead(notificationIds, uid) {
  if (!uid || !Array.isArray(notificationIds) || notificationIds.length === 0) return;
  await Promise.all(notificationIds.map((id) => markNotificationRead(id, uid)));
}
