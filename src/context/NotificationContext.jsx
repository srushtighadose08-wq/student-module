import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { getSharedApi } from '../api/shared.js';
import { useAuth } from './AuthContext';

const NotificationContext = createContext(null);

function normalizeNotification(item) {
  return {
    ...item,
    type: item.notification_type,
    isRead: item.is_read,
    createdAt: item.created_at,
  };
}

export const NotificationProvider = ({ children }) => {
  const { user, authState } = useAuth();
  const identity = authState === 'approved' && user?.id ? user.id : null;
  const identityRef = useRef(identity);
  const [notificationState, setNotificationState] = useState({
    ownerId: null,
    notifications: [],
    unreadCount: 0,
    error: null,
    realtimeError: null,
    loading: false,
    hasMore: false,
  });
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);
  const refreshTimerRef = useRef(null);
  const refreshPromiseRef = useRef(null);

  identityRef.current = identity;

  const refreshNotifications = useCallback(() => {
    if (!identity) return Promise.resolve([]);
    if (refreshPromiseRef.current?.identity === identity) return refreshPromiseRef.current.promise;
    setNotificationState((previous) => ({
      ...previous,
      ownerId: identity,
      loading: true,
      error: null,
    }));
    const promise = (async () => {
      try {
        const api = getSharedApi();
        const [rows, count] = await Promise.all([
          api.getMyNotifications(false, 50, 0),
          api.getUnreadNotificationCount(),
        ]);
        if (identityRef.current !== identity) return [];
        const notifications = rows.map(normalizeNotification);
        setNotificationState((previous) => ({
          ...previous,
          ownerId: identity,
          notifications,
          unreadCount: count,
          error: null,
          loading: false,
          hasMore: rows.length === 50,
        }));
        return notifications;
      } catch (error) {
        if (identityRef.current === identity) {
          setNotificationState((previous) => ({
            ...previous,
            ownerId: identity,
            error,
            loading: false,
          }));
        }
        throw error;
      } finally {
        if (refreshPromiseRef.current?.promise === promise) refreshPromiseRef.current = null;
      }
    })();
    refreshPromiseRef.current = { identity, promise };
    return promise;
  }, [identity]);

  const loadMoreNotifications = useCallback(async () => {
    if (!identity || notificationState.ownerId !== identity || notificationState.loading
      || !notificationState.hasMore) return;
    const offset = notificationState.notifications.length;
    setNotificationState((previous) => ({ ...previous, loading: true, error: null }));
    try {
      const rows = await getSharedApi().getMyNotifications(false, 50, offset);
      if (identityRef.current !== identity) return;
      setNotificationState((previous) => {
        const knownIds = new Set(previous.notifications.map((item) => item.id));
        const appended = rows.map(normalizeNotification).filter((item) => !knownIds.has(item.id));
        return {
          ...previous,
          notifications: [...previous.notifications, ...appended],
          hasMore: rows.length === 50,
          loading: false,
        };
      });
    } catch (error) {
      if (identityRef.current === identity) {
        setNotificationState((previous) => ({ ...previous, error, loading: false }));
      }
      throw error;
    }
  }, [identity, notificationState.hasMore, notificationState.loading, notificationState.notifications.length, notificationState.ownerId]);

  useEffect(() => {
    setNotificationState({
      ownerId: identity,
      notifications: [],
      unreadCount: 0,
      error: null,
      realtimeError: null,
      loading: Boolean(identity),
      hasMore: false,
    });
    if (!identity) return undefined;

    let active = true;
    const api = getSharedApi();
    refreshNotifications().catch(() => {});
    const unsubscribe = api.subscribeToNotifications(
      identity,
      () => {
        if (!active) return;
        if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
        refreshTimerRef.current = setTimeout(() => {
          if (active) refreshNotifications().catch(() => {});
        }, 150);
      },
      (error) => {
        if (active && identityRef.current === identity) {
          setNotificationState((previous) => ({
            ...previous,
            ownerId: identity,
            realtimeError: error,
          }));
        }
      },
      (status) => {
        if (active && status === 'SUBSCRIBED' && identityRef.current === identity) {
          setNotificationState((previous) => ({
            ...previous,
            ownerId: identity,
            realtimeError: null,
          }));
        }
      }
    );

    return () => {
      active = false;
      unsubscribe();
      if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
      refreshTimerRef.current = null;
    };
  }, [identity, refreshNotifications]);

  useEffect(() => () => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
  }, []);

  const showToast = useCallback((message, type = 'success') => {
    setToast({ message, type });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 4000);
  }, []);

  const markAsRead = useCallback(async (id) => {
    if (!identity) throw new Error('Sign in with an approved account to update notifications.');
    await getSharedApi().markNotificationRead(id);
    if (identityRef.current !== identity) return;
    setNotificationState((previous) => {
      const wasUnread = previous.notifications.some((item) => item.id === id && !item.isRead);
      return {
        ...previous,
        notifications: previous.notifications.map((item) => item.id === id ? { ...item, isRead: true } : item),
        unreadCount: wasUnread ? Math.max(0, previous.unreadCount - 1) : previous.unreadCount,
      };
    });
  }, [identity]);

  const markAllAsRead = useCallback(async () => {
    if (!identity) throw new Error('Sign in with an approved account to update notifications.');
    await getSharedApi().markAllNotificationsRead();
    if (identityRef.current !== identity) return;
    setNotificationState((previous) => ({
      ...previous,
      notifications: previous.notifications.map((item) => ({ ...item, isRead: true })),
      unreadCount: 0,
    }));
  }, [identity]);

  const ownsState = notificationState.ownerId === identity && identity !== null;
  return (
    <NotificationContext.Provider value={{
      notifications: ownsState ? notificationState.notifications : [],
      unreadCount: ownsState ? notificationState.unreadCount : 0,
      hasMoreNotifications: ownsState && notificationState.hasMore,
      notificationError: ownsState ? notificationState.error || notificationState.realtimeError : null,
      notificationsLoading: ownsState && notificationState.loading,
      toast,
      showToast,
      markAsRead,
      markAllAsRead,
      refreshNotifications,
      loadMoreNotifications,
    }}>
      {children}
    </NotificationContext.Provider>
  );
};

export const useNotification = () => useContext(NotificationContext);
