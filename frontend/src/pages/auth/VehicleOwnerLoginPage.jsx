import React from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import LoginForm from '../../components/auth/LoginForm';

export default function VehicleOwnerLoginPage() {
  const { loginWithPortal } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from?.pathname ?? '/vehicle-owner/dashboard';

  const handleAuthenticate = async ({ email, password }) => {
    const result = await loginWithPortal({ email, password, portal: 'vehicle_owner' });
    navigate(result?.redirect_to || from, { replace: true });
  };

  return (
    <LoginForm
      docTitle="MechMate | Vehicle Owner Login"
      title="Vehicle Owner Login"
      subtitle="Sign in to access your MechMate vehicle care account."
      emailPlaceholder="owner@example.com"
      forgotPasswordPath="/vehicle-owner/forgot-password"
      registerPath="/vehicle-owner/register"
      registerLabel="Don't have an account? Register as Vehicle Owner"
      formId="vehicle-owner-login-form"
      onAuthenticate={handleAuthenticate}
    />
  );
}
