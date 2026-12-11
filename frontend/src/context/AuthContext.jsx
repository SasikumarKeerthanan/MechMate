import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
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

function getFirebaseErrorMessage(err) {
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
      return 'Too many attempts. Please wait a moment and try again.';
    default:
      return err?.response?.data?.message || err?.message || 'Authentication failed. Please try again.';
  }
}

async function createOrReconcileFirebaseUser(email, password) {
  const normalizedEmail = email.trim();
  try {
    const credential = await createUserWithEmailAndPassword(auth, normalizedEmail, password);
    return credential.user;
  } catch (err) {
    // Safe retry reconciliation: if a previous attempt created the Firebase Auth user
    // but timed out before Firestore completed, sign in with the exact credentials to retry.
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
        const idToken = await credential.user.getIdToken();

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
        persistSession(data.token || idToken, data.user);
        return data;
      } catch (err) {
        // Do not blindly delete the Firebase Auth user because Firestore may have succeeded before a timeout.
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
        // Provider accounts start as pending approval — sign out until approved
        await signOut(auth).catch(() => {});
        return data;
      } catch (err) {
        // Do not blindly delete the Firebase Auth user because Firestore may have succeeded before a timeout.
        await signOut(auth).catch(() => {});
        const friendly = new Error(getFirebaseErrorMessage(err));
        friendly.response = err?.response;
        throw friendly;
      }
    },
    [],
  );

  const logout = useCallback(() => {
    signOut(auth).catch(() => {});
    clearSession();
  }, [clearSession]);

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
