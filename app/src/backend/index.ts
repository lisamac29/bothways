import { useSyncExternalStore } from 'react';
import { DemoBackend } from './demo';
import { SupabaseBackend } from './supabase';
import type { Backend, DemoControls } from './types';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

/** Supabase when configured in .env, otherwise the one-phone demo. */
export const backend: Backend = url && key ? new SupabaseBackend(url, key) : new DemoBackend();

export const demo: DemoControls | null = backend instanceof DemoBackend ? backend : null;

export function useSnapshot() {
  return useSyncExternalStore(backend.subscribe, backend.getSnapshot, backend.getSnapshot);
}
