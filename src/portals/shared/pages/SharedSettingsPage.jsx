import React, { useEffect, useState } from 'react';
import { Bell, Download, Lock, Smartphone } from 'lucide-react';
import { getSharedApi } from '../../../api/shared.js';
import { useAuth } from '../../../context/AuthContext';
import { useNotification } from '../../../context/NotificationContext';
import { NOTIFICATION_TYPES } from '../../../lib/sharedCore.js';
import { useSharedRequest } from '../useSharedRequest.js';

const EMPTY_LIST = [];

export function SharedSettingsPage() {
  const { user, updatePassword } = useAuth();
  const { showToast } = useNotification();
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [savingType, setSavingType] = useState(null);
  const key = `${user?.id || ''}:${user?.role || ''}`;
  const load = () => getSharedApi().getNotificationPreferences();
  const { data: preferences, error, loading, retry } = useSharedRequest(key, load, EMPTY_LIST);
  const preferencesByType = new Map((preferences || []).map((preference) => [preference.notification_type, preference]));

  useEffect(() => {
    const handleInstallPrompt = (event) => {
      event.preventDefault();
      setDeferredPrompt(event);
    };
    window.addEventListener('beforeinstallprompt', handleInstallPrompt);
    setIsInstalled(window.matchMedia?.('(display-mode: standalone)').matches === true);
    return () => window.removeEventListener('beforeinstallprompt', handleInstallPrompt);
  }, []);

  const installPortal = async () => {
    if (!deferredPrompt) {
      showToast('Use your browser menu to install this portal on your device.', 'info');
      return;
    }
    try {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setIsInstalled(true);
        showToast('Portal installation started.');
      }
    } catch (installError) {
      showToast(installError.message || 'Unable to start installation.', 'error');
    } finally {
      setDeferredPrompt(null);
    }
  };

  const updatePreference = async (type, enabled) => {
    setSavingType(type);
    try {
      await getSharedApi().updateNotificationPreference(type, enabled);
      showToast('Notification preference updated.');
      retry();
    } catch (preferenceError) {
      showToast(preferenceError.message || 'Notification preference update failed.', 'error');
    } finally {
      setSavingType(null);
    }
  };

  const savePassword = async (event) => {
    event.preventDefault();
    if (!password || password !== confirmPassword) {
      showToast(password ? 'New passwords do not match.' : 'Enter a new password.', 'error');
      return;
    }
    setSavingPassword(true);
    try {
      await updatePassword(password);
      setPassword('');
      setConfirmPassword('');
      showToast('Password updated.');
    } catch (passwordError) {
      showToast(passwordError.message || 'Password update failed.', 'error');
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px', maxWidth: '900px' }}>
      <header className="shared-page-header"><div><h2>Account Settings</h2><p>Manage your in-app notification preferences and account security.</p></div></header>

      <section className="card">
        <div className="card-header">
          <div className="card-title"><Bell size={20} color="#10b981" /><span>Notification Preferences</span></div>
        </div>
        {loading ? <p role="status">Loading notification preferences...</p>
          : error ? <div role="alert" style={{ color: '#b91c1c' }}>{error.message} <button type="button" className="btn btn-sm btn-secondary" onClick={retry}>Retry</button></div>
            : <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {NOTIFICATION_TYPES.map((type) => {
                const preference = preferencesByType.get(type);
                if (!preference) return <p key={type} role="alert">No preference setting was returned for {type}.</p>;
                return <label key={type} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
                  <span><strong>{type.replaceAll('_', ' ')}</strong>{preference.is_locked && <small style={{ display: 'block', color: '#64748b' }}>Required by the institution</small>}</span>
                  <input
                    type="checkbox"
                    checked={preference.in_app_enabled}
                    disabled={preference.is_locked || savingType === type}
                    onChange={(event) => updatePreference(type, event.target.checked)}
                    aria-label={`${type} in-app notifications`}
                  />
                </label>;
              })}
            </div>}
      </section>

      <section className="card">
        <div className="card-header"><div className="card-title"><Lock size={20} color="#10b981" /><span>Password & Security</span></div></div>
        <form onSubmit={savePassword}>
          <div className="grid-2">
            <label className="form-label">New password<input className="form-input" type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} required /></label>
            <label className="form-label">Confirm new password<input className="form-input" type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required /></label>
          </div>
          <button type="submit" className="btn btn-primary" disabled={savingPassword}>{savingPassword ? 'Updating...' : 'Update password'}</button>
        </form>
      </section>

      <section className="card" style={{ background: '#ecfdf5', border: '1px solid #a7f3d0' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', gap: '14px', alignItems: 'center' }}>
            <Smartphone size={24} color="#10b981" />
            <div><h3>{isInstalled ? 'Portal installed on this device' : 'Install portal on this device'}</h3><p style={{ color: '#047857', fontSize: '12px' }}>Use the supported browser installation prompt.</p></div>
          </div>
          {!isInstalled && <button type="button" className="btn btn-primary" onClick={installPortal}><Download size={16} /> Install portal</button>}
        </div>
      </section>
    </div>
  );
}
