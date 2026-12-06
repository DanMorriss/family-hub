import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import Anthropic from '@anthropic-ai/sdk';
import { MAX_RECIPE_TEXT } from '../src/app/core/models.ts';
import { type TidyDeps, handleTidy, recipeFrom } from '../api/tidy-recipe.ts';

const DAL = {
  is_recipe: true,
  name: 'Red lentil dal',
  servings: 4,
  ingredients: [
    { quantity: 250, unit: 'g', name: 'red lentils', aisle: 'pantry' },
    { quantity: 1, unit: null, name: 'onion, chopped', aisle: 'produce' },
  ],
  steps: ['Rinse the lentils.', 'Simmer for 20 minutes.'],
};

type Params = Record<string, unknown>;

/** Supabase knows "Bearer good" (in a household) and "Bearer alone" (in none); Claude answers with `reply` and records what it was sent. */
function fakeDeps(reply: () => unknown, stopReason = 'end_turn') {
  const sent: Params[] = [];
  const claude = {
    beta: {
      messages: {
        create: async (params: Params) => {
          sent.push(params);
          return {
            stop_reason: stopReason,
            content: [{ type: 'text', text: JSON.stringify(reply()) }],
          };
        },
      },
    },
  } as unknown as Pick<Anthropic, 'beta'>;
  const deps: TidyDeps = {
    fetch: async (_input, init) => {
      const auth = new Headers(init?.headers).get('authorization');
      if (auth === 'Bearer good') return Response.json('household-1');
      if (auth === 'Bearer alone') return Response.json(null);
      return Response.json({ message: 'JWT expired' }, { status: 401 });
    },
    claude: () => claude,
  };
  return { deps, sent };
}

function request(body: unknown, token = 'Bearer good') {
  return new Request('https://app.example/api/tidy-recipe', {
    method: 'POST',
    headers: { authorization: token, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

const errorOf = async (response: Response) => ((await response.json()) as { error: string }).error;

describe('handleTidy', () => {
  it('reads pasted text into a recipe', async () => {
    const { deps, sent } = fakeDeps(() => DAL);
    const response = await handleTidy(request({ text: 'Dal\n250g red lentils\n1 onion' }), deps);
    assert.equal(response.status, 200);
    const { recipe } = (await response.json()) as { recipe: unknown };
    const { is_recipe: _, ...expected } = DAL;
    assert.deepEqual(recipe, expected);
    // One request, with the fixed format and the text inside it
    assert.equal(sent.length, 1);
    assert.equal(sent[0]['model'], 'claude-opus-5-5');
    const format = (sent[0]['output_config'] as { format: { type: string } }).format;
    assert.equal(format.type, 'json_schema');
    assert.match(JSON.stringify(sent[0]['messages']), /250g red lentils/);
  });

  it('sends a photo as an image', async () => {
    const { deps, sent } = fakeDeps(() => DAL);
    const image = { mediaType: 'image/jpeg', data: Buffer.from('jpeg').toString('base64') };
    assert.equal((await handleTidy(request({ image }), deps)).status, 200);
    const [block] = (sent[0]['messages'] as { content: { type: string }[] }[])[0].content;
    assert.equal(block.type, 'image');
  });

  it('needs a household member, and an API key', async () => {
    const { deps, sent } = fakeDeps(() => DAL);
    assert.equal((await handleTidy(request({ text: 'x' }, 'Bearer bad'), deps)).status, 401);
    assert.equal((await handleTidy(request({ text: 'x' }, ''), deps)).status, 401);
    const alone = await handleTidy(request({ text: 'x' }, 'Bearer alone'), deps);
    assert.equal(await errorOf(alone), 'no-household');
    const down = await handleTidy(request({ text: 'x' }), {
      ...deps,
      fetch: async () => {
        throw new TypeError('fetch failed');
      },
    });
    assert.equal(await errorOf(down), 'busy');
    const noKey = await handleTidy(request({ text: 'x' }), { ...deps, claude: () => null });
    assert.equal(await errorOf(noKey), 'not-set-up');
    assert.equal(sent.length, 0);
  });

  it('refuses empty, oversized or unknown input before calling Claude', async () => {
    const { deps, sent } = fakeDeps(() => DAL);
    assert.equal(await errorOf(await handleTidy(request({ text: '  ' }), deps)), 'empty');
    const long = 'a'.repeat(MAX_RECIPE_TEXT + 1);
    assert.equal(await errorOf(await handleTidy(request({ text: long }), deps)), 'too-big');
    const gif = { mediaType: 'image/gif', data: 'R0lG' };
    assert.equal(await errorOf(await handleTidy(request({ image: gif }), deps)), 'bad-image');
    assert.equal(await errorOf(await handleTidy(request({ url: 'x' }), deps)), 'empty');
    assert.equal(sent.length, 0);
  });

  it('says when it is not a recipe, or Claude declined', async () => {
    const notRecipe = fakeDeps(() => ({ ...DAL, is_recipe: false })).deps;
    assert.equal(await errorOf(await handleTidy(request({ text: 'hi' }), notRecipe)), 'no-recipe');
    const refused = fakeDeps(() => ({}), 'refusal').deps;
    assert.equal(await errorOf(await handleTidy(request({ text: 'x' }), refused)), 'refused');
  });
});

describe('recipeFrom', () => {
  it('keeps the recipe only when Claude says it is one', () => {
    assert.deepEqual(recipeFrom({ is_recipe: true, name: 'Toast' }), { name: 'Toast' });
    assert.equal(recipeFrom({ is_recipe: false, name: 'Shopping' }), null);
    assert.equal(recipeFrom('Toast'), null);
  });
});
