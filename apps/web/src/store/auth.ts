/**
 * Auth state store (Zustand).
 *
 * Manages current user, loading / error state, and provides
 * login/logout/refresh actions.
 */

import { create } from 'zustand';
import { authApi, type MeResponse } from '../lib/api.js';

export interface AuthState {
  /** Current authenticated user, or null if not logged in. */
  user: MeResponse | null;
  /** True while the initial session check request is in-flight. */
  isLoading: boolean;
  /** True if the initial check returned a valid user. */
  isAuthenticated: boolean;
  /** Error message from the last failed action. */
  error: string | null;

  /** Check the current session by calling GET /api/auth/me. */
  checkSession: () => Promise<void>;
  /** Logout the current user. */
  logout: () => Promise<void>;
  /** Clear any error state. */
  clearError: () => void;
}

export const useAuthStore = create<AuthState>((set, _get) => ({
  user: null,
  isLoading: true,
  isAuthenticated: false,
  error: null,

  checkSession: async () => {
    try {
      set({ isLoading: true, error: null });
      const user = await authApi.me();
      set({ user, isAuthenticated: true, isLoading: false });
    } catch {
      // Not authenticated — this is expected for unauthenticated users
      set({ user: null, isAuthenticated: false, isLoading: false });
    }
  },

  logout: async () => {
    try {
      set({ error: null });
      await authApi.logout();
      set({ user: null, isAuthenticated: false });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Logout failed';
      set({ error: message });
    }
  },

  clearError: () => set({ error: null }),
}));
