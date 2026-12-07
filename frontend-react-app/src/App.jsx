import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import Navbar from './components/Navbar';
import Home from './pages/Home';
import AdminDashboard from './pages/AdminDashboard';
import VoterDashboard from './pages/VoterDashboard';
import VoteWizardPage from './pages/VoteWizardPage';
import ResultsPage from './pages/ResultsPage';

export default function App() {
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem('evotivity_user');
      if (!saved) return null;
      const parsed = JSON.parse(saved);
      if (!parsed?.token) {
        localStorage.removeItem('evotivity_user');
        return null;
      }
      return parsed;
    } catch (e) {
      return null;
    }
  });

  const [adminToken, setAdminToken] = useState(() => {
    return localStorage.getItem('evotivity_admin_token') || '';
  });

  const [activePage, setActivePage] = useState(() => {
    const saved = localStorage.getItem('evotivity_active_page');
    if (!saved || saved === 'undefined' || saved === 'null') return 'home';
    return saved;
  });

  const [authIntent, setAuthIntent] = useState(null); // 'login' | 'signup' | null
  const [voterAuthMode, setVoterAuthMode] = useState('login');
  const [adminAuthMode, setAdminAuthMode] = useState('login');

  const [walletAddress, setWalletAddress] = useState(() => user?.walletAddress || '');
  const [elections, setElections] = useState([]);
  const [voters, setVoters] = useState([]);
  const [selectedElection, setSelectedElection] = useState(() => {
    try {
      const saved = localStorage.getItem('evotivity_selected_election');
      return saved ? JSON.parse(saved) : null;
    } catch (e) {
      return null;
    }
  });

  const isVoter = Boolean(user && user.token && !adminToken);
  const isAdmin = Boolean(adminToken);

  const navigateTo = useCallback((page) => {
    if (isVoter && page === 'admin') {
      page = 'voter';
    } else if (isAdmin && (page === 'voter' || page === 'vote-wizard')) {
      page = 'admin';
    } else if (!isVoter && !isAdmin && (page === 'vote-wizard' || page === 'results')) {
      page = 'home';
    }
    setActivePage(page);
    localStorage.setItem('evotivity_active_page', page);
  }, [isVoter, isAdmin]);

  // Enforce role isolation on current route
  useEffect(() => {
    if (isVoter && (activePage === 'admin' || activePage === 'home')) {
      navigateTo('voter');
    } else if (isAdmin && (activePage === 'voter' || activePage === 'vote-wizard' || activePage === 'home')) {
      navigateTo('admin');
    } else if (!isVoter && !isAdmin && (activePage === 'vote-wizard' || activePage === 'results')) {
      navigateTo('home');
    }
  }, [isVoter, isAdmin, activePage, navigateTo]);

  const authHeaders = useCallback(() => {
    const tok = adminToken || user?.token;
    return tok ? { Authorization: `Bearer ${tok}` } : {};
  }, [adminToken, user]);

  const fetchElections = useCallback(async () => {
    const tok = adminToken || user?.token;
    if (!tok) {
      setElections([]);
      return;
    }
    try {
      const res = await axios.get('/api/voter/elections', {
        headers: { Authorization: `Bearer ${tok}` }
      });
      if (res.data) {
        setElections(res.data);
      }
    } catch (err) {
      console.warn("Failed to fetch elections from API:", err.message);
      setElections([]);
    }
  }, [adminToken, user]);

  const fetchVoters = useCallback(async () => {
    if (!adminToken) {
      setVoters([]);
      return;
    }
    try {
      const res = await axios.get('/api/admin/voters/all', {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      if (res.data) {
        setVoters(res.data);
      }
    } catch (err) {
      setVoters([]);
    }
  }, [adminToken]);

  useEffect(() => {
    if (!isVoter && !isAdmin) {
      setElections([]);
      setVoters([]);
      return;
    }
    fetchElections();
    if (isAdmin) fetchVoters();
    const interval = setInterval(() => {
      fetchElections();
    }, 30000);
    return () => clearInterval(interval);
  }, [isVoter, isAdmin, fetchElections, fetchVoters]);

  const connectWallet = async () => {
    try {
      const { requestMetaMaskAccount } = await import('./utils/web3Utils');
      const account = await requestMetaMaskAccount();
      setWalletAddress(account);
    } catch (err) {
      const manual = prompt(
        `${err.message}\n\nWould you like to manually input your Sepolia MetaMask wallet address for testing?`,
        walletAddress || ""
      );
      if (manual && manual.startsWith('0x')) {
        setWalletAddress(manual);
      }
    }
  };

  const createElection = async (newElec) => {
    try {
      const res = await axios.post('/api/admin/elections/create', newElec, {
        headers: authHeaders()
      });
      setElections([res.data, ...elections]);
      alert("Election created successfully!");
    } catch (err) {
      alert("Error creating election: " + (err.response?.data?.message || err.message));
    }
  };

  const updatePhase = async (id, phase) => {
    try {
      await axios.post(`/api/admin/elections/${id}/phase?phase=${phase}`, {}, {
        headers: authHeaders()
      });
      fetchElections();
    } catch (err) {
      alert("Error updating election phase: " + (err.response?.data?.message || err.message));
    }
  };

  const deleteElection = async (id) => {
    if (!window.confirm(`Are you sure you want to permanently delete Election #${id}? This will remove all associated candidates and voting records.`)) {
      return;
    }
    try {
      await axios.delete(`/api/admin/elections/${id}`, {
        headers: authHeaders()
      });
      setElections((prev) => prev.filter((e) => e.id !== id));
      if (selectedElection && selectedElection.id === id) {
        setSelectedElection(null);
        localStorage.removeItem('evotivity_selected_election');
      }
      alert("Election deleted successfully.");
    } catch (err) {
      alert("Error deleting election: " + (err.response?.data?.message || err.message));
    }
  };

  const addCandidate = async (cand) => {
    try {
      await axios.post('/api/admin/candidates/add', cand, {
        headers: authHeaders()
      });
      alert("Candidate registered successfully!");
      fetchElections();
    } catch (err) {
      alert("Error adding candidate: " + (err.response?.data?.message || err.message));
    }
  };

  const approveVoter = async (electionId, userId, wallet, approved = true, registrationId = null) => {
    try {
      await axios.post(
        '/api/admin/voters/approve',
        { electionId, userId, registrationId, walletAddress: wallet, approved },
        { headers: authHeaders() }
      );
      fetchVoters();
      alert(approved ? "Voter request approved successfully." : "Voter request declined.");
    } catch (err) {
      alert("Approval error: " + (err.response?.data?.message || err.message));
    }
  };

  const loginVoter = (userObj) => {
    if (userObj) {
      // Clear any admin session so voter & admin portals stay strictly isolated
      setAdminToken('');
      localStorage.removeItem('evotivity_admin_token');
      localStorage.removeItem('evotivity_admin_refresh_token');
      localStorage.removeItem('evotivity_admin_user');
      setUser(userObj);
      localStorage.setItem('evotivity_user', JSON.stringify(userObj));
      if (userObj.walletAddress) setWalletAddress(userObj.walletAddress);
      setActivePage('voter');
      localStorage.setItem('evotivity_active_page', 'voter');
    } else {
      setUser(null);
      setElections([]);
      setSelectedElection(null);
      localStorage.removeItem('evotivity_user');
      localStorage.removeItem('evotivity_selected_election');
      setActivePage('home');
      localStorage.setItem('evotivity_active_page', 'home');
    }
  };

  const handleAdminAuthChange = (token) => {
    if (token) {
      // Clear any voter session so admin cannot access voter portal
      setUser(null);
      localStorage.removeItem('evotivity_user');
      setAdminToken(token);
      setActivePage('admin');
      localStorage.setItem('evotivity_active_page', 'admin');
    } else {
      setAdminToken('');
      setElections([]);
      setVoters([]);
      setSelectedElection(null);
      localStorage.removeItem('evotivity_selected_election');
      setActivePage('home');
      localStorage.setItem('evotivity_active_page', 'home');
    }
  };

  const handleGlobalLogout = () => {
    if (isAdmin) {
      localStorage.removeItem('evotivity_admin_token');
      localStorage.removeItem('evotivity_admin_refresh_token');
      localStorage.removeItem('evotivity_admin_user');
      handleAdminAuthChange('');
    }
    if (isVoter) {
      loginVoter(null);
    }
  };

  const handleStartAuth = (intent) => {
    setAuthIntent(intent);
    navigateTo('home');
  };

  const handleChooseRole = (action, role) => {
    if (role === 'voter') {
      setVoterAuthMode(action);
      setActivePage('voter');
      localStorage.setItem('evotivity_active_page', 'voter');
    } else {
      setAdminAuthMode(action);
      setActivePage('admin');
      localStorage.setItem('evotivity_active_page', 'admin');
    }
  };

  const selectElectionForVoting = (election) => {
    setSelectedElection(election);
    localStorage.setItem('evotivity_selected_election', JSON.stringify(election));
    navigateTo('vote-wizard');
  };

  const selectElectionForResults = (election) => {
    setSelectedElection(election);
    localStorage.setItem('evotivity_selected_election', JSON.stringify(election));
    navigateTo('results');
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', background: 'var(--bg-primary)' }}>
      <Navbar
        activePage={activePage}
        setActivePage={navigateTo}
        walletAddress={walletAddress}
        connectWallet={connectWallet}
        isVoter={isVoter}
        isAdmin={isAdmin}
        onStartAuth={handleStartAuth}
        onLogout={handleGlobalLogout}
      />

      <div style={{ flex: 1 }}>
        {activePage === 'home' && !isVoter && !isAdmin && (
          <Home
            authIntent={authIntent}
            clearAuthIntent={() => setAuthIntent(null)}
            onChooseRole={handleChooseRole}
          />
        )}
        {activePage === 'admin' && !isVoter && (
          <AdminDashboard
            elections={elections}
            voters={voters}
            createElection={createElection}
            deleteElection={deleteElection}
            updatePhase={updatePhase}
            addCandidate={addCandidate}
            approveVoter={approveVoter}
            selectElectionForResults={selectElectionForResults}
            initialAuthMode={adminAuthMode}
            onAdminAuthChange={handleAdminAuthChange}
            onBackHome={() => navigateTo('home')}
          />
        )}
        {activePage === 'voter' && !isAdmin && (
          <VoterDashboard
            elections={elections}
            user={user}
            loginVoter={loginVoter}
            selectElectionForVoting={selectElectionForVoting}
            selectElectionForResults={selectElectionForResults}
            initialAuthMode={voterAuthMode}
            onBackHome={() => navigateTo('home')}
          />
        )}
        {activePage === 'vote-wizard' && isVoter && selectedElection && (
          <VoteWizardPage
            election={selectedElection}
            walletAddress={walletAddress}
            connectWallet={connectWallet}
            selectElectionForResults={selectElectionForResults}
            user={user}
            onBackToVoterPortal={() => navigateTo('voter')}
          />
        )}
        {activePage === 'results' && (isVoter || isAdmin) && selectedElection && (
          <ResultsPage election={selectedElection} authToken={adminToken || user?.token} />
        )}
      </div>

      <footer style={{ textAlign: 'center', padding: '2rem 1rem', marginTop: '3rem', borderTop: '1px solid var(--border-subtle)', background: '#ffffff', color: 'var(--text-dim)', fontSize: '0.85rem' }}>
        <p>EvoTivity / eVoteVerity &copy; 2026. All rights reserved.</p>
      </footer>
    </div>
  );
}


