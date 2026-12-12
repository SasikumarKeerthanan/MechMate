import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useMechanic } from '../../context/MechanicContext';
import useDocumentTitle from '../../hooks/useDocumentTitle';
import './MechanicLayout.css';

const svgProps = {
  width: 18,
  height: 18,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.9,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': 'true',
};

const NAV_ITEMS = [
  {
    path: '/mechanic/dashboard',
    label: 'Dashboard',
    icon: (
      <svg {...svgProps}>
        <rect x="3" y="3" width="7" height="9" rx="1" />
        <rect x="14" y="3" width="7" height="5" rx="1" />
        <rect x="14" y="12" width="7" height="9" rx="1" />
        <rect x="3" y="16" width="7" height="5" rx="1" />
      </svg>
    ),
  },
  {
    path: '/mechanic/assistance-requests',
    label: 'Assistance Requests',
    icon: (
      <svg {...svgProps}>
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        <path d="M12 8v4" />
        <path d="M12 16h.01" />
      </svg>
    ),
  },
  {
    path: '/mechanic/active-jobs',
    label: 'Active Jobs',
    icon: (
      <svg {...svgProps}>
        <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
      </svg>
    ),
  },
  {
    path: '/mechanic/job-history',
    label: 'Job History & Reviews',
    icon: (
      <svg {...svgProps}>
        <path d="M9 11l3 3L22 4" />
        <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
      </svg>
    ),
  },
  {
    path: '/mechanic/profile-settings',
    label: 'My Profile & Settings',
    icon: (
      <svg {...svgProps}>
        <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
        <circle cx="12" cy="7" r="4" />
      </svg>
    ),
  },
  {
    path: '/mechanic/help-support',
    label: 'Help & Support',
    icon: (
      <svg {...svgProps}>
        <circle cx="12" cy="12" r="10" />
        <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
        <line x1="12" y1="17" x2="12.01" y2="17" />
      </svg>
    ),
  },
];

const ROUTE_TITLES = {
  '/mechanic/dashboard': 'Dashboard',
  '/mechanic/assistance-requests': 'Assistance Requests',
  '/mechanic/active-jobs': 'Active Jobs',
  '/mechanic/job-history': 'Job History & Reviews',
  '/mechanic/profile-settings': 'My Profile & Settings',
  '/mechanic/help-support': 'Help & Support',
};

function getInitials(name) {
  if (!name) return 'MC';
  const parts = String(name).trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export default function MechanicLayout() {
  const { user, logout } = useAuth();
  const {
    isDemonstrationMode,
    availability,
    notifications,
    personalProfile,
    profileAvatarUrl,
    markNotificationRead,
    markAllNotificationsRead,
  } = useMechanic();
  const location = useLocation();
  const navigate = useNavigate();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);

  const notifRef = useRef(null);
  const profileRef = useRef(null);

  const currentTitle = ROUTE_TITLES[location.pathname] || 'Mechanic Portal';
  useDocumentTitle(`MechMate | Mechanic — ${currentTitle}`);

  useEffect(() => {
    setMobileOpen(false);
    setShowNotifications(false);
    setShowProfileMenu(false);
  }, [location.pathname]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setMobileOpen(false);
        setShowNotifications(false);
        setShowProfileMenu(false);
      }
    };
    const onMouseDown = (e) => {
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setShowNotifications(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target)) {
        setShowProfileMenu(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onMouseDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onMouseDown);
    };
  }, []);

  const unreadCount = isDemonstrationMode ? notifications.filter((n) => !n.read).length : 0;
  const displayName = personalProfile?.full_name || user?.name || 'Mechanic';
  const availabilityLabel = availability === 'available'
    ? `Available${isDemonstrationMode ? ' (Demo)' : ''}`
    : availability === 'busy'
      ? `Busy${isDemonstrationMode ? ' (Demo)' : ''}`
      : availability === 'offline'
        ? `Offline${isDemonstrationMode ? ' (Demo)' : ''}`
        : 'Availability: Not Set';

  const handleLogout = async () => {
    await logout();
    navigate('/provider/login', { replace: true });
  };

  return (
    <div
      className={`mc-layout ${collapsed ? 'is-collapsed' : ''} ${mobileOpen ? 'is-mobile-open' : ''}`}
    >
      <div
        className="mc-mobile-backdrop"
        onClick={() => setMobileOpen(false)}
        aria-hidden="true"
      />

      <aside className="mc-sidebar" aria-label="Mechanic Sidebar">
        <div className="mc-brand">
          {!collapsed && (
            <div className="mc-brand-content">
              <span className="mc-brand-text">
                <span className="mc-brand-mech">Mech</span>
                <span className="mc-brand-mate">Mate</span>
              </span>
              <span className="mc-brand-badge">Mechanic</span>
            </div>
          )}
          <button
            type="button"
            className="mc-toggle-btn"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? '»' : '«'}
          </button>
        </div>

        <nav className="mc-nav" aria-label="Mechanic navigation">
          {NAV_ITEMS.map(({ path, label, icon }) => (
            <NavLink
              key={path}
              to={path}
              className={({ isActive }) =>
                `mc-nav-item ${isActive ? 'mc-nav-item--active' : ''}`
              }
              title={collapsed ? label : undefined}
            >
              <span className="mc-nav-icon">{icon}</span>
              {!collapsed && <span className="mc-nav-label">{label}</span>}
            </NavLink>
          ))}
        </nav>

        <div className="mc-sidebar-footer">
          <button
            type="button"
            className="mc-logout-btn"
            onClick={handleLogout}
            title={collapsed ? 'Logout' : undefined}
          >
            <span className="mc-nav-icon">
              <svg {...svgProps}>
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <polyline points="16 17 21 12 16 7" />
                <line x1="21" y1="12" x2="9" y2="12" />
              </svg>
            </span>
            {!collapsed && <span>Logout</span>}
          </button>
        </div>
      </aside>

      <div className="mc-main">
        <header className="mc-header">
          <div className="mc-header-left">
            <button
              type="button"
              className="mc-mobile-menu-btn"
              onClick={() => setMobileOpen((o) => !o)}
              aria-label="Open navigation menu"
              aria-expanded={mobileOpen}
            >
              <svg {...svgProps} width={20} height={20}>
                <line x1="3" y1="6" x2="21" y2="6" />
                <line x1="3" y1="12" x2="21" y2="12" />
                <line x1="3" y1="18" x2="21" y2="18" />
              </svg>
            </button>
            <h1 className="mc-page-title">{currentTitle}</h1>
          </div>

          <div className="mc-header-right">
            <span
              className={`mc-avail-pill ${availability ? `mc-avail-pill--${availability}` : ''}`}
            >
              {availabilityLabel}
            </span>

            <div className="mc-dropdown-wrap" ref={notifRef}>
              <button
                type="button"
                className="mc-icon-btn"
                onClick={() => {
                  setShowNotifications((prev) => !prev);
                  setShowProfileMenu(false);
                }}
                aria-label="Notifications"
                aria-expanded={showNotifications}
              >
                <svg {...svgProps}>
                  <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                  <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                </svg>
                {unreadCount > 0 && <span className="mc-notif-badge">{unreadCount}</span>}
              </button>

              {showNotifications && (
                <div className="mc-dropdown-menu" role="region" aria-label="Notifications">
                  <div className="mc-dropdown-head">
                    <h4>{isDemonstrationMode ? 'Notifications (Demo)' : 'Notifications'}</h4>
                    {isDemonstrationMode && unreadCount > 0 && (
                      <button
                        type="button"
                        className="mc-dropdown-action"
                        onClick={markAllNotificationsRead}
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="mc-notif-list">
                    {!isDemonstrationMode ? (
                      <div style={{ padding: '20px', textAlign: 'center', fontSize: '0.84rem', color: '#64748b' }}>
                        Real-time notifications will be integrated in Phase 18.
                      </div>
                    ) : notifications.length === 0 ? (
                      <div style={{ padding: '20px', textAlign: 'center', fontSize: '0.84rem', color: '#64748b' }}>
                        No demonstration notifications right now.
                      </div>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          className={`mc-notif-item ${!n.read ? 'unread' : ''}`}
                          onClick={() => {
                            markNotificationRead(n.id);
                            setShowNotifications(false);
                            navigate(n.link || '/mechanic/assistance-requests');
                          }}
                        >
                          <div className="mc-notif-title">{n.title}</div>
                          <div className="mc-notif-msg">{n.message}</div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="mc-dropdown-wrap" ref={profileRef}>
              <button
                type="button"
                className="mc-profile-btn"
                onClick={() => {
                  setShowProfileMenu((prev) => !prev);
                  setShowNotifications(false);
                }}
                aria-expanded={showProfileMenu}
                aria-label="Account menu"
              >
                {profileAvatarUrl ? (
                  <img
                    src={profileAvatarUrl}
                    alt=""
                    className="mc-avatar"
                    style={{ objectFit: 'cover' }}
                  />
                ) : (
                  <span className="mc-avatar">{getInitials(displayName)}</span>
                )}
                <span className="mc-user-meta">
                  <span className="mc-user-name">{displayName}</span>
                  <span className="mc-user-role">Mechanic</span>
                </span>
              </button>

              {showProfileMenu && (
                <div className="mc-dropdown-menu mc-dropdown-menu--sm" role="menu">
                  <div className="mc-dropdown-head">
                    <div>
                      <div className="mc-user-name">{displayName}</div>
                      <div className="mc-user-role">{user?.email || 'Verified Mechanic'}</div>
                    </div>
                  </div>
                  <Link
                    to="/mechanic/profile-settings"
                    className="mc-menu-item"
                    onClick={() => setShowProfileMenu(false)}
                  >
                    My Profile &amp; Settings
                  </Link>
                  <button
                    type="button"
                    className="mc-menu-item mc-menu-item--danger"
                    onClick={handleLogout}
                  >
                    Logout
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="mc-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
