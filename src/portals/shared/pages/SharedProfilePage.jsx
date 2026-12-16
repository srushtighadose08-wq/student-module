import React, { useEffect, useState } from 'react';
import { Camera, Mail, Phone, UserRound } from 'lucide-react';
import { getSharedApi } from '../../../api/shared.js';
import { useAuth } from '../../../context/AuthContext';
import { useNotification } from '../../../context/NotificationContext';
import { useSharedRequest } from '../useSharedRequest.js';

const EMPTY_PROFILE = Object.freeze({});

function roleTitle(role) {
  return ({
    ROLE_STUDENT: 'Student',
    ROLE_FACULTY: 'Faculty',
    ROLE_HOD: 'Head of Department',
    ROLE_ADMIN: 'Administrator',
  })[role] || 'Institutional account';
}

export function SharedProfilePage() {
  const { user, account, refreshStatus } = useAuth();
  const { showToast } = useNotification();
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [phone, setPhone] = useState(user?.phoneNumber || '');
  const [avatarFile, setAvatarFile] = useState(null);
  const [saving, setSaving] = useState(false);
  const [avatarSaving, setAvatarSaving] = useState(false);
  const key = `${user?.id || ''}:${user?.role || ''}`;
  const load = () => getSharedApi().getProfileSupplement(user.role, user.id);
  const { data: details, error: detailError, loading: detailsLoading, retry } = useSharedRequest(
    key,
    load,
    EMPTY_PROFILE
  );

  useEffect(() => {
    setFullName(user?.fullName || '');
    setPhone(user?.phoneNumber || '');
  }, [user?.id, user?.fullName, user?.phoneNumber]);

  const saveProfile = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      await getSharedApi().updateMyProfile({ fullName, phone });
      await refreshStatus();
      showToast('Profile updated.');
    } catch (error) {
      showToast(error.message || 'Profile update failed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const saveAvatar = async (event) => {
    event.preventDefault();
    if (!avatarFile) {
      showToast('Choose a JPEG, PNG, or WebP image.', 'error');
      return;
    }
    setAvatarSaving(true);
    try {
      await getSharedApi().uploadProfileAvatar(avatarFile);
      await refreshStatus();
      setAvatarFile(null);
      showToast('Profile photo updated.');
    } catch (error) {
      showToast(error.message || 'Profile photo update failed.', 'error');
    } finally {
      setAvatarSaving(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px', maxWidth: '900px' }}>
      <header className="shared-page-header"><div><h2><UserRound size={20} /> My Profile</h2><p>Personal information from your institutional account.</p></div></header>
      <div className="grid-2">
        <section className="card">
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '18px' }}>
            <PrivateAvatar storagePath={user?.avatarPath} name={user?.fullName} />
            <div><h3>{user?.fullName || 'Name not provided'}</h3><p style={{ color: '#64748b' }}>{roleTitle(user?.role)}</p></div>
          </div>
          <dl style={{ display: 'grid', gridTemplateColumns: 'max-content 1fr', gap: '10px 14px', fontSize: '13px' }}>
            <dt><Mail size={14} /> Email</dt><dd>{user?.email || 'Not available'}</dd>
            <dt><Phone size={14} /> Phone</dt><dd>{user?.phoneNumber || 'Not provided'}</dd>
            <dt>Department</dt><dd>{account?.department || 'Not provided'}</dd>
            {user?.role === 'ROLE_STUDENT' && <>
              <dt>Roll number</dt><dd>{details?.roll_number || 'Not provided'}</dd>
              <dt>Program</dt><dd>{details?.program ? `${details.program.code} — ${details.program.name}` : 'Not provided'}</dd>
              <dt>Admission</dt><dd>{details?.admission_type || 'Not provided'}{details?.admission_year ? ` · ${details.admission_year}` : ''}</dd>
              <dt>Entry semester</dt><dd>{details?.entry_semester ?? 'Not provided'}</dd>
            </>}
            {(user?.role === 'ROLE_FACULTY' || user?.role === 'ROLE_HOD') && <>
              <dt>Designation</dt><dd>{details?.designation || 'Not provided'}</dd>
              <dt>Employee number</dt><dd>{details?.employee_number || 'Not provided'}</dd>
              <dt>Qualification</dt><dd>{details?.qualification || 'Not provided'}</dd>
              <dt>Specialization</dt><dd>{details?.specialization || 'Not provided'}</dd>
            </>}
            <dt>Account status</dt><dd>{account?.account_status || 'Not available'}</dd>
          </dl>
          {detailsLoading && <p role="status" style={{ marginTop: '12px' }}>Loading role-specific profile information...</p>}
          {detailError && <p role="alert" style={{ color: '#b91c1c', marginTop: '12px' }}>{detailError.message} <button type="button" className="btn btn-sm btn-secondary" onClick={retry}>Retry</button></p>}
        </section>

        <section className="card">
          <div className="card-header"><div className="card-title"><UserRound size={20} color="#10b981" /><span>Personal information</span></div></div>
          <form onSubmit={saveProfile}>
            <label className="form-label">Full name<input className="form-input" required value={fullName} onChange={(event) => setFullName(event.target.value)} /></label>
            <label className="form-label">Phone number<input className="form-input" type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} /></label>
            <label className="form-label">Email<input className="form-input" value={user?.email || ''} readOnly aria-readonly="true" /></label>
            <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving...' : 'Save profile'}</button>
          </form>

          <form onSubmit={saveAvatar} style={{ borderTop: '1px solid #e2e8f0', marginTop: '20px', paddingTop: '18px' }}>
            <label className="form-label"><Camera size={14} /> Profile photo (JPEG, PNG, or WebP; up to 5 MiB)
              <input className="form-input" type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setAvatarFile(event.target.files?.[0] || null)} />
            </label>
            <button type="submit" className="btn btn-secondary" disabled={avatarSaving || !avatarFile}>{avatarSaving ? 'Uploading...' : 'Update photo'}</button>
          </form>
        </section>
      </div>
    </div>
  );
}

function PrivateAvatar({ storagePath, name }) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState(null);
  useEffect(() => {
    let active = true;
    setUrl('');
    setError(null);
    if (!storagePath) return () => { active = false; };
    getSharedApi().createSignedUrl('profile-avatars', storagePath)
      .then((signedUrl) => { if (active) setUrl(signedUrl); })
      .catch((signError) => { if (active) setError(signError); });
    return () => { active = false; };
  }, [storagePath]);
  return <div>
    <div style={{ width: '76px', height: '76px', borderRadius: '50%', background: '#ecfdf5', display: 'grid', placeItems: 'center', overflow: 'hidden', flexShrink: 0 }}>
      {url ? <img src={url} alt={`${name || 'Profile'} avatar`} onError={() => setError(new Error('The signed avatar image could not be loaded.'))} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        : <UserRound size={30} color="#059669" aria-label="Profile photo unavailable" />}
    </div>
    {error && <small role="alert" style={{ display: 'block', maxWidth: '180px', color: '#b91c1c' }}>Avatar unavailable: {error.message}</small>}
  </div>;
}
