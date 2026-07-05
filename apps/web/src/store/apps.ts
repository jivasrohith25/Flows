/**
 * Apps state store (Zustand).
 *
 * Manages the list of apps, currently selected app, loading/error state.
 */

import { create } from 'zustand';
import { appsApi, type AppResponse, type DeploymentResponse } from '../lib/api.js';

export interface AppsState {
  apps: AppResponse[];
  selectedApp: (AppResponse & { deployments: DeploymentResponse[] }) | null;
  isLoading: boolean;
  error: string | null;

  fetchApps: () => Promise<void>;
  fetchApp: (id: string) => Promise<void>;
  createApp: (data: {
    name: string;
    repoFullName: string;
    branch?: string;
    subdomain: string;
    envVars?: Record<string, string>;
  }) => Promise<AppResponse>;
  deleteApp: (id: string) => Promise<void>;
  clearError: () => void;
  clearSelected: () => void;
}

export const useAppsStore = create<AppsState>((set) => ({
  apps: [],
  selectedApp: null,
  isLoading: false,
  error: null,

  fetchApps: async () => {
    try {
      set({ isLoading: true, error: null });
      const result = await appsApi.list({ limit: 100 });
      set({ apps: result.data, isLoading: false });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to fetch apps';
      set({ error: message, isLoading: false });
    }
  },

  fetchApp: async (id: string) => {
    try {
      set({ isLoading: true, error: null });
      const app = await appsApi.get(id);
      set({ selectedApp: app, isLoading: false });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to fetch app';
      set({ error: message, isLoading: false });
    }
  },

  createApp: async (data) => {
    const app = await appsApi.create(data);
    set((state) => ({ apps: [app, ...state.apps] }));
    return app;
  },

  deleteApp: async (id: string) => {
    await appsApi.delete(id);
    set((state) => ({
      apps: state.apps.filter((a) => a.id !== id),
    }));
  },

  clearError: () => set({ error: null }),
  clearSelected: () => set({ selectedApp: null }),
}));
