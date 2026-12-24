import { randomUUID } from 'node:crypto';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

export const simulatorEnabled = () => !!process.env.OFFICE_SIMULATOR_DIR;

export async function useSimulator(action: unknown): Promise<{ text: string; image?: string }> {
    const folder = process.env.OFFICE_SIMULATOR_DIR;
    if (!folder) throw Error('No simulator bridge configured');
    if (action !== 'status' && action !== 'boot' && action !== 'screenshot')
        throw Error('Unknown simulator operation');
    const id = randomUUID();
    const request = join(folder, id + '.request');
    const response = join(folder, id + '.response');
    const temporary = join(folder, id + '.tmp');
    const deadline = Date.now() + 100000;
    try {
        await writeFile(temporary, JSON.stringify({ action, deadline }), { flag: 'wx', mode: 0o600 });
        await rename(temporary, request);
        while (Date.now() < deadline) {
            const raw = await readFile(response, 'utf8').catch(error => {
                if (error.code !== 'ENOENT') throw error;
            });
            if (raw) {
                const result = JSON.parse(raw);
                if (result.error || typeof result.text !== 'string') throw Error('Simulator operation failed');
                return { text: result.text, image: typeof result.image === 'string' ? result.image : undefined };
            }
            await sleep(350);
        }
        throw Error('Simulator bridge timed out');
    } finally {
        await Promise.all([request, response, temporary].map(path => rm(path, { force: true }).catch(() => {})));
    }
}
