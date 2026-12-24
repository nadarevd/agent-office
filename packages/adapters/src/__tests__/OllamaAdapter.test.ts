import { OllamaAdapter } from '../OllamaAdapter';

describe('local generation budget', () => {
    afterEach(() => { jest.restoreAllMocks(); });
    it('decodes split UTF-8, multiple records, and a final frame without a newline', async () => {
        const wire = new TextEncoder().encode(
            '{"message":{"thinking":"private"}}\r\n\n{"message":{"content":"🍏"}}\n' +
            '{"message":{"content":" done"},"done":true}'
        );
        const split = wire.indexOf(0xf0);
        const response = new Response(new ReadableStream({
            start(controller) {
                for (const byte of wire.slice(0, split + 2)) controller.enqueue(Uint8Array.of(byte));
                controller.enqueue(wire.slice(split + 2));
                controller.close();
            }
        }));
        const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue(response);
        const deltas: string[] = [];
        const request = { model: 'gemma4:12b-it-q4_K_M', messages: [], temperature: 0.35, maxTokens: 500 };
        for await (const delta of new OllamaAdapter(undefined, 8192).stream(request)) deltas.push(delta);
        expect(deltas).toEqual(['🍏', ' done']);
        expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toMatchObject({
            stream: true, think: false, keep_alive: '30s',
            options: { num_ctx: 8192, num_predict: 500, temperature: 0.35 }
        });
    });
    it.each(['{"error":"broken"}', '{"message":{"content":"partial"}}\n', '{bad'])('rejects broken streams %s', async wire => {
        jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(wire));
        const read = async () => {
            for await (const _ of new OllamaAdapter().stream({ model: 'test', messages: [] })) { /* consume */ }
        };
        await expect(read()).rejects.toThrow();
    });
    it.each(['qwen3.5:9b', 'qwen3.5:4b', 'gemma4:12b-it-q4_K_M', 'gemma4:12b', 'other:latest'])('limits residency for %s', async model => {
        const request = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
            Response.json({ message: { content: 'proposal' } })
        );
        await new OllamaAdapter().complete({model, messages: []});
        const body = JSON.parse(String(request.mock.calls[0][1]?.body));
        expect(body.keep_alive).toBe('30s');
        expect(body.options.num_ctx).toBe(4096);
        expect(body.think).toBe(model === 'other:latest' ? undefined : false);
    });
});
