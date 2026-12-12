import React, { useState, useEffect, useRef } from 'react';
import { NavLink, Link, useNavigate, useLocation, Outlet } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useVehicleOwner } from '../../context/VehicleOwnerContext';
import useDocumentTitle from '../../hooks/useDocumentTitle';
import './VehicleOwnerLayout.css';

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
    path: '/vehicle-owner/dashboard',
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
    path: '/vehicle-owner/my-vehicles',
    label: 'My Vehicles',
    icon: (
      <svg {...svgProps}>
        <path d="M5 17h14v-5l-2-5H7l-2 5v5z" />
        <circle cx="7.5" cy="17.5" r="1.5" />
        <circle cx="16.5" cy="17.5" r="1.5" />
      </svg>
    ),
  },
  {
    path: '/vehicle-owner/diagnosis',
    label: 'AI Vehicle Diagnosis',
    icon: (
      <svg {...svgProps}>
        <path d="M9 3v2" />
        <path d="M15 3v2" />
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="M7 12h2l1.5-2.5L13 14l1.5-2H17" />
      </svg>
    ),
  },
  {
    path: '/vehicle-owner/spare-parts',
    label: 'Spare Parts Finder',
    icon: (
      <svg {...svgProps}>
        <circle cx="11" cy="11" r="7" />
        <path d="m21 21-4.35-4.35" />
      </svg>
    ),
  },
  {
    path: '/vehicle-owner/service-providers',
    label: 'Find Service Providers',
    icon: (
      <svg {...svgProps}>
        <path d="M21 10c0 7-9 13-9 13S3 17 3 10a9 9 0 0 1 18 0z" />
        <circle cx="12" cy="10" r="3" />
      </svg>
    ),
  },
  {
    path: '/vehicle-owner/emergency-assistance',
    label: 'Emergency Assistance',
    emergency: true,
    icon: (
      <svg {...svgProps}>
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        <path d="M12 8v4" />
        <path d="M12 16h.01" />
      </svg>
    ),
  },
  {
    path: '/vehicle-owner/activities',
    label: 'My Activities',
    icon: (
      <svg {...svgProps}>
        <path d="M9 11l3 3L22 4" />
        <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
      </svg>
    ),
  },
  {
    path: '/vehicle-owner/messages-support',
    label: 'Messages & Support',
    icon: (
      <svg {...svgProps}>
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
      </svg>
    ),
  },
  {
    path: '/vehicle-owner/profile-settings',
    label: 'My Profile & Settings',
    icon: (
      <svg {...svgProps}>
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21v-2a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v2" />
      </svg>
    ),
  },
];

const PAGE_TITLES = {
  '/vehicle-owner/dashboard': 'Dashboard',
  '/vehicle-owner/my-vehicles': 'My Vehicles',
  '/vehicle-owner/diagnosis': 'AI Vehicle Diagnosis',
  '/vehicle-owner/spare-parts': 'Spare Parts Finder',
  '/vehicle-owner/service-providers': 'Find Service Providers',
  '/vehicle-owner/emergency-assistance': 'Emergency Assistance',
  '/vehicle-owner/activities': 'My Activities',
  '/vehicle-owner/messages-support': 'Messages & Support',
  '/vehicle-owner/profile-settings': 'My Profile & Settings',
};

export default function VehicleOwnerLayout() {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);

  const { user, logout } = useAuth();
  const { isDemonstrationMode, notifications, profilePreview, avatarUrl, markAllNotificationsRead, markNotificationRead } = useVehicleOwner();
  const navigate = useNavigate();
  const location = useLocation();

  const notifRef = useRef(null);
  const profileRef = useRef(null);

  const currentTitle = PAGE_TITLES[location.pathname] || 'Vehicle Owner Portal';
  useDocumentTitle(`MechMate | ${currentTitle}`);

  useEffect(() => {
    setMobileOpen(false);
    setShowNotifications(false);
    setShowProfileMenu(false);
  }, [location.pathname]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setShowNotifications(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target)) {
        setShowProfileMenu(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setShowNotifications(false);
        setShowProfileMenu(false);
        setMobileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const handleLogout = () => {
    logout();
    navigate('/vehicle-owner/login', { replace: true });
  };

  const unreadCount = notifications.filter((n) => !n.read).length;
  const userName = user?.name || user?.email || 'Vehicle Owner';
  const userInitial = userName.charAt(0).toUpperCase();

  return (
    <div
      className={`vo-shell ${collapsed ? 'sidebar-collapsed' : ''} ${mobileOpen ? 'mobile-open' : ''}`}
    >
      <div
        className="vo-mobile-backdrop"
        onClick={() => setMobileOpen(false)}
        aria-hidden="true"
      />

      {/* ── Sidebar ────────────────────────────────────────────────────── */}
      <aside className="vo-sidebar" aria-label="Vehicle Owner Sidebar">
        <div className="vo-brand">
          {!collapsed && (
            <div className="vo-brand-content">
              <span className="vo-brand-text">
                <span className="vo-brand-mech">Mech</span>
                <span className="vo-brand-mate">Mate</span>
              </span>
              <span className="vo-brand-badge">Owner</span>
            </div>
          )}
          <button
            type="button"
            className="vo-toggle-btn"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? '»' : '«'}
          </button>
        </div>

        <nav className="vo-nav" aria-label="Vehicle Owner navigation">
          {NAV_ITEMS.map(({ path, label, icon, emergency }) => (
            <NavLink
              key={path}
              to={path}
              className={({ isActive }) =>
                `vo-nav-item ${emergency ? 'vo-nav-item--emergency' : ''} ${isActive ? 'vo-nav-item--active' : ''}`
              }
              title={collapsed ? label : undefined}
            >
              <span className="vo-nav-icon">{icon}</span>
              {!collapsed && <span className="vo-nav-label">{label}</span>}
            </NavLink>
          ))}
        </nav>

        <div className="vo-sidebar-footer">
          <button
            type="button"
            className="vo-logout-btn"
            onClick={handleLogout}
            title={collapsed ? 'Logout' : undefined}
          >
            <span className="vo-nav-icon">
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

      {/* ── Main Content Area ──────────────────────────────────────────── */}
      <div className="vo-main">
        <header className="vo-header">
          <div className="vo-header-left">
            <button
              type="button"
              className="vo-mobile-menu-btn"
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
            <h1 className="vo-page-title">{currentTitle}</h1>
          </div>

          <div className="vo-header-right">
            {isDemonstrationMode && (
              <span className="vo-demo-pill" title="Frontend demonstration mode until Phase 06">
                Demonstration Preview
              </span>
            )}

            {/* Notification Dropdown */}
            <div className="vo-dropdown-wrap" ref={notifRef}>
              <button
                type="button"
                className="vo-icon-btn"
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
                {unreadCount > 0 && (
                  <span className="vo-notif-badge">{unreadCount}</span>
                )}
              </button>

              {showNotifications && (
                <div className="vo-dropdown-menu" role="region" aria-label="Notifications">
                  <div className="vo-dropdown-head">
                    <h4>{isDemonstrationMode ? 'Notifications (Demo)' : 'Notifications'}</h4>
                    {isDemonstrationMode && unreadCount > 0 && (
                      <button
                        type="button"
                        className="vo-dropdown-action"
                        onClick={markAllNotificationsRead}
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="vo-notif-list">
                    {!isDemonstrationMode ? (
                      <div style={{ padding: '20px', textAlign: 'center', fontSize: '0.84rem', color: '#64748b' }}>
                        Real-time notifications will be integrated in Phase 18.
                      </div>
                    ) : notifications.length === 0 ? (
                      <div style={{ padding: '20px', textAlign: 'center', fontSize: '0.84rem', color: '#64748b' }}>
                        No notifications right now.
                      </div>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          className={`vo-notif-item ${!n.read ? 'unread' : ''}`}
                          style={{ width: '100%', textAlign: 'left', border: 'none', cursor: 'pointer' }}
                          onClick={() => {
                            markNotificationRead(n.id);
                            setShowNotifications(false);
                            navigate(n.link || '/vehicle-owner/messages-support');
                          }}
                        >
                          <div className="vo-notif-title">{n.title}</div>
                          <div className="vo-notif-msg">{n.message}</div>
                          <div className="vo-notif-time">{n.time}</div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Profile Dropdown */}
            <div className="vo-dropdown-wrap" ref={profileRef}>
              <button
                type="button"
                className="vo-profile-btn"
                onClick={() => {
                  setShowProfileMenu((prev) => !prev);
                  setShowNotifications(false);
                }}
                aria-expanded={showProfileMenu}
                aria-label="Account menu"
              >
                <span className="vo-profile-avatar" style={{ overflow: 'hidden' }}>
                  {(avatarUrl || profilePreview?.avatar_url) ? (
                    <img
                      src={avatarUrl || profilePreview.avatar_url}
                      alt={`${userName} avatar`}
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  ) : (
                    userInitial
                  )}
                </span>
                <span className="vo-profile-name">{userName}</span>
              </button>

              {showProfileMenu && (
                <div className="vo-dropdown-menu vo-dropdown-menu--profile" role="menu">
                  <div style={{ padding: '12px 16px', borderBottom: '1px solid #e2e8f0', background: '#f8fafc' }}>
                    <div style={{ fontSize: '0.86rem', fontWeight: 700, color: '#0f172a' }}>{userName}</div>
                    <div style={{ fontSize: '0.76rem', color: '#64748b', wordBreak: 'break-all' }}>{user?.email}</div>
                  </div>
                  <Link
                    to="/vehicle-owner/profile-settings"
                    className="vo-profile-menu-item"
                    role="menuitem"
                  >
                    My Profile &amp; Settings
                  </Link>
                  <button
                    type="button"
                    className="vo-profile-menu-item vo-profile-menu-item--danger"
                    onClick={handleLogout}
                    role="menuitem"
                  >
                    Logout
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="vo-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
