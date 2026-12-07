import React, { useState, useEffect } from 'react';

export default function Home({ authIntent, clearAuthIntent, onChooseRole }) {
  const [selectedAction, setSelectedAction] = useState(null); // 'login' | 'signup' | null

  useEffect(() => {
    if (authIntent === 'login' || authIntent === 'signup') {
      setSelectedAction(authIntent);
      if (clearAuthIntent) clearAuthIntent();
    }
  }, [authIntent, clearAuthIntent]);

  return (
    <div>
      {/* Hero Section */}
      <div style={{ textAlign: 'center', padding: '4rem 1rem 3rem 1rem', background: '#ffffff', borderBottom: '1px solid var(--border-subtle)' }}>
        <div className="badge badge-info" style={{ marginBottom: '1rem' }}>
          Ethereum Sepolia Smart Contracts + DeepFace AI + Email OTP
        </div>
        <h1 style={{ fontSize: '3rem', fontWeight: 800, marginBottom: '1.25rem', color: 'var(--text-main)' }}>
          Decentralized Multi-Election Blockchain Voting
        </h1>
        <p style={{ fontSize: '1.15rem', color: 'var(--text-muted)', maxWidth: '760px', margin: '0 auto 2.5rem auto' }}>
          A secure, transparent, and tamper-resistant digital voting platform using Factory Pattern smart contracts,
          Python DeepFace facial verification, real MetaMask Web3 wallet authentication, and Etherscan transaction audit receipts.
        </p>

        {!selectedAction ? (
          <div style={{ display: 'flex', justifyContent: 'center', gap: '1.25rem', flexWrap: 'wrap' }}>
            <button onClick={() => setSelectedAction('login')} className="btn btn-primary" style={{ padding: '0.85rem 2.4rem', fontSize: '1.05rem' }}>
              Login
            </button>
            <button onClick={() => setSelectedAction('signup')} className="btn btn-secondary" style={{ padding: '0.85rem 2.4rem', fontSize: '1.05rem' }}>
              Sign Up
            </button>
          </div>
        ) : (
          <div className="card" style={{ maxWidth: '480px', margin: '0 auto', textAlign: 'center', border: '2px solid var(--accent-primary)' }}>
            <h3 style={{ color: 'var(--text-main)', marginBottom: '0.5rem' }}>
              {selectedAction === 'login' ? 'How would you like to Log In?' : 'How would you like to Sign Up?'}
            </h3>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', marginBottom: '1.25rem' }}>
              Choose whether you are continuing as a Voter or an Administrator.
            </p>
            <div style={{ display: 'flex', justifyContent: 'center', gap: '1rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
              <button
                onClick={() => onChooseRole(selectedAction, 'voter')}
                className="btn btn-primary"
                style={{ flex: '1 1 180px', padding: '0.85rem 1.25rem' }}
              >
                {selectedAction === 'login' ? 'Login as Voter' : 'Sign Up as Voter'}
              </button>
              <button
                onClick={() => onChooseRole(selectedAction, 'admin')}
                className="btn btn-secondary"
                style={{ flex: '1 1 180px', padding: '0.85rem 1.25rem' }}
              >
                {selectedAction === 'login' ? 'Login as Admin' : 'Sign Up as Admin'}
              </button>
            </div>
            <button
              onClick={() => setSelectedAction(null)}
              className="btn btn-outline"
              style={{ fontSize: '0.82rem', padding: '0.35rem 0.9rem' }}
            >
              &larr; Back
            </button>
          </div>
        )}
      </div>

      {/* Triple Security Section */}
      <div className="container">
        <h2 style={{ textAlign: 'center', marginBottom: '2rem', fontSize: '1.8rem', color: 'var(--text-main)' }}>
          Core Security Architecture
        </h2>
        <div className="grid-3">
          <div className="card">
            <h3 style={{ marginBottom: '0.75rem', color: 'var(--text-main)' }}>1. MetaMask Wallet Auth</h3>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.95rem' }}>
              Web3 identity authentication linking unique registered Ethereum wallet addresses directly on the Sepolia testnet.
            </p>
          </div>
          <div className="card">
            <h3 style={{ marginBottom: '0.75rem', color: 'var(--text-main)' }}>2. Facial AI Verification</h3>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.95rem' }}>
              Biometric facial feature vector comparison matching live webcam snapshots against registered face embeddings stored in the database.
            </p>
          </div>
          <div className="card">
            <h3 style={{ marginBottom: '0.75rem', color: 'var(--text-main)' }}>3. Email OTP Verification</h3>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.95rem' }}>
              Time-bound 6-digit one-time passcode verification dispatched to voter email accounts prior to ballot unlock.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

