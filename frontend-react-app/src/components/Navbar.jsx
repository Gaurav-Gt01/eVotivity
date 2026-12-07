import React from 'react';

export default function Navbar({
  activePage,
  setActivePage,
  walletAddress,
  connectWallet,
  isVoter,
  isAdmin,
  onStartAuth,
  onLogout
}) {
  return (
    <nav className="navbar">
      <div className="brand" onClick={() => setActivePage(isVoter ? 'voter' : isAdmin ? 'admin' : 'home')}>
        <div className="brand-icon">E</div>
        <div className="brand-text">EvoTivity</div>
      </div>
      <div className="nav-links">
        {!isVoter && !isAdmin && (
          <>
            <button onClick={() => onStartAuth('login')} className="btn btn-primary" style={{ padding: '0.45rem 1rem', fontSize: '0.88rem' }}>
              Login
            </button>
            <button onClick={() => onStartAuth('signup')} className="btn btn-outline" style={{ padding: '0.45rem 1rem', fontSize: '0.88rem' }}>
              Sign Up
            </button>
          </>
        )}

        {isVoter && (
          <>
            <span
              className={`nav-link ${activePage === 'voter' ? 'active' : ''}`}
              onClick={() => setActivePage('voter')}
            >
              Voter Portal
            </span>
            <button onClick={connectWallet} className="btn btn-outline">
              {walletAddress ? `Wallet: ${walletAddress.substring(0, 6)}...${walletAddress.substring(walletAddress.length - 4)}` : 'Connect MetaMask'}
            </button>
            <button onClick={onLogout} className="btn btn-secondary" style={{ padding: '0.45rem 0.9rem', fontSize: '0.85rem' }}>
              Sign Out
            </button>
          </>
        )}

        {isAdmin && (
          <>
            <span
              className={`nav-link ${activePage === 'admin' ? 'active' : ''}`}
              onClick={() => setActivePage('admin')}
            >
              Admin Portal
            </span>
            <button onClick={onLogout} className="btn btn-secondary" style={{ padding: '0.45rem 0.9rem', fontSize: '0.85rem' }}>
              Sign Out
            </button>
          </>
        )}
      </div>
    </nav>
  );
}

