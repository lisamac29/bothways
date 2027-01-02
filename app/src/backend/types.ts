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
  /** Supabase only: the email address this person signed in with. */
  email: string | null;
  /** True once this account has agreed to the current consent wording (always true in demo mode). */
  consented: boolean;
  /** True once this person has signed in on this device. */
  signedIn: boolean;
};

/** Texted-code sign-in. Only the Supabase backend offers it. */
export interface PhoneAuth {
  /** 'link' adds a phone to the current (anonymous) account so the couple is kept; 'signin' signs in on a new device. */
  sendCode(phone: string, mode: 'link' | 'signin'): Promise<void>;
  verifyCode(phone: string, code: string, mode: 'link' | 'signin'): Promise<void>;
}

/** Emailed-link sign-in. Only the Supabase backend offers it, and there it's required. */
export interface EmailAuth {
  /** Why the sign-in link that opened this page didn't work, if it didn't. */
  linkError(): string | null;
  /** Emails a one-time link that comes back to `returnTo`. */
  sendLink(email: string, returnTo: string): Promise<void>;
  /** Signs out on this device only. Nothing is deleted. */
  signOut(): Promise<void>;
}

export interface Backend {
  readonly kind: 'demo' | 'supabase';
  readonly phoneAuth?: PhoneAuth;
  readonly emailAuth?: EmailAuth;
  getSnapshot(): Snapshot;
  subscribe(listener: () => void): () => void;
  createCouple(name: string): Promise<void>;
  /** Throws an Error with a message that is safe to show the person. */
  joinCouple(code: string, name: string): Promise<void>;
  submitCheckin(answers: Record<string, SafetyAnswer>): Promise<void>;
  retakeCheckin(): Promise<void>;
  dispatch(action: Action): Promise<void>;
  savePrivate(patch: { prep?: Prep; debrief?: Debrief }): Promise<void>;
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
