import { Service, Signal, signal } from '@angular/core';

export interface PersistedState<T> {
  readonly value: Signal<T>;
  set(value: T): void;
  update(fn: (current: T) => T): void;
}

const PREFIX = 'meal-planner:v1:';

/**
 * The only place that knows where data lives. Today that's localStorage;
 * to share between devices later, swap this for a synced backend
 * (e.g. Firebase or Supabase) without touching the stores' callers.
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
