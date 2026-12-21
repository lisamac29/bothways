/* Supabase backend: each partner on their own phone, synced live.
 *
 * Shared state lives in couples.state and is changed only through the
 * update_state() function with a version check, so two phones tapping at
 * once can't overwrite each other. Private data (check-in answers, prep
 * notes, debrief) lives in owner-only tables. See supabase/migrations.
 */
import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import type { SafetyAnswer } from '../flow/content';
import {
  type Action, type Debrief, type Prep, type PrivateState, type Role, type SharedState,
  emptyPrivate, initialShared, reduce,
} from '../flow/logic';
import type { Backend, Snapshot } from './types';

const FRIENDLY: Record<string, string> = {
  'code not found': 'That code doesn\u2019t match. Check your partner\u2019s screen.',
  'couple is full': 'This couple already has two partners.',
  'already in a couple': 'This phone is already linked to a couple.',
};

function friendly(err: { message?: string } | null): Error {
  const msg = err?.message ?? 'Something went wrong';
  const key = Object.keys(FRIENDLY).find((k) => msg.includes(k));
  return new Error(key ? FRIENDLY[key] : 'Something went wrong. Please try again.');
}

export class SupabaseBackend implements Backend {
  readonly kind = 'supabase' as const;
  private db: SupabaseClient;
  private userId: string | null = null;
  private coupleId: string | null = null;
  private version = 0;
  private channel: RealtimeChannel | null = null;
  private listeners = new Set<() => void>();
  private snap: Snapshot = { loaded: false, role: null, shared: null, priv: emptyPrivate() };

  constructor(url: string, anonKey: string) {
    this.db = createClient(url, anonKey, {
      auth: { storage: AsyncStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    });
    this.init().catch(() => this.set({ loaded: true }));
  }

  getSnapshot = () => this.snap;
  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };
  private set(patch: Partial<Snapshot>) {
    this.snap = { ...this.snap, ...patch };
    this.listeners.forEach((l) => l());
  }

  private async init() {
    const { data } = await this.db.auth.getSession();
    let user = data.session?.user ?? null;
    if (!user) {
      // Anonymous accounts for the prototype. Swap for email or phone sign-in before launch.
      const res = await this.db.auth.signInAnonymously();
      if (res.error) throw res.error;
      user = res.data.user;
    }
    this.userId = user!.id;
    await this.loadMembership();
    this.set({ loaded: true });
  }

  private async loadMembership() {
    const { data: m } = await this.db.from('members').select('couple_id, role').eq('user_id', this.userId!).maybeSingle();
    if (!m) {
      this.set({ role: null, shared: null, priv: emptyPrivate() });
      return;
    }
    this.coupleId = m.couple_id;
    await Promise.all([this.loadCouple(), this.loadPrivate()]);
    this.set({ role: m.role as Role });
    this.listen();
  }

  private async loadCouple() {
    const { data } = await this.db.from('couples').select('state, version').eq('id', this.coupleId!).single();
    if (data) this.applyRemote(data.state as SharedState, data.version as number, true);
  }

  private applyRemote(state: SharedState, version: number, force = false) {
    if (!force && version <= this.version) return;
    this.version = version;
    this.set({ shared: state });
  }

  private async loadPrivate() {
    const [{ data: notes }, { data: check }] = await Promise.all([
      this.db.from('private_notes').select('prep, debrief').eq('user_id', this.userId!).maybeSingle(),
      this.db.from('checkins').select('flagged').eq('user_id', this.userId!).maybeSingle(),
    ]);
    const base = emptyPrivate();
    this.set({
      priv: {
        safetyResult: check ? (check.flagged ? 'flag' : 'clear') : null,
        prep: { ...base.prep, ...((notes?.prep as Partial<Prep>) ?? {}) },
        debrief: { ...base.debrief, ...((notes?.debrief as Partial<Debrief>) ?? {}) },
      },
    });
  }

  private listen() {
    if (this.channel || !this.coupleId) return;
    this.channel = this.db
      .channel(`couple:${this.coupleId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'couples', filter: `id=eq.${this.coupleId}` },
        (payload) => {
          const row = payload.new as { state: SharedState; version: number };
          this.applyRemote(row.state, row.version);
        },
      )
      .subscribe();
  }

  async createCouple(name: string) {
    const { error } = await this.db.rpc('create_couple', { p_name: name.trim(), p_state: initialShared('', name.trim()) });
    if (error) throw friendly(error);
    await this.loadMembership();
  }

  async joinCouple(code: string, name: string) {
    const { error } = await this.db.rpc('join_couple', { p_code: code, p_name: name.trim() });
    if (error) throw friendly(error);
    await this.loadMembership();
  }

  async submitCheckin(answers: Record<string, SafetyAnswer>) {
    const { data, error } = await this.db.rpc('submit_checkin', { p_answers: answers });
    if (error) throw friendly(error);
    this.set({ priv: { ...this.snap.priv, safetyResult: data ? 'flag' : 'clear' } });
    await this.loadCouple();
  }

  async retakeCheckin() {
    const { error } = await this.db.rpc('retake_checkin');
    if (error) throw friendly(error);
    this.set({ priv: { ...this.snap.priv, safetyResult: null } });
    await this.loadCouple();
  }

  async dispatch(action: Action) {
    const role = this.snap.role;
    for (let attempt = 0; attempt < 5 && role; attempt++) {
      const current = this.snap.shared;
      if (!current) return;
      const next = reduce(current, role, action);
      if (next === current) return;
      const { data, error } = await this.db.rpc('update_state', { p_expected_version: this.version, p_state: next });
      if (error) throw friendly(error);
      if (typeof data === 'number') {
        this.applyRemote(next, data, true);
        return;
      }
      await this.loadCouple(); // someone else changed it first: re-read and re-apply
    }
  }

  async savePrivate(patch: { prep?: Prep; debrief?: Debrief }) {
    const priv: PrivateState = { ...this.snap.priv, ...patch };
    this.set({ priv });
    if (!this.coupleId) return;
    const { error } = await this.db.from('private_notes').upsert({
      user_id: this.userId,
      couple_id: this.coupleId,
      prep: priv.prep,
      debrief: priv.debrief,
      updated_at: new Date().toISOString(),
    });
    if (error) throw friendly(error);
  }

  async reset() {
    await this.db.rpc('leave_couple');
    if (this.channel) await this.db.removeChannel(this.channel);
    this.channel = null;
    this.coupleId = null;
    this.version = 0;
    this.set({ role: null, shared: null, priv: emptyPrivate() });
  }
}
