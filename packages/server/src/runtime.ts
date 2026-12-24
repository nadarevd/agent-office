import { OllamaAdapter, OpenAICompatibleAdapter } from '@agent-office/adapters';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

export const data = resolve(process.env.OFFICE_DATA || 'data');
export const model = process.env.OFFICE_MODEL || '';
// Only the operator can choose tags. No automatic escalation to another provider.
export const models = {
  chat: process.env.OFFICE_CHAT_MODEL || model,
  task: process.env.OFFICE_TASK_MODEL || model,
  round: process.env.OFFICE_ROUND_MODEL || model,
};
export const provider = process.env.OFFICE_PROVIDER || 'ollama';
if (!['ollama', 'openai'].includes(provider))
  throw Error('Unknown OFFICE_PROVIDER');
const cloud = provider === 'openai';
const url = new URL(
  process.env.OFFICE_URL ||
    (cloud ? 'https://api.openai.com' : 'http://127.0.0.1:11434'),
);
if (
  !(process.env.OFFICE_CONTAINER === '1' && !cloud && url.href === 'http://host.docker.internal:11434/') &&
  !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) &&
  (!cloud || url.protocol !== 'https:')
)
  throw Error('Use local Ollama or HTTPS for cloud inference');
if (cloud && !process.env.OFFICE_KEY) throw Error('Missing OFFICE_KEY');
const base = url.href.replace(/\/+$/, '');
export const adapter = cloud
  ? new OpenAICompatibleAdapter(
      base.replace(/\/v1$/, ''),
      process.env.OFFICE_KEY!,
    )
  : new OllamaAdapter(base, Number(process.env.OFFICE_CONTEXT || 4096));

export function knowledge(root=data) {
  const file = resolve(root, 'knowledge.md');
  return existsSync(file) ? readFileSync(file, 'utf8').slice(0, 6000) : '';
}
