import type { SafetyAnswer } from '../flow/content';
import type { Action, Debrief, Prep, PrivateState, Role, SharedState } from '../flow/logic';

export type Snapshot = {
  /** False until the backend has restored any saved session. */
  loaded: boolean;
  role: Role | null;
  shared: SharedState | null;
  priv: PrivateState;
};

export interface Backend {
  readonly kind: 'demo' | 'supabase';
  getSnapshot(): Snapshot;
  subscribe(listener: () => void): () => void;
  createCouple(name: string): Promise<void>;
  /** Throws an Error with a message that is safe to show the person. */
  joinCouple(code: string, name: string): Promise<void>;
  submitCheckin(answers: Record<string, SafetyAnswer>): Promise<void>;
  retakeCheckin(): Promise<void>;
  dispatch(action: Action): Promise<void>;
  savePrivate(patch: { prep?: Prep; debrief?: Debrief }): Promise<void>;
  /** Leave the couple on this device and start again. */
  reset(): Promise<void>;
}

/** Extra controls that only exist in demo mode (one phone, both partners). */
export interface DemoControls {
  viewing: Role;
  viewAs(role: Role): void;
  fillSample(): void;
}
