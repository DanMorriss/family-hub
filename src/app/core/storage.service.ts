import { Service, Signal, signal } from '@angular/core';

export interface PersistedState<T> {
  readonly value: Signal<T>;
  set(value: T): void;
  update(fn: (current: T) => T): void;
}

const PREFIX = 'meal-planner:v1:';

/**
 * The only thing that touches localStorage. The app works from this device's copy; sync
 * (src/app/sync/) merges in what the rest of the household changed and sends what changed here.
 */
@Service()
export class StorageService {
  persisted<T>(key: string, fallback: T): PersistedState<T> {
    const state = signal<T>(this.read(key, fallback));
    const set = (value: T) => {
      state.set(value);
      this.write(key, value);
    };
    return {
      value: state.asReadonly(),
      set,
      update: (fn) => set(fn(state())),
    };
  }

  /** Whether something is saved under a key outside the app's own, such as Supabase's sign-in. */
  hasOtherKey(key: string): boolean {
    try {
      return localStorage.getItem(key) !== null;
    } catch {
      return false;
    }
  }

  /** Reads a value saved before sync, and removes it, so it's only migrated once. */
  takeLegacy<T>(key: string): T | undefined {
    const value = this.read<T | undefined>(key, undefined);
    try {
      localStorage.removeItem(PREFIX + key);
    } catch {
      // Nothing to remove
    }
    return value;
  }

  private read<T>(key: string, fallback: T): T {
    try {
      const raw = localStorage.getItem(PREFIX + key);
      return raw === null ? fallback : (JSON.parse(raw) as T);
    } catch {
      return fallback;
    }
  }

  private write<T>(key: string, value: T): void {
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(value));
    } catch (error) {
      console.error(`Could not save ${key}`, error);
    }
  }
}
