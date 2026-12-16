import React, { useMemo, useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { useNotification } from '../../../context/NotificationContext';
import { formatInstitutionalDateTime } from '../../../lib/institutionalTime.js';

export function SharedNotificationsPage() {
  const {
    notifications,
    unreadCount,
    hasMoreNotifications,
    notificationError,
    notificationsLoading,
    refreshNotifications,
    loadMoreNotifications,
    markAsRead,
    markAllAsRead,
    showToast,
  } = useNotification();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const visible = useMemo(
    () => unreadOnly ? notifications.filter((item) => !item.isRead) : notifications,
    [notifications, unreadOnly]
  );
  const run = (operation) => operation().catch((error) => showToast(error.message || 'Notification update failed.', 'error'));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <header className="shared-page-header">
        <div><h2><Bell size={20} /> Notifications</h2><p>{unreadCount} unread notification{unreadCount === 1 ? '' : 's'}.</p></div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button type="button" className={`btn btn-sm ${unreadOnly ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setUnreadOnly((value) => !value)}>{unreadOnly ? 'Show all' : 'Unread only'}</button>
          <button type="button" className="btn btn-sm btn-secondary" onClick={() => run(refreshNotifications)}>Refresh</button>
          <button type="button" className="btn btn-sm btn-secondary" disabled={!unreadCount} onClick={() => run(markAllAsRead)}><CheckCheck size={14} /> Mark all read</button>
        </div>
      </header>
      {notificationError && <div role="alert" className="card" style={{ color: '#b91c1c' }}>{notificationError.message || 'Unable to load notifications.'}</div>}
      {notificationsLoading && !notifications.length ? <div role="status" className="card">Loading notifications...</div>
        : !visible.length ? <div role="status" className="card">{unreadOnly ? 'There are no unread notifications.' : 'No notifications are available.'}</div>
          : <section className="card">
            {visible.map((item) => (
              <article key={item.id} style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', borderBottom: '1px solid #f1f5f9', padding: '14px 0' }}>
                <div style={{ display: 'flex', gap: '12px', minWidth: 0 }}>
                  <Bell size={18} color={item.isRead ? '#64748b' : '#059669'} />
                  <div>
                    <strong>{item.title}</strong>
                    <p style={{ marginTop: '4px', whiteSpace: 'pre-wrap' }}>{item.message}</p>
                    <small style={{ color: '#64748b' }}>{item.type} · {formatInstitutionalDateTime(item.createdAt)} · {item.isRead ? 'Read' : 'Unread'}</small>
                  </div>
                </div>
                {!item.isRead && <button type="button" className="btn btn-sm btn-secondary" onClick={() => run(() => markAsRead(item.id))}>Mark read</button>}
              </article>
            ))}
            {hasMoreNotifications && <div style={{ textAlign: 'center', paddingTop: '14px' }}>
              <button type="button" className="btn btn-secondary" disabled={notificationsLoading} onClick={() => run(loadMoreNotifications)}>{notificationsLoading ? 'Loading...' : 'Load more'}</button>
            </div>}
          </section>}
    </div>
  );
}
