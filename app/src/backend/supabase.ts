/* Supabase backend: each partner on their own phone, synced live.
 *
 * Shared state lives in couples.state and is changed only through the
 * update_state() function with a version check, so two phones tapping at
 * once can't overwrite each other. Private data (check-in answers, prep
 * notes, debrief) lives in owner-only tables. See supabase/migrations.
 */
import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';
import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import { CONSENT_VERSION, type SafetyAnswer } from '../flow/content';
import {
  type Action, type Debrief, type Prep, type PrivateState, type Role, type SharedState,
  emptyPrivate, initialShared, reduce,
} from '../flow/logic';
import { linkError, linkSession } from './signInLink';
import type { Backend, EmailAuth, PhoneAuth, Snapshot } from './types';

const FRIENDLY: Record<string, string> = {
  'code not found': 'That code doesn\u2019t match. Check your partner\u2019s screen.',
  'couple is full': 'This couple already has two partners.',
  'already in a couple': 'This phone is already linked to a couple.',
  'Token has expired or is invalid': 'That code didn\u2019t work or has expired. Ask for a new one.',
  'Phone provider is disabled': 'Texted codes aren\u2019t switched on yet.',
  'Unsupported phone provider': 'Texted codes aren\u2019t switched on yet.',
  'already been registered': 'That number is already used by another Bothways account. Sign in with it instead.',
  'Signups not allowed for otp': 'No Bothways account uses that number yet.',
  'testers only': 'Bothways is in private testing, and that email address isn\u2019t on the list yet.',
  // What Supabase says when the database refuses a new account (see 0003_testers.sql).
  'Database error saving new user': 'Bothways is in private testing, and that email address isn\u2019t on the list yet.',
  'not authorized': 'We can\u2019t send email to that address yet.',
  'rate limit': 'Too many sign-in emails have been sent. Please try again in an hour.',
  'validate email': 'That doesn\u2019t look like an email address.',
  'For security purposes': 'Please wait a minute before asking for another one.',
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
  private live = false; // realtime channel subscribed
  private poll: ReturnType<typeof setInterval> | null = null;
  private lastFetch = 0;
  private listeners = new Set<() => void>();
  private snap: Snapshot = { loaded: false, role: null, shared: null, priv: emptyPrivate(), phone: null, email: null, consented: false, signedIn: false };

  constructor(url: string, anonKey: string) {
    this.db = createClient(url, anonKey, {
      // 'implicit' lets a sign-in link work in whichever browser opens it, not only the one that asked for it.
      auth: { storage: AsyncStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, flowType: 'implicit' },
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
    // Opened from a sign-in link: this replaces whoever was signed in on this browser before.
    if (linkSession) {
      const { error } = await this.db.auth.setSession(linkSession);
      if (error) this.linkError = 'That sign-in link didn\u2019t work. Ask for a new one.';
    }
    const { data } = await this.db.auth.getSession();
    const user = data.session?.user ?? null;
    // Guest sessions from before email sign-in don't count: they sign in like everyone else.
    if (!user || user.is_anonymous) {
      this.set({ loaded: true, consented: false });
      return;
    }
    this.userId = user.id;
    this.set({ phone: user.phone || null, email: user.email || null });
    await Promise.all([this.loadMembership(), this.loadConsent()]);
    this.set({ loaded: true, signedIn: true });
  }

  private async loadConsent() {
    const { data } = await this.db.from('consents').select('version').eq('user_id', this.userId!).maybeSingle();
    this.set({ consented: data?.version === CONSENT_VERSION });
  }

  async acceptConsent(version: string, items: string[]) {
    if (!this.userId) throw new Error('Please sign in first.');
    const { error } = await this.db.from('consents').upsert({ user_id: this.userId, version, items, accepted_at: new Date().toISOString() });
    if (error) throw friendly(error);
    this.set({ consented: version === CONSENT_VERSION });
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

  private async loadCouple(force = true) {
    if (!this.coupleId) return;
    this.lastFetch = Date.now();
    const { data } = await this.db.from('couples').select('state, version').eq('id', this.coupleId).single();
    if (data) this.applyRemote(data.state as SharedState, data.version as number, force);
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
    // Safety net for dropped sockets (common on mobile): re-read every 3s while
    // realtime is down, and every 15s regardless. Also re-read on return to the app.
    if (!this.poll) {
      this.poll = setInterval(() => {
        const since = Date.now() - this.lastFetch;
        if ((!this.live && since > 3000) || since > 15000) this.loadCouple(false).catch(() => {});
      }, 1000);
      AppState.addEventListener('change', (st) => { if (st === 'active') this.loadCouple(false).catch(() => {}); });
    }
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
      .subscribe((status) => {
        this.live = status === 'SUBSCRIBED';
      });
  }

  private linkError = linkError;
  readonly emailAuth: EmailAuth = {
    linkError: () => this.linkError,
    sendLink: async (email, returnTo) => {
      const { error } = await this.db.auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: returnTo } });
      if (error) throw friendly(error);
    },
    signOut: async () => { await this.clearSession(); },
  };

  readonly phoneAuth: PhoneAuth = {
    sendCode: async (phone, mode) => {
      const { error } = mode === 'link'
        ? await this.db.auth.updateUser({ phone })
        : await this.db.auth.signInWithOtp({ phone, options: { shouldCreateUser: false } });
      if (error) throw friendly(error);
    },
    verifyCode: async (phone, code, mode) => {
      const { data, error } = await this.db.auth.verifyOtp({ phone, token: code.trim(), type: mode === 'link' ? 'phone_change' : 'sms' });
      if (error) throw friendly(error);
      const user = data.user;
      if (!user) throw new Error('Something went wrong. Please try again.');
      if (mode === 'signin' && user.id !== this.userId) {
        // A different account: drop this device's live channel and load that account's couple.
        if (this.channel) await this.db.removeChannel(this.channel);
        this.live = false;
        this.channel = null;
        this.coupleId = null;
        this.version = 0;
        this.userId = user.id;
      }
      this.set({ signedIn: true });
      this.set({ phone: user.phone || phone });
      await Promise.all([this.loadMembership(), this.loadConsent()]);
    },
  };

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

  /** Leave the couple and delete this account, including the sign-in record. */
  async reset() {
    const { error } = await this.db.rpc('delete_my_account');
    if (error) throw friendly(error);
    await this.clearSession();
  }

  /** Forget this person on this device. */
  private async clearSession() {
    if (this.channel) await this.db.removeChannel(this.channel);
    if (this.poll) clearInterval(this.poll);
    this.poll = null;
    this.channel = null;
    this.live = false;
    this.coupleId = null;
    this.version = 0;
    this.set({ role: null, shared: null, priv: emptyPrivate(), phone: null, email: null, consented: false, signedIn: false });
    await this.db.auth.signOut({ scope: 'local' }).catch(() => undefined);
    this.userId = null;
  }
}
