import React, { useState, useEffect } from 'react';
import axios from 'axios';

export default function AdminDashboard({ elections, voters, createElection, deleteElection, updatePhase, addCandidate, approveVoter, selectElectionForResults, initialAuthMode = 'login', onAdminAuthChange, onBackHome }) {
  const [adminToken, setAdminToken] = useState(() => {
    return localStorage.getItem('evotivity_admin_token') || '';
  });
  const [adminUser, setAdminUser] = useState(() => {
    try {
      const saved = localStorage.getItem('evotivity_admin_user');
      if (saved) return JSON.parse(saved);
      const tok = localStorage.getItem('evotivity_admin_token');
      if (tok && tok.includes('.')) {
        return JSON.parse(atob(tok.split('.')[1]));
      }
    } catch (e) {}
    return null;
  });

  // 2FA Admin Login & Sign Up States
  const [authTab, setAuthTab] = useState(initialAuthMode); // 'login' | 'signup'

  useEffect(() => {
    if (initialAuthMode === 'login' || initialAuthMode === 'signup') {
      setAuthTab(initialAuthMode);
    }
  }, [initialAuthMode]);
  const [loginStep, setLoginStep] = useState(1); // 1: Email/Password, 2: 2FA OTP
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [authError, setAuthError] = useState('');
  const [authMessage, setAuthMessage] = useState('');
  const [otpCooldown, setOtpCooldown] = useState(0);

  // Admin Sign Up Request States
  const [regFullName, setRegFullName] = useState('');
  const [regUsername, setRegUsername] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regNationalId, setRegNationalId] = useState('');
  const [regOrganization, setRegOrganization] = useState('');
  const [regReason, setRegReason] = useState('');
  const [regPassword, setRegPassword] = useState('');

  useEffect(() => {
    let timer;
    if (otpCooldown > 0) {
      timer = setInterval(() => {
        setOtpCooldown((prev) => prev - 1);
      }, 1000);
    }
    return () => clearInterval(timer);
  }, [otpCooldown]);

  // Admin SMTP Email Config States
  const [smtpConfigured, setSmtpConfigured] = useState(false);
  const [smtpAppPassword, setSmtpAppPassword] = useState('');
  const [smtpSaving, setSmtpSaving] = useState(false);
  const [smtpStatusMsg, setSmtpStatusMsg] = useState('');

  // Pending Requests State
  const [pendingVoters, setPendingVoters] = useState([]);
  const [pendingCandidates, setPendingCandidates] = useState([]);
  const [pendingAdmins, setPendingAdmins] = useState([]);

  // System Database Directory State
  const [dbTab, setDbTab] = useState('voters');
  const [dbData, setDbData] = useState({
    voters: [],
    admins: [],
    candidates: [],
    elections: [],
    voterRegistrations: [],
    voteRecords: []
  });

  // Helper for datetime-local input formatting
  const toDateTimeLocal = (date) => {
    const d = new Date(date);
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 16);
  };

  // Election Creation States
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [contractAddress, setContractAddress] = useState('');
  const [startDate, setStartDate] = useState(() => toDateTimeLocal(new Date()));
  const [endDate, setEndDate] = useState(() => toDateTimeLocal(new Date(Date.now() + 7 * 86400000)));

  // Candidate Modal States
  const [selectedElectionId, setSelectedElectionId] = useState(null);
  const [candName, setCandName] = useState('');
  const [candParty, setCandParty] = useState('');
  const [candSymbolUrl, setCandSymbolUrl] = useState('');
  const [candBio, setCandBio] = useState('');
  const [showCandidateModal, setShowCandidateModal] = useState(false);

  const isSuperAdmin = adminUser?.role === 'ROLE_SUPERADMIN';

  useEffect(() => {
    if (adminToken) {
      fetchPendingRequests();
      fetchAdminEmailConfig();
      fetchDatabaseOverview();
      if (isSuperAdmin) {
        fetchPendingAdminRequests();
      }
    }
  }, [adminToken, isSuperAdmin]);

  const fetchDatabaseOverview = async () => {
    try {
      const res = await axios.get('/api/admin/database', {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      if (res.data?.success) {
        setDbData({
          voters: res.data.voters || [],
          admins: res.data.admins || [],
          candidates: res.data.candidates || [],
          elections: res.data.elections || [],
          voterRegistrations: res.data.voterRegistrations || [],
          voteRecords: res.data.voteRecords || []
        });
      }
    } catch (err) {
      console.warn("Error fetching database overview:", err.message);
    }
  };

  const fetchAdminEmailConfig = async () => {
    try {
      const res = await axios.get('/api/admin/email-config', {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      if (res.data?.success) {
        setSmtpConfigured(Boolean(res.data.configured));
      }
    } catch (err) {
      console.warn("Error fetching admin email config:", err.message);
    }
  };

  const handleSaveAdminEmailConfig = async (e) => {
    e.preventDefault();
    setSmtpSaving(true);
    setSmtpStatusMsg('');
    try {
      const res = await axios.post(
        '/api/admin/email-config',
        { smtpAppPassword },
        { headers: { Authorization: `Bearer ${adminToken}` } }
      );
      if (res.data.success) {
        setSmtpConfigured(true);
        setSmtpAppPassword('');
        setSmtpStatusMsg(res.data.message);
      }
    } catch (err) {
      setSmtpStatusMsg(err.response?.data?.message || 'Failed to verify SMTP App Password.');
    } finally {
      setSmtpSaving(false);
    }
  };

  const fetchPendingRequests = async () => {
    try {
      const res = await axios.get('/api/admin/pending', {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      if (res.data) {
        setPendingVoters(res.data.pendingVoters || []);
        setPendingCandidates(res.data.pendingCandidates || []);
      }
    } catch (err) {
      console.warn("Error fetching pending requests:", err.message);
    }
  };

  const fetchPendingAdminRequests = async () => {
    try {
      const res = await axios.get('/api/admin/admin-requests', {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      if (res.data) {
        setPendingAdmins(res.data.pendingAdmins || []);
      }
    } catch (err) {
      console.warn("Error fetching admin requests:", err.message);
    }
  };

  const handleReviewAdminRequest = async (userId, approved) => {
    try {
      const res = await axios.post(
        '/api/admin/admin-requests/review',
        { userId, approved },
        { headers: { Authorization: `Bearer ${adminToken}` } }
      );
      setPendingAdmins((prev) => prev.filter((a) => a.id !== userId));
      fetchDatabaseOverview();
      alert(res.data.message || (approved ? 'Admin approved.' : 'Admin declined.'));
    } catch (err) {
      alert(err.response?.data?.message || 'Error reviewing admin request.');
    }
  };

  const handleDeleteUser = async (targetUser) => {
    const label = targetUser.role === 'ROLE_ADMIN' ? 'admin' : 'voter';
    if (!window.confirm(`Are you sure you want to permanently delete ${label} "${targetUser.fullName}" (${targetUser.email})?`)) {
      return;
    }
    try {
      const res = await axios.delete(`/api/admin/users/${targetUser.id}`, {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      fetchDatabaseOverview();
      fetchPendingRequests();
      fetchPendingAdminRequests();
      alert(res.data?.message || 'User deleted successfully.');
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to delete user.');
    }
  };

  const handleAdminSignup = async (e) => {
    e.preventDefault();
    setAuthError('');
    setAuthMessage('');
    try {
      const res = await axios.post('/api/auth/admin/signup', {
        fullName: regFullName,
        username: regUsername,
        email: regEmail,
        nationalId: regNationalId,
        organization: regOrganization,
        reason: regReason,
        password: regPassword
      });
      if (res.data.success) {
        setAuthMessage(res.data.message);
        setRegFullName('');
        setRegUsername('');
        setRegEmail('');
        setRegNationalId('');
        setRegOrganization('');
        setRegReason('');
        setRegPassword('');
        setAuthTab('login');
      }
    } catch (err) {
      setAuthError(err.response?.data?.message || 'Failed to submit admin access request.');
    }
  };

  // Step 1: Login with Email & Password
  const handleStep1Login = async (e) => {
    if (e) e.preventDefault();
    setAuthError('');
    setOtpCooldown(30);
    try {
      const res = await axios.post('/api/auth/admin/login-step1', {
        email: adminEmail,
        password: adminPassword
      });
      if (res.data.success) {
        if (res.data.accessToken && res.data.requiresOtp === false) {
          setOtpCooldown(0);
          setAdminToken(res.data.accessToken);
          localStorage.setItem('evotivity_admin_token', res.data.accessToken);
          if (res.data.user) {
            setAdminUser(res.data.user);
            localStorage.setItem('evotivity_admin_user', JSON.stringify(res.data.user));
          }
          if (res.data.refreshToken) {
            localStorage.setItem('evotivity_admin_refresh_token', res.data.refreshToken);
          }
          if (onAdminAuthChange) {
            onAdminAuthChange(res.data.accessToken);
          }
          return;
        }
        setLoginStep(2);
        setOtpCode('');
        setAuthMessage(res.data.message || `2FA OTP sent to ${adminEmail}. Check your inbox.`);
      }
    } catch (err) {
      setOtpCooldown(0);
      setAuthError(err.response?.data?.message || 'Invalid Admin credentials.');
    }
  };

  // Step 2: Verify 2FA OTP & Get JWT Token
  const handleStep2VerifyOtp = async (e) => {
    e.preventDefault();
    setAuthError('');
    try {
      const res = await axios.post('/api/auth/admin/login-step2', {
        email: adminEmail,
        otpCode
      });
      if (res.data.success) {
        setAdminToken(res.data.accessToken);
        localStorage.setItem('evotivity_admin_token', res.data.accessToken);
        if (res.data.user) {
          setAdminUser(res.data.user);
          localStorage.setItem('evotivity_admin_user', JSON.stringify(res.data.user));
        }
        if (res.data.refreshToken) {
          localStorage.setItem('evotivity_admin_refresh_token', res.data.refreshToken);
        }
        if (onAdminAuthChange) {
          onAdminAuthChange(res.data.accessToken);
        }
      }
    } catch (err) {
      setAuthError(err.response?.data?.message || 'Invalid or expired 2FA OTP code.');
    }
  };

  const handleAdminLogout = () => {
    setAdminToken('');
    setAdminUser(null);
    setPendingAdmins([]);
    localStorage.removeItem('evotivity_admin_token');
    localStorage.removeItem('evotivity_admin_refresh_token');
    localStorage.removeItem('evotivity_admin_user');
    setLoginStep(1);
    if (onAdminAuthChange) {
      onAdminAuthChange('');
    }
  };

  const handleCreate = (e) => {
    e.preventDefault();
    createElection({
      title,
      description,
      contractAddress,
      startDate: new Date(startDate).toISOString(),
      endDate: new Date(endDate).toISOString()
    });
    setTitle('');
    setDescription('');
    setContractAddress('');
    setStartDate(toDateTimeLocal(new Date()));
    setEndDate(toDateTimeLocal(new Date(Date.now() + 7 * 86400000)));
  };

  const handleCandidateSubmit = (e) => {
    e.preventDefault();
    addCandidate({ electionId: selectedElectionId, name: candName, party: candParty, symbolUrl: candSymbolUrl, bio: candBio });
    setCandName('');
    setCandParty('');
    setCandSymbolUrl('');
    setCandBio('');
    setShowCandidateModal(false);
  };

  const handleApproveCandidate = async (candidateId) => {
    try {
      await axios.post('/api/admin/candidates/approve', { candidateId, approved: true });
      fetchPendingRequests();
      alert("Candidate request approved.");
    } catch (err) {
      alert("Approval error: " + err.message);
    }
  };

  // 🔒 ADMIN AUTHENTICATION GUARD (2FA LOGIN & SIGN UP SCREEN)
  if (!adminToken) {
    return (
      <div className="container" style={{ maxWidth: '500px', marginTop: '3rem' }}>
        <div className="card">
          <div style={{ textAlign: 'center', marginBottom: '1.25rem', position: 'relative' }}>
            {onBackHome && (
              <button type="button" onClick={onBackHome} className="btn btn-outline" style={{ position: 'absolute', left: 0, top: 0, padding: '0.25rem 0.65rem', fontSize: '0.78rem' }}>
                &larr; Back
              </button>
            )}
            <h2 style={{ color: 'var(--text-main)', fontSize: '1.6rem' }}>
              {authTab === 'signup' ? 'Request Admin Access' : 'Admin 2FA Authentication'}
            </h2>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', marginTop: '0.5rem' }}>
              {authTab === 'signup'
                ? 'Submit your basic details for Superadmin review and approval.'
                : 'Restricted Area. Login with administrator or superadmin credentials and complete 2FA.'}
            </p>
          </div>

          <div style={{ display: 'flex', borderBottom: '1px solid var(--border-subtle)', marginBottom: '1.25rem' }}>
            <button
              type="button"
              onClick={() => { setAuthTab('login'); setAuthError(''); }}
              style={{ flex: 1, padding: '0.65rem', background: 'none', border: 'none', borderBottom: authTab === 'login' ? '2px solid var(--accent-primary)' : 'none', fontWeight: 600, color: authTab === 'login' ? 'var(--accent-primary)' : 'var(--text-muted)', cursor: 'pointer' }}
            >
              Admin / Superadmin Login
            </button>
            <button
              type="button"
              onClick={() => { setAuthTab('signup'); setAuthError(''); setAuthMessage(''); }}
              style={{ flex: 1, padding: '0.65rem', background: 'none', border: 'none', borderBottom: authTab === 'signup' ? '2px solid var(--accent-primary)' : 'none', fontWeight: 600, color: authTab === 'signup' ? 'var(--accent-primary)' : 'var(--text-muted)', cursor: 'pointer' }}
            >
              Admin Sign Up
            </button>
          </div>

          {authError && (
            <div style={{ background: '#fee2e2', border: '1px solid #fecaca', color: '#dc2626', padding: '0.75rem', borderRadius: 'var(--radius-md)', marginBottom: '1rem', fontSize: '0.85rem', textAlign: 'center' }}>
              {authError}
            </div>
          )}

          {authMessage && (
            <div style={{ background: '#dcfce7', border: '1px solid #bbf7d0', color: '#059669', padding: '0.75rem', borderRadius: 'var(--radius-md)', marginBottom: '1rem', fontSize: '0.85rem', textAlign: 'center' }}>
              <div>{authMessage}</div>
            </div>
          )}

          {/* ADMIN SIGN UP FORM */}
          {authTab === 'signup' && (
            <form onSubmit={handleAdminSignup}>
              <div className="form-group">
                <label className="form-label">Full Name</label>
                <input type="text" className="form-control" value={regFullName} onChange={(e) => setRegFullName(e.target.value)} placeholder="Jane Smith" required />
              </div>
              <div className="form-group">
                <label className="form-label">Username</label>
                <input type="text" className="form-control" value={regUsername} onChange={(e) => setRegUsername(e.target.value)} placeholder="janesmith_admin" required />
              </div>
              <div className="form-group">
                <label className="form-label">Email Address</label>
                <input type="email" className="form-control" value={regEmail} onChange={(e) => setRegEmail(e.target.value)} placeholder="jane@organization.org" required />
              </div>
              <div className="form-group">
                <label className="form-label">National / Employee ID</label>
                <input type="text" className="form-control" value={regNationalId} onChange={(e) => setRegNationalId(e.target.value)} placeholder="EMP-10294" required />
              </div>
              <div className="form-group">
                <label className="form-label">Organization / Department</label>
                <input type="text" className="form-control" value={regOrganization} onChange={(e) => setRegOrganization(e.target.value)} placeholder="University Election Board" required />
              </div>
              <div className="form-group">
                <label className="form-label">Reason for Admin Access</label>
                <textarea className="form-control" rows={2} value={regReason} onChange={(e) => setRegReason(e.target.value)} placeholder="Managing department student council elections..." required />
              </div>
              <div className="form-group">
                <label className="form-label">Password</label>
                <input type="password" className="form-control" value={regPassword} onChange={(e) => setRegPassword(e.target.value)} placeholder="••••••••" required />
              </div>
              <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>
                Submit Admin Access Request
              </button>
            </form>
          )}

          {/* STEP 1: EMAIL / PASSWORD */}
          {authTab === 'login' && loginStep === 1 && (
            <form onSubmit={handleStep1Login}>
              <div className="form-group">
                <label className="form-label">Admin / Superadmin Email</label>
                <input 
                  type="email" 
                  className="form-control" 
                  value={adminEmail} 
                  onChange={(e) => setAdminEmail(e.target.value)} 
                  placeholder="admin@example.com" 
                  autoComplete="off"
                  required 
                />
              </div>
              <div className="form-group">
                <label className="form-label">Password</label>
                <input 
                  type="password" 
                  className="form-control" 
                  value={adminPassword} 
                  onChange={(e) => setAdminPassword(e.target.value)} 
                  placeholder="••••••••" 
                  autoComplete="new-password"
                  required 
                />
              </div>

              <div style={{ background: '#f1f5f9', border: '1px solid var(--border-subtle)', padding: '0.75rem', borderRadius: 'var(--radius-md)', marginBottom: '1.25rem', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                <strong>Superadmin Account (Direct Password Login):</strong><br />
                <code>superadmin@evotivity.com</code> / <code>superadmin123</code><br />
                <em style={{ fontSize: '0.75rem', color: '#64748b' }}>Admins sign in with their own email/password + 6-digit 2FA OTP sent from rskubde_b23@et.vjti.ac.in.</em>
              </div>

              <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>
                Log In
              </button>
            </form>
          )}

          {/* STEP 2: 2FA OTP VERIFICATION */}
          {authTab === 'login' && loginStep === 2 && (
            <form onSubmit={handleStep2VerifyOtp}>
              <div className="form-group">
                <label className="form-label">Enter 6-Digit 2FA OTP Code</label>
                <input 
                  type="text" 
                  className="form-control" 
                  value={otpCode} 
                  onChange={(e) => setOtpCode(e.target.value)} 
                  placeholder="123456" 
                  maxLength={6} 
                  style={{ textAlign: 'center', letterSpacing: '0.2em', fontSize: '1.2rem' }}
                  required 
                />
              </div>

              <button type="submit" className="btn btn-primary" style={{ width: '100%', marginBottom: '0.75rem' }}>
                Step 2: Verify 2FA & Access Dashboard
              </button>

              <button 
                type="button" 
                onClick={() => handleStep1Login()} 
                disabled={otpCooldown > 0} 
                className="btn btn-secondary"
                style={{ width: '100%', marginBottom: '0.75rem', fontSize: '0.85rem', opacity: otpCooldown > 0 ? 0.65 : 1, cursor: otpCooldown > 0 ? 'not-allowed' : 'pointer' }}
              >
                {otpCooldown > 0 ? `Resend 2FA OTP in ${otpCooldown}s` : 'Resend 2FA OTP'}
              </button>

              <button type="button" onClick={() => setLoginStep(1)} className="btn btn-secondary" style={{ width: '100%' }}>
                Back to Login
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  // 🔓 AUTHENTICATED ADMIN DASHBOARD
  return (
    <div className="container">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.8rem', marginBottom: '0.25rem' }}>
            {isSuperAdmin ? 'Superadmin Control Panel' : 'Admin Control Panel'}
          </h1>
          <p style={{ color: 'var(--text-muted)' }}>
            Logged in as: <strong>{adminUser?.fullName || 'Administrator'}</strong> ({adminUser?.email || adminEmail}) |{' '}
            <span className={`badge ${isSuperAdmin ? 'badge-info' : 'badge-success'}`}>
              {isSuperAdmin ? 'SUPERADMIN' : 'ADMIN'}
            </span>
          </p>
        </div>
        <button onClick={handleAdminLogout} className="btn btn-secondary" style={{ padding: '0.5rem 1rem', fontSize: '0.85rem' }}>
          Sign Out Admin
        </button>
      </div>

      {/* Superadmin-Only Admin Signup Requests Panel */}
      {isSuperAdmin && (
        <div className="card" style={{ marginBottom: '2rem', border: '2px solid var(--accent-primary)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
            <h2 style={{ fontSize: '1.35rem' }}>Admin Access Requests (Superadmin Approval)</h2>
            <button onClick={fetchPendingAdminRequests} className="btn btn-outline" style={{ padding: '0.3rem 0.75rem', fontSize: '0.8rem' }}>
              Refresh
            </button>
          </div>
          {pendingAdmins.length === 0 ? (
            <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>No pending admin access requests.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {pendingAdmins.map((applicant) => (
                <div key={applicant.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap', padding: '0.85rem', background: '#f8fafc', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)' }}>
                  <div style={{ fontSize: '0.9rem' }}>
                    <div><strong>{applicant.fullName}</strong> (@{applicant.username}) &bull; {applicant.email}</div>
                    <div style={{ color: 'var(--text-muted)', fontSize: '0.82rem', marginTop: '0.2rem' }}>
                      <strong>ID:</strong> {applicant.nationalId || 'N/A'} | <strong>Org/Dept:</strong> {applicant.organization || 'N/A'}
                    </div>
                    <div style={{ color: 'var(--text-muted)', fontSize: '0.82rem', marginTop: '0.15rem' }}>
                      <strong>Reason:</strong> {applicant.adminRequestReason || 'N/A'}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '0.5rem' }}>
                    <button onClick={() => handleReviewAdminRequest(applicant.id, true)} className="btn btn-primary" style={{ padding: '0.35rem 0.85rem', fontSize: '0.8rem' }}>
                      Approve
                    </button>
                    <button onClick={() => handleReviewAdminRequest(applicant.id, false)} className="btn btn-secondary" style={{ padding: '0.35rem 0.85rem', fontSize: '0.8rem', color: '#dc2626', borderColor: '#fca5a5' }}>
                      Decline
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Stats Summary Header */}
      <div className="grid-3" style={{ marginBottom: '2rem' }}>
        <div className="card">
          <small style={{ color: 'var(--text-dim)', textTransform: 'uppercase', fontWeight: 700 }}>Sepolia Contract</small>
          <div style={{ fontFamily: 'monospace', fontSize: '0.85rem', color: 'var(--accent-primary)', wordBreak: 'break-all', marginTop: '0.5rem' }}>
            0x71C7656EC7ab88b098defB751B7401B5f6d8976F
          </div>
        </div>
        <div className="card">
          <small style={{ color: 'var(--text-dim)', textTransform: 'uppercase', fontWeight: 700 }}>Total Elections</small>
          <div style={{ fontSize: '1.8rem', fontWeight: 800, color: 'var(--text-main)' }}>{elections.length}</div>
        </div>
        <div className="card">
          <small style={{ color: 'var(--text-dim)', textTransform: 'uppercase', fontWeight: 700 }}>Registered Voters</small>
          <div style={{ fontSize: '1.8rem', fontWeight: 800, color: 'var(--accent-emerald)' }}>{voters.length}</div>
        </div>
      </div>

      {/* Pending Approval Requests Panel */}
      <div className="card" style={{ marginBottom: '2rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
          <h2 style={{ fontSize: '1.35rem' }}>Pending Requests for Approval</h2>
          <button onClick={() => { fetchPendingRequests(); fetchDatabaseOverview(); }} className="btn btn-outline" style={{ padding: '0.3rem 0.75rem', fontSize: '0.8rem' }}>
            Refresh
          </button>
        </div>

        {pendingVoters.length === 0 && pendingCandidates.length === 0 ? (
          <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>No pending approval requests at this time.</p>
        ) : (
          <div className="grid-2">
            <div>
              <h4 style={{ marginBottom: '0.5rem', color: 'var(--text-main)' }}>Pending Voter Voting Requests ({pendingVoters.length})</h4>
              {pendingVoters.map((v) => (
                <div key={v.registrationId || `${v.id}-${v.electionId}`} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', padding: '0.65rem', borderBottom: '1px solid var(--border-subtle)' }}>
                  <div style={{ fontSize: '0.88rem' }}>
                    <div><strong>{v.fullName}</strong> ({v.email})</div>
                    <div style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>
                      Election: <strong>{v.electionTitle || `#${v.electionId}`}</strong>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '0.4rem' }}>
                    <button
                      onClick={async () => {
                        await approveVoter(v.electionId, v.userId || v.id, v.walletAddress, true, v.registrationId);
                        fetchPendingRequests();
                        fetchDatabaseOverview();
                      }}
                      className="btn btn-primary"
                      style={{ padding: '0.25rem 0.65rem', fontSize: '0.75rem' }}
                    >
                      Approve
                    </button>
                    <button
                      onClick={async () => {
                        await approveVoter(v.electionId, v.userId || v.id, v.walletAddress, false, v.registrationId);
                        fetchPendingRequests();
                        fetchDatabaseOverview();
                      }}
                      className="btn btn-secondary"
                      style={{ padding: '0.25rem 0.65rem', fontSize: '0.75rem', color: '#dc2626', borderColor: '#fca5a5' }}
                    >
                      Decline
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div>
              <h4 style={{ marginBottom: '0.5rem', color: 'var(--text-main)' }}>Pending Candidate Applications ({pendingCandidates.length})</h4>
              {pendingCandidates.map((c) => (
                <div key={c.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.5rem', borderBottom: '1px solid var(--border-subtle)' }}>
                  <div>
                    <strong>{c.name}</strong> ({c.party})
                  </div>
                  <button onClick={() => handleApproveCandidate(c.id)} className="btn btn-primary" style={{ padding: '0.25rem 0.65rem', fontSize: '0.75rem' }}>
                    Approve
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Admin Email Sender (SMTP) Config */}
      <div className="card" style={{ marginBottom: '2rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
          <h2 style={{ fontSize: '1.25rem' }}>Election OTP Email Sender ({adminUser?.email || adminEmail})</h2>
          <span className={`badge ${smtpConfigured ? 'badge-success' : 'badge-warning'}`}>
            {smtpConfigured ? 'SMTP CONFIGURED' : 'NOT CONFIGURED'}
          </span>
        </div>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem', marginBottom: '1rem' }}>
          Voter OTP emails for elections you create are sent from <strong>{adminUser?.email || adminEmail}</strong>. Enter your Gmail 16-character App Password (from Google Account &rarr; Security &rarr; App Passwords) to enable real email delivery.
        </p>
        <form onSubmit={handleSaveAdminEmailConfig} style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            type="password"
            className="form-control"
            style={{ flex: '1 1 260px' }}
            value={smtpAppPassword}
            onChange={(e) => setSmtpAppPassword(e.target.value)}
            placeholder="xxxx xxxx xxxx xxxx (Gmail App Password)"
            required
          />
          <button type="submit" disabled={smtpSaving} className="btn btn-primary">
            {smtpSaving ? 'Verifying & Saving...' : 'Verify & Save Email Password'}
          </button>
        </form>
        {smtpStatusMsg && (
          <div style={{ marginTop: '0.75rem', fontSize: '0.85rem', color: smtpConfigured ? '#047857' : '#dc2626' }}>
            {smtpStatusMsg}
          </div>
        )}
      </div>

      {/* Create New Election */}
      <div className="card" style={{ marginBottom: '2rem' }}>
        <h2 style={{ marginBottom: '1rem', fontSize: '1.35rem' }}>Create New Election</h2>
        <form onSubmit={handleCreate}>
          <div className="grid-2">
            <div className="form-group">
              <label className="form-label">Election Title</label>
              <input type="text" className="form-control" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. National Senate Election 2026" required />
            </div>
            <div className="form-group">
              <label className="form-label">Sepolia Smart Contract Address</label>
              <input type="text" className="form-control" value={contractAddress} onChange={(e) => setContractAddress(e.target.value)} placeholder="0x..." />
            </div>
          </div>
          <div className="grid-2">
            <div className="form-group">
              <label className="form-label">Voting Start Date & Time (Phase: REGISTRATION before this)</label>
              <input type="datetime-local" className="form-control" value={startDate} onChange={(e) => setStartDate(e.target.value)} required />
            </div>
            <div className="form-group">
              <label className="form-label">Voting End Date & Time (Phase: COMPLETED after this)</label>
              <input type="datetime-local" className="form-control" value={endDate} onChange={(e) => setEndDate(e.target.value)} required />
            </div>
          </div>
          <div className="form-group">
            <label className="form-label">Description & Guidelines</label>
            <textarea className="form-control" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Enter election overview..." />
          </div>
          <button type="submit" className="btn btn-primary">Create & Register Election</button>
        </form>
      </div>

      {/* Elections Table */}
      <div className="card" style={{ marginBottom: '2rem' }}>
        <h2 style={{ marginBottom: '1.25rem', fontSize: '1.35rem' }}>Manage Elections & Phase Control</h2>
        {elections.length === 0 ? (
          <p style={{ color: 'var(--text-muted)' }}>No elections registered.</p>
        ) : (
          <div style={{ width: '100%', overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.9rem' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                  <th style={{ padding: '0.75rem' }}>Title</th>
                  <th style={{ padding: '0.75rem' }}>Current Phase</th>
                  <th style={{ padding: '0.75rem' }}>Voting Schedule (Date & Time)</th>
                  <th style={{ padding: '0.75rem' }}>Contract Address</th>
                  <th style={{ padding: '0.75rem' }}>Phase Control</th>
                  <th style={{ padding: '0.75rem' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {elections.map((election) => (
                  <tr key={election.id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                    <td style={{ padding: '0.75rem' }}>
                      <strong>{election.title}</strong>
                    </td>
                    <td style={{ padding: '0.75rem' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                        <span className={`badge ${election.phase === 'VOTING' ? 'badge-success' : election.phase === 'COMPLETED' ? 'badge-info' : 'badge-warning'}`}>
                          {election.phase}
                        </span>
                        <small style={{ color: 'var(--text-dim)', fontSize: '0.72rem' }}>⏱️ Auto-sync</small>
                      </div>
                    </td>
                    <td style={{ padding: '0.75rem', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                      <div><strong>Opens:</strong> {election.startDate ? new Date(election.startDate).toLocaleString() : 'Not Set'}</div>
                      <div><strong>Closes:</strong> {election.endDate ? new Date(election.endDate).toLocaleString() : 'Not Set'}</div>
                    </td>
                    <td style={{ padding: '0.75rem', fontFamily: 'monospace', color: 'var(--accent-primary)', fontSize: '0.85rem' }}>
                      {election.contractAddress ? `${election.contractAddress.substring(0, 10)}...` : 'N/A'}
                    </td>
                    <td style={{ padding: '0.75rem' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                        <div style={{ display: 'flex', gap: '0.25rem' }}>
                          <button onClick={() => updatePhase(election.id, 'REGISTRATION')} className="btn btn-secondary" style={{ padding: '0.25rem 0.5rem', fontSize: '0.75rem' }} title="Manual override to REGISTRATION">REG</button>
                          <button onClick={() => updatePhase(election.id, 'VOTING')} className="btn btn-primary" style={{ padding: '0.25rem 0.5rem', fontSize: '0.75rem' }} title="Manual override to VOTING">VOTING</button>
                          <button onClick={() => updatePhase(election.id, 'COMPLETED')} className="btn btn-outline" style={{ padding: '0.25rem 0.5rem', fontSize: '0.75rem' }} title="Manual override to COMPLETED">DONE</button>
                        </div>
                        <small style={{ color: 'var(--text-dim)', fontSize: '0.7rem' }}>Manual Override</small>
                      </div>
                    </td>
                    <td style={{ padding: '0.75rem' }}>
                      <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                        <button 
                          onClick={() => { setSelectedElectionId(election.id); setShowCandidateModal(true); }}
                          className="btn btn-secondary" style={{ padding: '0.3rem 0.65rem', fontSize: '0.75rem' }}
                        >
                          + Candidate
                        </button>
                        <button onClick={() => selectElectionForResults(election)} className="btn btn-outline" style={{ padding: '0.3rem 0.65rem', fontSize: '0.75rem' }}>
                          Results
                        </button>
                        <button 
                          onClick={() => deleteElection && deleteElection(election.id)} 
                          className="btn btn-secondary" 
                          style={{ padding: '0.3rem 0.65rem', fontSize: '0.75rem', color: '#dc2626', borderColor: '#fca5a5' }}
                          title="Permanently delete election and related records"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Candidate Modal */}
      {showCandidateModal && (
        <div className="card" style={{ marginBottom: '2rem', border: '2px solid var(--accent-primary)' }}>
          <h3 style={{ marginBottom: '1rem' }}>Add Candidate to Election #{selectedElectionId}</h3>
          <form onSubmit={handleCandidateSubmit}>
            <div className="grid-2">
              <div className="form-group">
                <label className="form-label">Candidate Name</label>
                <input type="text" className="form-control" value={candName} onChange={(e) => setCandName(e.target.value)} required />
              </div>
              <div className="form-group">
                <label className="form-label">Political Party</label>
                <input type="text" className="form-control" value={candParty} onChange={(e) => setCandParty(e.target.value)} required />
              </div>
            </div>
            <div className="grid-2">
              <div className="form-group">
                <label className="form-label">Party Symbol Image URL</label>
                <input type="text" className="form-control" value={candSymbolUrl} onChange={(e) => setCandSymbolUrl(e.target.value)} placeholder="/images/symbol.png" />
              </div>
              <div className="form-group">
                <label className="form-label">Candidate Bio</label>
                <input type="text" className="form-control" value={candBio} onChange={(e) => setCandBio(e.target.value)} placeholder="Overview of key platform policies..." />
              </div>
            </div>
            <div style={{ display: 'flex', gap: '0.75rem' }}>
              <button type="submit" className="btn btn-primary">Add Candidate</button>
              <button type="button" onClick={() => setShowCandidateModal(false)} className="btn btn-secondary">Cancel</button>
            </div>
          </form>
        </div>
      )}

      {/* Unified System Database Directory */}
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.75rem' }}>
          <h2 style={{ fontSize: '1.35rem' }}>System Database Directory</h2>
          <button onClick={fetchDatabaseOverview} className="btn btn-outline" style={{ padding: '0.3rem 0.75rem', fontSize: '0.8rem' }}>
            Refresh Database
          </button>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.75rem', marginBottom: '1rem' }}>
          {[
            { key: 'voters', label: `Voters (${dbData.voters.length})` },
            { key: 'admins', label: `Admins (${dbData.admins.length})` },
            { key: 'candidates', label: `Candidates (${dbData.candidates.length})` },
            { key: 'elections', label: `Elections (${dbData.elections.length})` },
            { key: 'requests', label: `Vote Requests (${dbData.voterRegistrations.length})` },
            { key: 'votes', label: `Vote Records (${dbData.voteRecords.length})` }
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setDbTab(tab.key)}
              className={`btn ${dbTab === tab.key ? 'btn-primary' : 'btn-secondary'}`}
              style={{ padding: '0.35rem 0.8rem', fontSize: '0.8rem' }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div style={{ width: '100%', overflowX: 'auto' }}>
          {dbTab === 'voters' && (
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.88rem' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                  <th style={{ padding: '0.65rem' }}>ID</th>
                  <th style={{ padding: '0.65rem' }}>Full Name</th>
                  <th style={{ padding: '0.65rem' }}>Username</th>
                  <th style={{ padding: '0.65rem' }}>Email</th>
                  <th style={{ padding: '0.65rem' }}>National ID</th>
                  <th style={{ padding: '0.65rem' }}>Wallet</th>
                  <th style={{ padding: '0.65rem' }}>Face Scan</th>
                  {isSuperAdmin && <th style={{ padding: '0.65rem' }}>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {dbData.voters.length === 0 ? (
                  <tr><td colSpan={isSuperAdmin ? 8 : 7} style={{ padding: '1rem', color: 'var(--text-muted)' }}>No voters in database.</td></tr>
                ) : dbData.voters.map((v) => (
                  <tr key={v.id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                    <td style={{ padding: '0.65rem' }}>{v.id}</td>
                    <td style={{ padding: '0.65rem' }}>{v.fullName}</td>
                    <td style={{ padding: '0.65rem' }}>{v.username || 'N/A'}</td>
                    <td style={{ padding: '0.65rem' }}>{v.email}</td>
                    <td style={{ padding: '0.65rem' }}>{v.nationalId || 'N/A'}</td>
                    <td style={{ padding: '0.65rem', fontFamily: 'monospace', fontSize: '0.78rem' }}>{v.walletAddress || 'N/A'}</td>
                    <td style={{ padding: '0.65rem' }}>
                      <span className={`badge ${v.hasFaceRegistered ? 'badge-success' : 'badge-warning'}`}>
                        {v.hasFaceRegistered ? 'REGISTERED' : 'MISSING'}
                      </span>
                    </td>
                    {isSuperAdmin && (
                      <td style={{ padding: '0.65rem' }}>
                        <button
                          onClick={() => handleDeleteUser(v)}
                          className="btn btn-secondary"
                          style={{ padding: '0.25rem 0.65rem', fontSize: '0.75rem', color: '#dc2626', borderColor: '#fca5a5' }}
                        >
                          Delete
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {dbTab === 'admins' && (
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.88rem' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                  <th style={{ padding: '0.65rem' }}>ID</th>
                  <th style={{ padding: '0.65rem' }}>Full Name</th>
                  <th style={{ padding: '0.65rem' }}>Email</th>
                  <th style={{ padding: '0.65rem' }}>Role</th>
                  <th style={{ padding: '0.65rem' }}>Organization</th>
                  <th style={{ padding: '0.65rem' }}>Approval</th>
                  {isSuperAdmin && <th style={{ padding: '0.65rem' }}>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {dbData.admins.length === 0 ? (
                  <tr><td colSpan={isSuperAdmin ? 7 : 6} style={{ padding: '1rem', color: 'var(--text-muted)' }}>No admins in database.</td></tr>
                ) : dbData.admins.map((a) => (
                  <tr key={a.id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                    <td style={{ padding: '0.65rem' }}>{a.id}</td>
                    <td style={{ padding: '0.65rem' }}>{a.fullName}</td>
                    <td style={{ padding: '0.65rem' }}>{a.email}</td>
                    <td style={{ padding: '0.65rem' }}><span className="badge badge-info">{a.role}</span></td>
                    <td style={{ padding: '0.65rem' }}>{a.organization || 'System'}</td>
                    <td style={{ padding: '0.65rem' }}>
                      <span className={`badge ${a.approvalStatus === 'APPROVED' ? 'badge-success' : 'badge-warning'}`}>
                        {a.approvalStatus || (a.isApproved ? 'APPROVED' : 'PENDING')}
                      </span>
                    </td>
                    {isSuperAdmin && (
                      <td style={{ padding: '0.65rem' }}>
                        {a.role === 'ROLE_SUPERADMIN' ? (
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-dim)' }}>Protected</span>
                        ) : (
                          <button
                            onClick={() => handleDeleteUser(a)}
                            className="btn btn-secondary"
                            style={{ padding: '0.25rem 0.65rem', fontSize: '0.75rem', color: '#dc2626', borderColor: '#fca5a5' }}
                          >
                            Delete
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {dbTab === 'candidates' && (
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.88rem' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                  <th style={{ padding: '0.65rem' }}>ID</th>
                  <th style={{ padding: '0.65rem' }}>Name</th>
                  <th style={{ padding: '0.65rem' }}>Party</th>
                  <th style={{ padding: '0.65rem' }}>Election</th>
                  <th style={{ padding: '0.65rem' }}>Votes</th>
                  <th style={{ padding: '0.65rem' }}>Status</th>
                </tr>
              </thead>
              <tbody>
                {dbData.candidates.length === 0 ? (
                  <tr><td colSpan={6} style={{ padding: '1rem', color: 'var(--text-muted)' }}>No candidates in database.</td></tr>
                ) : dbData.candidates.map((c) => (
                  <tr key={c.id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                    <td style={{ padding: '0.65rem' }}>{c.id}</td>
                    <td style={{ padding: '0.65rem' }}>{c.name}</td>
                    <td style={{ padding: '0.65rem' }}>{c.party}</td>
                    <td style={{ padding: '0.65rem' }}>{c.electionTitle}</td>
                    <td style={{ padding: '0.65rem' }}><strong>{c.voteCount}</strong></td>
                    <td style={{ padding: '0.65rem' }}>
                      <span className={`badge ${c.isApproved ? 'badge-success' : 'badge-warning'}`}>
                        {c.isApproved ? 'APPROVED' : 'PENDING'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {dbTab === 'elections' && (
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.88rem' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                  <th style={{ padding: '0.65rem' }}>ID</th>
                  <th style={{ padding: '0.65rem' }}>Title</th>
                  <th style={{ padding: '0.65rem' }}>Phase</th>
                  <th style={{ padding: '0.65rem' }}>Creator Admin</th>
                  <th style={{ padding: '0.65rem' }}>Votes Cast</th>
                </tr>
              </thead>
              <tbody>
                {dbData.elections.length === 0 ? (
                  <tr><td colSpan={5} style={{ padding: '1rem', color: 'var(--text-muted)' }}>No elections in database.</td></tr>
                ) : dbData.elections.map((el) => (
                  <tr key={el.id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                    <td style={{ padding: '0.65rem' }}>{el.id}</td>
                    <td style={{ padding: '0.65rem' }}>{el.title}</td>
                    <td style={{ padding: '0.65rem' }}><span className="badge badge-info">{el.phase}</span></td>
                    <td style={{ padding: '0.65rem' }}>{el.createdByEmail || 'N/A'}</td>
                    <td style={{ padding: '0.65rem' }}>{el.totalVotesCast}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {dbTab === 'requests' && (
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.88rem' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                  <th style={{ padding: '0.65rem' }}>Voter</th>
                  <th style={{ padding: '0.65rem' }}>Email</th>
                  <th style={{ padding: '0.65rem' }}>Election</th>
                  <th style={{ padding: '0.65rem' }}>Approval Status</th>
                  <th style={{ padding: '0.65rem' }}>Has Voted</th>
                </tr>
              </thead>
              <tbody>
                {dbData.voterRegistrations.length === 0 ? (
                  <tr><td colSpan={5} style={{ padding: '1rem', color: 'var(--text-muted)' }}>No voter voting requests yet.</td></tr>
                ) : dbData.voterRegistrations.map((r) => (
                  <tr key={r.id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                    <td style={{ padding: '0.65rem' }}>{r.voterName}</td>
                    <td style={{ padding: '0.65rem' }}>{r.voterEmail}</td>
                    <td style={{ padding: '0.65rem' }}>{r.electionTitle}</td>
                    <td style={{ padding: '0.65rem' }}>
                      <span className={`badge ${r.isApproved ? 'badge-success' : 'badge-warning'}`}>
                        {r.status || (r.isApproved ? 'APPROVED' : 'PENDING')}
                      </span>
                    </td>
                    <td style={{ padding: '0.65rem' }}>{r.hasVoted ? 'Yes' : 'No'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {dbTab === 'votes' && (
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.88rem' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                  <th style={{ padding: '0.65rem' }}>Election</th>
                  <th style={{ padding: '0.65rem' }}>Candidate</th>
                  <th style={{ padding: '0.65rem' }}>Wallet</th>
                  <th style={{ padding: '0.65rem' }}>Tx Hash</th>
                  <th style={{ padding: '0.65rem' }}>Block</th>
                </tr>
              </thead>
              <tbody>
                {dbData.voteRecords.length === 0 ? (
                  <tr><td colSpan={5} style={{ padding: '1rem', color: 'var(--text-muted)' }}>No votes cast yet.</td></tr>
                ) : dbData.voteRecords.map((vr) => (
                  <tr key={vr.id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                    <td style={{ padding: '0.65rem' }}>{vr.electionTitle}</td>
                    <td style={{ padding: '0.65rem' }}>{vr.candidateName}</td>
                    <td style={{ padding: '0.65rem', fontFamily: 'monospace', fontSize: '0.78rem' }}>{vr.walletAddress}</td>
                    <td style={{ padding: '0.65rem', fontFamily: 'monospace', fontSize: '0.78rem' }}>{vr.txHash ? `${vr.txHash.substring(0, 18)}...` : 'N/A'}</td>
                    <td style={{ padding: '0.65rem' }}>{vr.blockNumber || 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}

