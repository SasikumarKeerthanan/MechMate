import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const APPROVED_STATUSES = ['approved', 'active'];

/**
 * Protects role-restricted routes and enforces provider approval status on operational dashboards.
 */
export default function ProtectedRoute({
  allowedRoles = ['Administrator'],
  loginPath = '/admin/login',
  requireApprovedProvider = false,
}) {
  const { isAuthenticated, role, user } = useAuth();
  const location = useLocation();

  if (!isAuthenticated) {
    return <Navigate to={loginPath} state={{ from: location }} replace />;
  }

  if (allowedRoles.length > 0 && !allowedRoles.includes(role)) {
    return <Navigate to={loginPath} replace />;
  }

  if (requireApprovedProvider && role !== 'Administrator') {
    const status = String(user?.status || '').toLowerCase();
    const approvalStatus = String(user?.approval_status || '').toLowerCase();
    if (!APPROVED_STATUSES.includes(status) || !APPROVED_STATUSES.includes(approvalStatus)) {
      return <Navigate to="/provider/status" replace />;
    }
  }

  return <Outlet />;
}
