/* Demo backend: both partners on one phone, state kept in memory.
 * Used when no Supabase project is configured, so the app runs in Expo Go
 * straight away. A switch at the top of the screen flips between partners.
 */
import { SAFETY_QUESTIONS, type SafetyAnswer } from '../flow/content';
import {
  type Action, type Pair, type PrivateState, type Role, type SharedState,
  emptyPrivate, initialShared, isFlagged, makeCode, reduce,
} from '../flow/logic';
import { type Backend, type DemoControls, type PassInfo, type Snapshot, PassRequired } from './types';

export class DemoBackend implements Backend, DemoControls {
  readonly kind = 'demo' as const;
  viewing: Role = 'A';
  private shared: SharedState | null = null;
  private members: Pair<boolean> = { A: false, B: false };
  private priv: Pair<PrivateState> = { A: emptyPrivate(), B: emptyPrivate() };
  private flagged: Pair<boolean> = { A: false, B: false };
  private pass: { payer: Role; paidUntil: string; renews: boolean } | null = null;
  private listeners = new Set<() => void>();
  private snap: Snapshot = this.build();

  private build(): Snapshot {
    const role = this.members[this.viewing] ? this.viewing : null;
    return { loaded: true, role, shared: role ? this.shared : null, priv: this.priv[this.viewing], phone: null, consented: true, signedIn: true };
  }
  private emit() {
    this.snap = this.build();
    this.listeners.forEach((l) => l());
  }

  getSnapshot = () => this.snap;
  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };

  viewAs(role: Role) {
    this.viewing = role;
    this.emit();
  }

  async createCouple(name: string) {
    if (this.shared) throw new Error('This demo already has a couple. Switch to the other partner to join.');
    this.shared = initialShared(makeCode(), name.trim() || 'Sam');
    this.members.A = true;
    this.viewing = 'A';
    this.emit();
  }

  async joinCouple(code: string, name: string) {
    const s = this.shared;
    if (!s || code.trim().toUpperCase() !== s.code) throw new Error('That code doesn\u2019t match. Check your partner\u2019s screen.');
    if (this.members.B) throw new Error('This couple already has two partners.');
    this.members.B = true;
    this.shared = { ...s, joined: true, names: { ...s.names, B: name.trim() || 'Alex' } };
    this.viewing = 'B';
    this.emit();
  }

  // Mirrors submit_checkin() on the server: the flag decision and the
  // couple-wide lock are set here, never by the screens.
  async submitCheckin(answers: Record<string, SafetyAnswer>) {
    const r = this.viewing;
    if (!this.shared) return;
    this.flagged[r] = isFlagged(answers);
    this.priv[r] = { ...this.priv[r], safetyResult: this.flagged[r] ? 'flag' : 'clear' };
    this.shared = {
      ...this.shared,
      checkinDone: { ...this.shared.checkinDone, [r]: true },
      jointLocked: this.flagged.A || this.flagged.B,
    };
    this.emit();
  }

  async retakeCheckin() {
    const r = this.viewing;
    if (!this.shared) return;
    this.flagged[r] = false;
    this.priv[r] = { ...this.priv[r], safetyResult: null };
    this.shared = {
      ...this.shared,
      checkinDone: { ...this.shared.checkinDone, [r]: false },
      jointLocked: this.flagged.A || this.flagged.B,
    };
    this.emit();
  }

  async dispatch(action: Action) {
    if (!this.shared || !this.members[this.viewing]) return;
    if (action.type === 'newTalk' && this.shared.phase === 'done' && !this.pass) throw new PassRequired();
    const next = reduce(this.shared, this.viewing, action);
    if (next !== this.shared) {
      this.shared = next;
      this.emit();
    }
  }

  async savePrivate(patch: Partial<Pick<PrivateState, 'prep' | 'debrief'>>) {
    const r = this.viewing;
    this.priv[r] = { ...this.priv[r], ...patch };
    this.emit();
  }

  // Mirrors my_pass(): the first conversation is free, then the couple needs a pass.
  async getPass(): Promise<PassInfo> {
    const p = this.pass;
    return {
      enabled: true, needed: this.shared?.phase === 'done' && !p, active: !!p, overdue: false,
      paidUntil: p?.paidUntil ?? null, renews: !!p?.renews, mine: p?.payer === this.viewing, amountCents: 1299, currency: 'aud',
    };
  }

  async startCheckout() {
    const end = new Date();
    end.setMonth(end.getMonth() + 1);
    this.pass = { payer: this.viewing, paidUntil: end.toISOString(), renews: true };
    return null;
  }

  async cancelPass() {
    if (this.pass?.payer === this.viewing) this.pass = { ...this.pass, renews: false };
  }

  async acceptConsent() {}

  async reset() {
    this.pass = null;
    this.shared = null;
    this.members = { A: false, B: false };
    this.priv = { A: emptyPrivate(), B: emptyPrivate() };
    this.flagged = { A: false, B: false };
    this.viewing = 'A';
    this.emit();
  }

  /** Pre-fill text for a quick walkthrough. Never touches safety answers' outcome rules. */
  fillSample() {
    const sample: Pair<PrivateState['prep']> = {
      A: {
        fact: 'the dishes are left in the sink overnight',
        feel: 'tired and a bit taken for granted',
        need: 'feeling like we\u2019re a team at home',
        request: 'clear up with me straight after dinner on weeknights',
        fear: 'that I\u2019m the only one who cares about our home',
        pattern: 'go quiet, then do it all myself and stew',
        appreciate: 'how you always make me laugh after a long day',
      },
      B: {
        fact: 'I get reminders about the dishes as soon as I sit down',
        feel: 'nagged and on edge',
        need: 'some downtime after work, and to plan chores together',
        request: 'give me 30 minutes after dinner before we tidy up',
        fear: 'that nothing I do is ever enough',
        pattern: 'get defensive and say I\u2019ll do it later',
        appreciate: 'how much you care about our home feeling calm',
      },
    };
    (['A', 'B'] as Role[]).forEach((r) => {
      const p = this.priv[r].prep;
      if (!p.fact && !p.feel && !p.need) this.priv[r] = { ...this.priv[r], prep: sample[r] };
    });
    this.emit();
  }
}

/** Answers that pass the screen, for the demo's "fill sample" button. */
export const SAMPLE_SAFE_ANSWERS: Record<string, SafetyAnswer> = Object.fromEntries(
  SAFETY_QUESTIONS.map((q) => [q.id, q.flagOn === 'yes' ? 'no' : 'yes']),
);
