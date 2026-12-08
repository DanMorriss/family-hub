/** Claude, for the server functions that ask it to read something. */
import Anthropic from '@anthropic-ai/sdk';

export const MODEL = 'claude-opus-5-5';

/** The functions' client, or null when the Vercel project has no ANTHROPIC_API_KEY. */
export const claudeFromEnv = (): Pick<Anthropic, 'beta'> | null =>
  process.env['ANTHROPIC_API_KEY'] ? new Anthropic() : null;
