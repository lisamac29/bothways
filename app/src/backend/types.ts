import type { SafetyAnswer } from '../flow/content';
import type { Action, Debrief, Prep, PrivateState, Role, SharedState } from '../flow/logic';

export type Snapshot = {
  /** False until the backend has restored any saved session. */
  loaded: boolean;
  role: Role | null;
  shared: SharedState | null;
  priv: PrivateState;
  /** Supabase only: the verified phone on this account, if any. */
  phone: string | null;
  /** True once this account has agreed to the current consent wording (always true in demo mode). */
  consented: boolean;
  /** True once there is an account on this device (one is only made after consent). */
  signedIn: boolean;
};

/** Texted-code sign-in. Only the Supabase backend offers it. */
export interface PhoneAuth {
  /** 'link' adds a phone to the current (anonymous) account so the couple is kept; 'signin' signs in on a new device. */
  sendCode(phone: string, mode: 'link' | 'signin'): Promise<void>;
  verifyCode(phone: string, code: string, mode: 'link' | 'signin'): Promise<void>;
}

/** What the app may know about payment. It never says that the partner pays, only whether this person does. */
export type PassInfo = {
  /** False until payments are switched on, when nothing about price is shown. */
  enabled: boolean;
  /** The free conversation is used and there is no paid-up pass. */
  needed: boolean;
  active: boolean;
  /** There is a subscription, but its last payment failed. */
  overdue: boolean;
  /** End of the month already paid for. */
  paidUntil: string | null;
  /** False once cancelled. */
  renews: boolean;
  /** This person pays for it. */
  mine: boolean;
  /** Charged each month. */
  amountCents: number;
  currency: string;
};

/** Thrown when starting another conversation needs a pass. */
export class PassRequired extends Error {
  constructor() { super('You need a pass to start another conversation.'); }
}

export interface Backend {
  readonly kind: 'demo' | 'supabase';
  readonly phoneAuth?: PhoneAuth;
  getSnapshot(): Snapshot;
  subscribe(listener: () => void): () => void;
  createCouple(name: string): Promise<void>;
  /** Throws an Error with a message that is safe to show the person. */
  joinCouple(code: string, name: string): Promise<void>;
  submitCheckin(answers: Record<string, SafetyAnswer>): Promise<void>;
  retakeCheckin(): Promise<void>;
  dispatch(action: Action): Promise<void>;
  savePrivate(patch: { prep?: Prep; debrief?: Debrief }): Promise<void>;
  /** Null when payments aren't set up on this database. */
  getPass(): Promise<PassInfo | null>;
  /** Returns the payment page to open, or null when there is nothing to pay (demo). */
  startCheckout(): Promise<string | null>;
  /** The payer stops the monthly charge. The pass runs to the end of the month already paid for. */
  cancelPass(): Promise<void>;
  /** Record that this account agreed to the consent items, at this wording version. */
  acceptConsent(version: string, items: string[]): Promise<void>;
  /** Leave the couple on this device and start again. */
  reset(): Promise<void>;
}

/** Extra controls that only exist in demo mode (one phone, both partners). */
export interface DemoControls {
  viewing: Role;
  viewAs(role: Role): void;
  fillSample(): void;
}
