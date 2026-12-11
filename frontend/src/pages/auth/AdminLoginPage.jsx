import React from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import LoginForm from '../../components/auth/LoginForm';

export default function AdminLoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from?.pathname ?? '/admin/dashboard';

  const handleAuthenticate = async (credentials) => {
    const result = await login(credentials);
    navigate(result?.redirect_to || from, { replace: true });
  };

  return (
    <LoginForm
      docTitle="MechMate | Admin Login"
      title="Admin Login"
      subtitle="Sign in to the MechMate administration panel."
      emailPlaceholder="admin@mechmate.lk"
      forgotPasswordPath="/forgot-password?portal=admin"
      showBackToHome={false}
      formId="admin-login-form"
      onAuthenticate={handleAuthenticate}
    />
  );
}
