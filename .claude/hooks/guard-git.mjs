// Claude Code PreToolUse hook (.claude/settings.json): stops Claude from getting round the
// safety checks. Blocks skipping git hooks, force pushes and switching the hooks off.
// Exit code 2 blocks the command and shows the message to Claude.
import { readFileSync } from 'node:fs';

const input = JSON.parse(readFileSync(0, 'utf8'));
// Quoted text (e.g. a commit message mentioning "-n") is left out, so only real flags count
const command = String(input?.tool_input?.command ?? '')
  .replace(/'[^']*'/g, "''")
  .replace(/"[^"]*"/g, '""');

const RULES = [
  {
    test: /\bgit\b[^;&|]*\b(commit|push|merge|rebase|am)\b[^;&|]*(--no-verify|\s-n\b)/,
    why: 'skips the git hooks (--no-verify)',
  },
  {
    test: /\bgit\b[^;&|]*\bpush\b[^;&|]*(--force(?!-with-lease)\b|\s-f\b|\s\+\S)/,
    why: 'is a force push',
  },
  {
    test: /\bgit\b[^;&|]*\bconfig\b[^;&|]*core\.hooksPath/,
    why: 'changes where git looks for hooks (core.hooksPath)',
    allow: /core\.hooksPath\s+\.githooks\b/,
  },
  {
    test: /HUSKY=0|SKIP_HOOKS|GIT_HOOKS_DISABLED/,
    why: 'switches the git hooks off',
  },
];

for (const rule of RULES) {
  if (rule.test.test(command) && !(rule.allow && rule.allow.test(command))) {
    console.error(
      `Blocked: this command ${rule.why}. The pre-commit and pre-push checks must run ` +
        '(see "Safety checks" in CLAUDE.md). Fix what fails instead, or ask the user.',
    );
    process.exit(2);
  }
}
