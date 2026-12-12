import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  EmailAuthProvider,
  reauthenticateWithCredential,
  updatePassword,
  onIdTokenChanged,
  signOut,
} from 'firebase/auth';
import { auth } from '../firebase';
import { authApi } from '../api/services';

const AuthContext = createContext(null);

function readStoredUser() {
  try {
    const stored =
      localStorage.getItem('mechmate_user') ||
      localStorage.getItem('mechmate_admin');
    return stored ? JSON.parse(stored) : null;
  } catch {
    return null;
  }
}

export function getFirebaseErrorMessage(err) {
  const code = err?.code || '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password. Please check your credentials and try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email address already exists.';
    case 'auth/weak-password':
      return 'Password should be at least 8 characters long.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/too-many-requests':
      return 'Too many requests. Please wait a few moments before trying again.';
    case 'auth/expired-action-code':
      return 'This action link has expired. Please request a new one.';
    case 'auth/invalid-action-code':
      return 'This action link is invalid or has already been used.';
    case 'auth/requires-recent-login':
      return 'For your security, please sign out and sign in again before changing your password.';
    case 'auth/network-request-failed':
      return 'Network error while contacting authentication service. Please check your connection.';
    default:
      return err?.response?.data?.message || 'Authentication failed. Please try again.';
  }
}

async function createOrReconcileFirebaseUser(email, password) {
  const normalizedEmail = email.trim();
  try {
    const credential = await createUserWithEmailAndPassword(auth, normalizedEmail, password);
    return credential.user;
  } catch (err) {
    if (err?.code === 'auth/email-already-in-use') {
      const retryCredential = await signInWithEmailAndPassword(auth, normalizedEmail, password);
      return retryCredential.user;
    }
    throw err;
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(readStoredUser);

  const persistSession = useCallback((token, userData) => {
    localStorage.setItem('mechmate_token', token);
    localStorage.setItem('mechmate_user', JSON.stringify(userData));
    if (userData?.role === 'Administrator') {
      localStorage.setItem('mechmate_admin_token', token);
      localStorage.setItem('mechmate_admin', JSON.stringify(userData));
    }
    setUser(userData);
  }, []);

  const clearSession = useCallback(() => {
    localStorage.removeItem('mechmate_token');
    localStorage.removeItem('mechmate_user');
    localStorage.removeItem('mechmate_admin_token');
    localStorage.removeItem('mechmate_admin');
    setUser(null);
  }, []);

  useEffect(() => {
    const unsubscribe = onIdTokenChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        try {
          const freshToken = await firebaseUser.getIdToken();
          localStorage.setItem('mechmate_token', freshToken);
          if (user?.role === 'Administrator') {
            localStorage.setItem('mechmate_admin_token', freshToken);
          }
        } catch {
          // Ignore transient token refresh failures
        }
      }
    });
    return () => unsubscribe();
  }, [user?.role]);

  useEffect(() => {
    const storedToken =
      localStorage.getItem('mechmate_token') ||
      localStorage.getItem('mechmate_admin_token');
    if (!storedToken) return;

    authApi.me()
      .then(({ data }) => {
        if (data?.success && data?.user) {
          persistSession(storedToken, data.user);
        }
      })
      .catch((err) => {
        if (err?.response?.status === 401 || err?.response?.status === 403) {
          signOut(auth).catch(() => {});
          clearSession();
        }
      });
  }, [clearSession, persistSession]);

  const loginWithPortal = useCallback(
    async ({ email, password, portal = 'any' }) => {
      try {
        const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
        const idToken = await credential.user.getIdToken(true);

        const response =
          portal === 'admin'
            ? await authApi.adminLogin({ idToken })
            : await authApi.login({ idToken, portal });

        const data = response.data;
        const resolvedUser = data.user || data.admin;
        persistSession(data.token || idToken, resolvedUser);
        return {
          ...data,
          user: resolvedUser,
        };
      } catch (err) {
        await signOut(auth).catch(() => {});
        const friendly = new Error(getFirebaseErrorMessage(err));
        friendly.response = err?.response;
        throw friendly;
      }
    },
    [persistSession],
  );

  const login = useCallback(
    (credentials) => loginWithPortal({ ...credentials, portal: 'admin' }),
    [loginWithPortal],
  );

  const registerVehicleOwner = useCallback(
    async ({ email, password, name, phone, city, accepted_terms }) => {
      try {
        const firebaseUser = await createOrReconcileFirebaseUser(email, password);
        const idToken = await firebaseUser.getIdToken();
        const { data } = await authApi.registerVehicleOwner({
          idToken,
          name,
          phone,
          city,
          accepted_terms,
        });

        let verificationRequested = false;
        try {
          await sendEmailVerification(firebaseUser, {
            url: `${window.location.origin}/auth/action`,
          });
          verificationRequested = true;
        } catch {
          // User can resend from /verify-email
        }

        persistSession(data.token || idToken, {
          ...data.user,
          email_verified: Boolean(firebaseUser.emailVerified),
          email_verification_status: firebaseUser.emailVerified ? 'verified' : 'pending',
        });

        return { ...data, verificationRequested };
      } catch (err) {
        await signOut(auth).catch(() => {});
        const friendly = new Error(getFirebaseErrorMessage(err));
        friendly.response = err?.response;
        throw friendly;
      }
    },
    [persistSession],
  );

  const registerProvider = useCallback(
    async ({ email, password, ...providerData }) => {
      try {
        const firebaseUser = await createOrReconcileFirebaseUser(email, password);
        const idToken = await firebaseUser.getIdToken();
        const { data } = await authApi.registerProvider({
          idToken,
          ...providerData,
        });

        let verificationRequested = false;
        try {
          await sendEmailVerification(firebaseUser, {
            url: `${window.location.origin}/auth/action`,
          });
          verificationRequested = true;
        } catch {
          // Provider can resend from /verify-email
        }

        // Persist restricted onboarding session so provider can verify email & submit documents
        persistSession(idToken, {
          ...data.user,
          email_verified: Boolean(firebaseUser.emailVerified),
          email_verification_status: firebaseUser.emailVerified ? 'verified' : 'pending',
        });

        return { ...data, verificationRequested };
      } catch (err) {
        await signOut(auth).catch(() => {});
        const friendly = new Error(getFirebaseErrorMessage(err));
        friendly.response = err?.response;
        throw friendly;
      }
    },
    [persistSession],
  );

  const resendVerificationEmail = useCallback(async () => {
    const firebaseUser = auth.currentUser;
    if (!firebaseUser) {
      throw new Error('Please sign in again to request a verification email.');
    }
    try {
      await sendEmailVerification(firebaseUser, {
        url: `${window.location.origin}/auth/action`,
      });
    } catch (err) {
      throw new Error(getFirebaseErrorMessage(err));
    }
  }, []);

  const refreshAndSyncEmailVerification = useCallback(async () => {
    const firebaseUser = auth.currentUser;
    if (!firebaseUser) {
      throw new Error('Session expired. Please sign in again to check verification status.');
    }

    await firebaseUser.reload();
    const freshToken = await firebaseUser.getIdToken(true);
    const { data } = await authApi.syncEmailVerification(freshToken);

    if (data?.user) {
      persistSession(freshToken, data.user);
    }

    return data;
  }, [persistSession]);

  const logout = useCallback(() => {
    signOut(auth).catch(() => {});
    clearSession();
  }, [clearSession]);

  const changePassword = useCallback(async (currentPassword, newPassword) => {
    const firebaseUser = auth.currentUser;
    if (!firebaseUser || !firebaseUser.email) {
      throw new Error('Your authentication session has expired. Please sign in again.');
    }

    const usesPasswordProvider = (firebaseUser.providerData || []).some(
      (p) => p?.providerId === 'password'
    );
    if (!usesPasswordProvider) {
      throw new Error('Password changes are only supported for email and password accounts.');
    }

    const initialUid = firebaseUser.uid;
    try {
      const credential = EmailAuthProvider.credential(firebaseUser.email, currentPassword);
      await reauthenticateWithCredential(firebaseUser, credential);
      if (auth.currentUser?.uid !== initialUid) {
        throw new Error('Active account changed during password verification. Please try again.');
      }
      await updatePassword(firebaseUser, newPassword);
    } catch (err) {
      if (err?.code === 'auth/wrong-password' || err?.code === 'auth/invalid-credential') {
        throw new Error('Current password is incorrect. Please try again.');
      }
      if (err?.message?.startsWith('Active account changed')) {
        throw err;
      }
      throw new Error(getFirebaseErrorMessage(err));
    }

    try {
      const freshToken = await firebaseUser.getIdToken(true);
      localStorage.setItem('mechmate_token', freshToken);
      return { passwordUpdated: true, tokenRefreshed: true };
    } catch {
      return {
        passwordUpdated: true,
        tokenRefreshed: false,
        warning:
          'Your password was updated, but refreshing your session token failed. Please sign in again with your new password.',
      };
    }
  }, []);

  const syncDisplayProfile = useCallback((profileData) => {
    if (!profileData || typeof profileData !== 'object') return;
    setUser((prev) => {
      if (!prev) return prev;
      const next = {
        ...prev,
        name: typeof profileData.name === 'string' && profileData.name.trim() ? profileData.name.trim() : prev.name,
        phone: profileData.phone !== undefined ? profileData.phone : prev.phone,
        city: profileData.city !== undefined ? profileData.city : prev.city,
        district: profileData.district !== undefined ? profileData.district : prev.district,
        address: profileData.address !== undefined ? profileData.address : prev.address,
        postal_code: profileData.postal_code !== undefined ? profileData.postal_code : prev.postal_code,
      };
      localStorage.setItem('mechmate_user', JSON.stringify(next));
      return next;
    });
  }, []);

  const refreshSessionUser = useCallback(async () => {
    const storedToken =
      localStorage.getItem('mechmate_token') ||
      localStorage.getItem('mechmate_admin_token');
    if (!storedToken) return null;
    try {
      const { data } = await authApi.me();
      if (data?.success && data?.user) {
        persistSession(storedToken, data.user);
        return data.user;
      }
    } catch {
      // Preserve existing session state on transient network error
    }
    return null;
  }, [persistSession]);

  const token =
    localStorage.getItem('mechmate_token') ||
    localStorage.getItem('mechmate_admin_token');

  const isAuthenticated = Boolean(user && token);
  const admin = user?.role === 'Administrator' ? user : null;

  return (
    <AuthContext.Provider
      value={{
        user,
        admin,
        role: user?.role || null,
        isAuthenticated,
        login,
        loginWithPortal,
        registerVehicleOwner,
        registerProvider,
        resendVerificationEmail,
        refreshAndSyncEmailVerification,
        changePassword,
        syncDisplayProfile,
        refreshSessionUser,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
