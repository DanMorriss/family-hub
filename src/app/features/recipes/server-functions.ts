import { Service, inject } from '@angular/core';
import { AccountService } from '../../sync/account.service';

/** Why a call to one of the app's server functions (api/) failed: its error code, or ours. */
export class ServerCallFailed extends Error {
  /** 'sign-in' and 'offline' come from here; anything else is the function's own error code. */
  constructor(readonly code: string) {
    super(code);
  }
}

/** Calls the app's own server functions (api/*.ts) as the signed-in person. */
@Service()
export class ServerFunctions {
  private readonly account = inject(AccountService);

  async post(path: string, body: unknown): Promise<unknown> {
    const token = await this.account.accessToken().catch(() => null);
    if (!token) throw new ServerCallFailed('sign-in');

    let response: Response;
    try {
      response = await fetch(path, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      });
    } catch {
      throw new ServerCallFailed('offline');
    }
    const result = (await response.json().catch(() => null)) as { error?: unknown } | null;
    if (!response.ok || !result) {
      // No JSON at all means the function isn't there, e.g. on `npm start`
      throw new ServerCallFailed(typeof result?.error === 'string' ? result.error : 'unavailable');
    }
    return result;
  }
}

/** A panel's message for why a call failed, or its "unavailable" one for anything unexpected. */
export function messageFor<P extends string>(
  messages: Record<P | 'unavailable', string>,
  error: unknown,
): string {
  const code = error instanceof ServerCallFailed ? error.code : 'unavailable';
  return Object.hasOwn(messages, code) ? messages[code as P] : messages.unavailable;
}
