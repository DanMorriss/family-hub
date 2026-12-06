/**
 * POST /api/import-recipe { url } → { url, data }: fetches a recipe page for a signed-in member
 * of a household and returns the page's schema.org Recipe data (its JSON-LD blocks). The app
 * reads the recipe out of them: this function only fetches, so it can't be used to read
 * anything but public web pages.
 *
 * Runs as a Vercel Function. Kept to syntax Node can run directly, so its tests need no build.
 */
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

// The same public project details as src/app/sync/backend.ts
const SUPABASE_URL = 'https://ubpublkmnbojitxxipls.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_ohIq5d7bnhpTvI7_3-Dm0g_JxXb0cwW';

const TIMEOUT_MS = 8000;
const MAX_BYTES = 3_000_000;
const MAX_REDIRECTS = 3;

export interface ImportDeps {
  fetch: typeof fetch;
  /** Every address the host name resolves to. */
  lookup: (host: string) => Promise<string[]>;
}

const defaultDeps: ImportDeps = {
  fetch: (input, init) => fetch(input, init),
  lookup: async (host) => (await lookup(host, { all: true })).map((a) => a.address),
};

export class ImportError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

function ipv4Private(ip: string): boolean {
  const [a, b] = ip.split('.').map(Number);
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0) ||
    (a === 198 && (b === 18 || b === 19))
  );
}

/** Loopback, private, link-local and other addresses that aren't the public internet. */
export function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 4) return ipv4Private(ip);
  const v6 = ip.toLowerCase();
  const mapped = v6.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return ipv4Private(mapped[1]);
  return (
    v6 === '::' ||
    v6 === '::1' ||
    /^f[cd]/.test(v6) ||
    /^fe[89ab]/.test(v6) ||
    v6.startsWith('ff') ||
    v6.startsWith('::ffff:')
  );
}

/** Only public http(s) pages on the usual ports. */
export async function checkUrl(raw: string, deps: ImportDeps): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new ImportError(400, 'bad-url');
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new ImportError(400, 'bad-url');
  }
  if (url.port && url.port !== '80' && url.port !== '443') throw new ImportError(400, 'bad-url');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (host === 'localhost' || /\.(localhost|local|internal)$/i.test(host)) {
    throw new ImportError(400, 'bad-url');
  }
  let addresses: string[];
  try {
    addresses = isIP(host) ? [host] : await deps.lookup(host);
  } catch {
    throw new ImportError(422, 'not-found');
  }
  // The fetch below looks the name up again; a name that changes between the two can still get
  // through, which the sign-in requirement keeps to the household's own members
  if (!addresses.length || addresses.some(isPrivateAddress)) throw new ImportError(400, 'bad-url');
  return url;
}

/** The JSON-LD blocks in a page that describe a Recipe somewhere inside them. */
export function recipeBlocks(html: string): unknown[] {
  const blocks: unknown[] = [];
  const scripts = html.matchAll(
    /<script[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi,
  );
  for (const [, body] of scripts) {
    try {
      const value: unknown = JSON.parse(body.trim());
      if (mentionsRecipe(value, 0)) blocks.push(value);
    } catch {
      // Broken JSON in one block shouldn't stop the others being read
    }
  }
  return blocks;
}

function mentionsRecipe(value: unknown, depth: number): boolean {
  if (depth > 6 || value === null || typeof value !== 'object') return false;
  if (Array.isArray(value)) return value.some((v) => mentionsRecipe(v, depth + 1));
  const record = value as Record<string, unknown>;
  const type = record['@type'];
  if (type === 'Recipe' || (Array.isArray(type) && type.includes('Recipe'))) return true;
  return Object.values(record).some((v) => mentionsRecipe(v, depth + 1));
}

async function isSignedIn(request: Request, deps: ImportDeps): Promise<boolean> {
  const auth = request.headers.get('authorization');
  if (!auth?.startsWith('Bearer ')) return false;
  const response = await deps.fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: SUPABASE_PUBLISHABLE_KEY, authorization: auth },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  return response.ok;
}

async function readCapped(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return '';
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.byteLength;
    if (size >= MAX_BYTES) {
      // The recipe data is nearly always near the top; stop reading a very large page
      await reader.cancel();
      break;
    }
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

async function fetchPage(start: URL, deps: ImportDeps): Promise<{ url: URL; html: string }> {
  let url = start;
  for (let hop = 0; ; hop++) {
    await checkUrl(url.href, deps);
    const response = await deps.fetch(url, {
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        accept: 'text/html,application/xhtml+xml',
        'user-agent': 'Mozilla/5.0 (compatible; MealPlannerRecipeImport/1.0)',
      },
    });
    const location = response.headers.get('location');
    if (response.status >= 300 && response.status < 400 && location) {
      if (hop >= MAX_REDIRECTS) throw new ImportError(502, 'too-many-redirects');
      url = new URL(location, url);
      continue;
    }
    if (!response.ok) throw new ImportError(502, 'site-refused');
    if (!/html/i.test(response.headers.get('content-type') ?? '')) {
      throw new ImportError(422, 'not-a-page');
    }
    return { url, html: await readCapped(response) };
  }
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}

export async function handleImport(request: Request, deps: ImportDeps): Promise<Response> {
  try {
    if (!(await isSignedIn(request, deps))) return json(401, { error: 'sign-in' });
    let raw: unknown;
    try {
      raw = ((await request.json()) as { url?: unknown }).url;
    } catch {
      raw = undefined;
    }
    if (typeof raw !== 'string' || raw.length > 2000) return json(400, { error: 'bad-url' });

    const page = await fetchPage(await checkUrl(raw.trim(), deps), deps);
    const data = recipeBlocks(page.html);
    if (!data.length) return json(422, { error: 'no-recipe' });
    return json(200, { url: page.url.href, data });
  } catch (error) {
    if (error instanceof ImportError) return json(error.status, { error: error.code });
    if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
      return json(504, { error: 'timeout' });
    }
    return json(502, { error: 'site-refused' });
  }
}

export function POST(request: Request): Promise<Response> {
  return handleImport(request, defaultDeps);
}
