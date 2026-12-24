import { InferenceAdapter, CompletionRequest, CompletionResponse } from '@agent-office/core';

export class OllamaAdapter implements InferenceAdapter {
    public readonly provider = 'ollama';
    public readonly isLocal = true;

    constructor(private baseUrl: string = 'http://localhost:11434', private context = 4096) {
        if (!Number.isInteger(context) || context < 4096 || context > 16384)
            throw Error('Office context must be an integer between 4096 and 16384');
    }

    private async post(request: CompletionRequest, stream: boolean): Promise<Response> {
        const response = await fetch(`${this.baseUrl}/api/chat`, {
            method: 'POST', signal: AbortSignal.timeout(120000), redirect:'error',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                model: request.model,
                messages: request.messages,
                stream,
                // Reserve the short generation budget for the visible answer.
                ...(/^(?:qwen3\.5(?::|$)|gemma4:12b(?:-it-q4_K_M)?$)/i.test(request.model) ? { think: false } : {}),
                keep_alive: '30s',
                tools: request.tools,
                options: { num_ctx: this.context, num_predict: request.maxTokens ?? 768, temperature: request.temperature }
            })
        });

        if (!response.ok) {
            throw new Error(`Ollama Error: ${response.statusText}`);
        }

        return response;
    }

    // Rooms share this adapter. A stream owns the slot until its last chunk or cancellation.
    private tail = Promise.resolve();
    private async acquire() {
        const previous = this.tail;
        let release!: () => void;
        this.tail = new Promise<void>(resolve => {release = resolve});
        await previous;
        return release;
    }
    async complete(request: CompletionRequest): Promise<CompletionResponse> {
        const release = await this.acquire();
        try { return await this.completeOnce(request); } finally { release(); }
    }
    private async completeOnce(request: CompletionRequest): Promise<CompletionResponse> {
        const start = Date.now();
        const response = await this.post(request, false);
        const data = await response.json();
        const latency = Date.now() - start;

        let toolCalls;
        if (data.message.tool_calls) {
            toolCalls = data.message.tool_calls.map((tc: any) => ({
                name: tc.function.name,
                params: tc.function.arguments
            }));
        }

        return {
            content: data.message.content || '',
            toolCalls,
            usage: {
                prompt: data.prompt_eval_count || 0,
                completion: data.eval_count || 0
            },
            latency
        };
    }

    async *stream(request: CompletionRequest): AsyncIterable<string> {
        const release = await this.acquire();
        try { yield* this.readStream(request); } finally { release(); }
    }
    private async *readStream(request: CompletionRequest): AsyncIterable<string> {
        const response = await this.post(request, true);
        if (!response.body) throw new Error("No response body for stream.");

        // HTTP chunks can end inside a UTF-8 sequence or anywhere in an NDJSON record.
        const reader = response.body.getReader();
        const decoder = new TextDecoder('utf-8', { fatal: true });
        let pending = '';
        try {
            while (true) {
                const { done, value } = await reader.read();
                pending += decoder.decode(value, { stream: !done });
                const records = pending.split('\n');
                pending = done ? '' : records.pop()!;
                for (const record of records) {
                    if (!record.trim()) continue;
                    const frame = JSON.parse(record);
                    if (frame.error) throw new Error('Ollama stream failed');
                    const delta = frame.message?.content;
                    if (typeof delta === 'string' && delta) yield delta;
                    if (frame.done === true) return;
                }
                if (done) throw new Error('Ollama stream ended before completion');
            }
        } finally {
            await reader.cancel().catch(() => {});
            reader.releaseLock();
        }
    }
}
