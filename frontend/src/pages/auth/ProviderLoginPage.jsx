import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import LoginForm from '../../components/auth/LoginForm';

export default function ProviderLoginPage() {
  const { loginWithPortal } = useAuth();
  const navigate = useNavigate();

  const handleAuthenticate = async ({ email, password }) => {
    const result = await loginWithPortal({ email, password, portal: 'provider' });
    if (result?.redirect_to) {
      navigate(result.redirect_to, { replace: true });
      return;
    }
    const role = result?.user?.role;
    const isApproved =
      ['approved', 'active'].includes(String(result?.user?.status || '').toLowerCase()) &&
      ['approved', 'active'].includes(String(result?.user?.approval_status || '').toLowerCase());
    if (role === 'Shop Owner' && isApproved) {
      navigate('/shop/dashboard', { replace: true });
    } else if (role === 'Service Centre Owner' && isApproved) {
      navigate('/garage/dashboard', { replace: true });
    } else if (role === 'Mechanic' && isApproved) {
      navigate('/mechanic/dashboard', { replace: true });
    } else {
      navigate('/provider/status', { replace: true });
    }
  };

  return (
    <LoginForm
      docTitle="MechMate | Provider Login"
      title="Provider Login"
      subtitle="Sign in for Spare Part Shop Owners, Service Centre Owners, and Mechanics."
      emailPlaceholder="provider@example.com"
      forgotPasswordPath="/provider/forgot-password"
      registerPath="/provider/register"
      registerLabel="New to MechMate? Register as a Provider"
      formId="provider-login-form"
      onAuthenticate={handleAuthenticate}
    />
  );
}
