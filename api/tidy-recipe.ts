/**
 * POST /api/tidy-recipe { text } or { image: { mediaType, data } } → { recipe }: asks Claude to
 * read a pasted recipe, or a photo of one, into the app's recipe shape. Only for signed-in
 * members of a household. The app reads the answer with core/tidied-recipe.ts. Needs ANTHROPIC_API_KEY in the Vercel project's environment.
 *
 * Runs as a Vercel Function. Kept to syntax Node can run directly, so its tests need no build.
 */
import Anthropic from '@anthropic-ai/sdk';
import { AISLES, MAX_RECIPE_TEXT, UNITS } from '../src/app/core/models.ts';
import { json, refuseNonMembers } from './_lib/server.ts';

export const maxDuration = 60;

const MODEL = 'claude-opus-5-5';
/** Base64 characters: the app sends photos resized to about 1600 px, well under this. */
export const MAX_IMAGE = 3_500_000;
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
type ImageType = (typeof IMAGE_TYPES)[number];

const SYSTEM = `You read recipes for a household meal planner. You're given a recipe as pasted text (from a website, a message or notes) or as a photo (a cookbook page, a handwritten card or a screenshot). Turn it into the planner's recipe format.

- name: the recipe's title, in normal capitalisation. If it has none, give it a short plain name.
- servings: how many people it serves, or null if it doesn't say.
- ingredients: one entry per ingredient, in the recipe's order. Leave out headings like "For the sauce".
  - quantity: a number (1.5 for "1½"; the larger number of a range), or null for "to taste" and similar.
  - unit: one of the allowed units, or null for a plain count ("2 onions"). Convert ounces and pounds to grams and fluid ounces, pints and US cups of liquid to millilitres; keep spoons and cups as they are.
  - name: what to buy, in lower case, with any preparation after a comma ("onion, finely chopped"). Put an amount with no allowed unit in brackets after the name ("butter (a knob)").
  - aisle: the supermarket aisle you'd find it in. "pantry" is the cupboard: tins, dried goods, oils, spices, sauces.
- steps: the method, one step per entry, as written but without numbering. Leave out serving suggestions that aren't steps.
- is_recipe: false if the text or photo isn't a recipe at all; the other fields can then be empty.

Copy what the recipe says. Don't invent ingredients or steps that aren't there, and don't change amounts.`;

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['is_recipe', 'name', 'servings', 'ingredients', 'steps'],
  properties: {
    is_recipe: { type: 'boolean' },
    name: { type: 'string' },
    servings: { anyOf: [{ type: 'integer' }, { type: 'null' }] },
    ingredients: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['quantity', 'unit', 'name', 'aisle'],
        properties: {
          quantity: { anyOf: [{ type: 'number' }, { type: 'null' }] },
          unit: { anyOf: [{ type: 'string', enum: [...UNITS] }, { type: 'null' }] },
          name: { type: 'string' },
          aisle: { type: 'string', enum: [...AISLES] },
        },
      },
    },
    steps: { type: 'array', items: { type: 'string' } },
  },
};

type Input = { text: string } | { image: { mediaType: ImageType; data: string } };

/** What the function needs from outside, so tests can stand in for Supabase and Claude. */
export interface TidyDeps {
  fetch: typeof fetch;
  /** null when no API key is set up. */
  claude: () => Pick<Anthropic, 'beta'> | null;
}

const defaultDeps: TidyDeps = {
  fetch: (input, init) => fetch(input, init),
  claude: () => (process.env['ANTHROPIC_API_KEY'] ? new Anthropic() : null),
};

class TidyError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

/** Accepts only text or a base64 image of a known type, within the size limits. */
export function readInput(body: unknown): Input {
  const b = (body ?? {}) as { text?: unknown; image?: { mediaType?: unknown; data?: unknown } };
  if (typeof b.text === 'string') {
    const text = b.text.trim();
    if (!text) throw new TidyError(400, 'empty');
    if (text.length > MAX_RECIPE_TEXT) throw new TidyError(413, 'too-big');
    return { text };
  }
  const image = b.image;
  if (image && typeof image.data === 'string' && typeof image.mediaType === 'string') {
    const mediaType = IMAGE_TYPES.find((t) => t === image.mediaType);
    if (!mediaType) throw new TidyError(415, 'bad-image');
    if (image.data.length > MAX_IMAGE) throw new TidyError(413, 'too-big');
    if (!/^[A-Za-z0-9+/]+=*$/.test(image.data)) throw new TidyError(400, 'bad-image');
    return { image: { mediaType, data: image.data } };
  }
  throw new TidyError(400, 'empty');
}

function content(input: Input): Anthropic.Beta.BetaContentBlockParam[] {
  if ('text' in input) {
    return [{ type: 'text', text: `Here's the recipe:\n\n<recipe>\n${input.text}\n</recipe>` }];
  }
  return [
    {
      type: 'image',
      source: { type: 'base64', media_type: input.image.mediaType, data: input.image.data },
    },
    { type: 'text', text: "Here's a photo of the recipe." },
  ];
}

/** Claude's answer when it found a recipe, without the is_recipe flag; null when it didn't. */
export function recipeFrom(raw: unknown): Record<string, unknown> | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { is_recipe, ...recipe } = raw as Record<string, unknown>;
  return is_recipe === true ? recipe : null;
}

export async function handleTidy(request: Request, deps: TidyDeps): Promise<Response> {
  try {
    const refused = await refuseNonMembers(request, deps.fetch);
    if (refused) return refused;
    const client = deps.claude();
    if (!client) return json(503, { error: 'not-set-up' });
    const input = readInput(await request.json().catch(() => null));

    const message = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      // If a safety check declines, Anthropic runs it on its recommended fallback model
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: SYSTEM,
      output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
      messages: [{ role: 'user', content: content(input) }],
    });

    if (message.stop_reason === 'refusal') return json(422, { error: 'refused' });
    if (message.stop_reason === 'max_tokens') return json(413, { error: 'too-big' });
    const text = message.content.find((b) => b.type === 'text');
    const recipe = text?.type === 'text' ? recipeFrom(JSON.parse(text.text)) : null;
    if (!recipe) return json(422, { error: 'no-recipe' });
    return json(200, { recipe });
  } catch (error) {
    if (error instanceof TidyError) return json(error.status, { error: error.code });
    if (error instanceof Anthropic.AuthenticationError) return json(503, { error: 'not-set-up' });
    if (error instanceof Anthropic.PermissionDeniedError) return json(503, { error: 'not-set-up' });
    if (error instanceof Anthropic.RateLimitError) return json(429, { error: 'busy' });
    if (error instanceof Anthropic.BadRequestError) return json(422, { error: 'unreadable' });
    if (error instanceof Anthropic.APIConnectionError) return json(502, { error: 'busy' });
    if (error instanceof Anthropic.APIError) return json(502, { error: 'busy' });
    return json(502, { error: 'unreadable' });
  }
}

export function POST(request: Request): Promise<Response> {
  return handleTidy(request, defaultDeps);
}
