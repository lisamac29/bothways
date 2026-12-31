import { useSyncExternalStore } from 'react';
import { DemoBackend } from './demo';
import { SupabaseBackend } from './supabase';
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from './config';
import type { Backend, DemoControls } from './types';

// EXPO_PUBLIC_MODE=demo runs the one-phone demo with no database.
const demoMode = process.env.EXPO_PUBLIC_MODE === 'demo';
const url = process.env.EXPO_PUBLIC_SUPABASE_URL || SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || SUPABASE_PUBLISHABLE_KEY;

export const backend: Backend = demoMode ? new DemoBackend() : new SupabaseBackend(url, key);

export const demo: DemoControls | null = backend instanceof DemoBackend ? backend : null;

export function useSnapshot() {
  return useSyncExternalStore(backend.subscribe, backend.getSnapshot, backend.getSnapshot);
}

export { PassRequired, type PassInfo } from './types';
