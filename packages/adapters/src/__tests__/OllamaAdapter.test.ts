import { OllamaAdapter } from '../OllamaAdapter';

describe('local generation budget', () => {
    afterEach(() => { jest.restoreAllMocks(); });
    it.each(['qwen3.5:9b', 'qwen3.5:4b', 'other:latest'])('limits residency for %s', async model => {
        const request = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
            Response.json({ message: { content: 'proposal' } })
        );
        await new OllamaAdapter().complete({model, messages: []});
        const body = JSON.parse(String(request.mock.calls[0][1]?.body));
        expect(body.keep_alive).toBe('30s');
        expect(body.options.num_ctx).toBe(4096);
        expect(body.think).toBe(model.startsWith('qwen') ? false : undefined);
    });
});
