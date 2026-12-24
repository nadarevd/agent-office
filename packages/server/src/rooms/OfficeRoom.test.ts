import { OfficeRoom } from './OfficeRoom';
import { MemoryStore } from '../memory/MemoryStore';
import { adapter } from '../runtime';

jest.mock('../runtime', () => ({
    data: '.', knowledge: () => '', provider: 'ollama',
    models: { chat: 'chat-test', task: 'task-test', round: 'round-test' },
    adapter: { complete: jest.fn(), stream: jest.fn() }
}));

it('answers without a manual step, walks independently of inference, and never shows decision notes', async () => {
    const initialize = MemoryStore.prototype.initialize;
    jest.spyOn(MemoryStore.prototype, 'initialize').mockImplementation(function (this: MemoryStore) {
        return initialize.call(this, ':memory:');
    });
    const room = new OfficeRoom();
    const register = jest.spyOn(room, 'onMessage');
    const broadcast = jest.spyOn(room, 'broadcast').mockImplementation(() => {});
    const send = jest.fn();
    const client = { send };
    const complete = jest.mocked(adapter.complete);
    const reply = (content: string) => ({ content, usage: { prompt: 0, completion: 0 }, latency: 1 });
    room.setPatchRate(0);
    try {
        await room.onCreate({});
        room.setSimulationInterval();
        const handler = (name: string) => register.mock.calls.find(([type]) => type === name)![1] as Function;
        handler('chat')(client, { text: 'Can you meet me at the meeting room?' });
        for (let i = 0; i < 100; i++) await room.update(100);
        expect(room.state.agents.get('alice')).toMatchObject({ x: 5, y: 8, action: 'idle' });
        expect(room.state.agents.get('bob')).toMatchObject({ x: 10, y: 8, action: 'idle' });
        expect(complete).not.toHaveBeenCalled();

        if (!('stream' in adapter)) throw Error('Expected local adapter');
        const stream = jest.mocked(adapter.stream);
        stream.mockImplementationOnce(async function* () {
            yield '<thi';
            yield 'nk>private';
            yield '</think>Hi';
            yield ' Denis!';
        });
        handler('chat')(client, { text: 'Alice, hello' });
        await room.update(100);
        await new Promise(resolve => setImmediate(resolve));
        expect(stream).toHaveBeenCalledWith(expect.objectContaining({ model: 'chat-test' }));
        expect(broadcast).toHaveBeenCalledWith('chat-preview', { sender: 'Alice', text: 'Hi' });
        expect(broadcast).toHaveBeenLastCalledWith('chat-preview', { sender: 'Alice', text: '' });
        expect(broadcast).toHaveBeenCalledWith('chat', { sender: 'Alice', text: 'Hi Denis!' });
        expect(room.state.agents.get('alice')!.thought).toBe('Hi Denis!');

        stream.mockImplementationOnce(async function* () {
            yield 'partial';
            throw Error('Connection interrupted');
        });
        handler('chat')(client, { text: 'Alice, again' });
        await room.update(100);
        await new Promise(resolve => setImmediate(resolve));
        expect(broadcast).toHaveBeenLastCalledWith('chat-preview', { sender: 'Alice', text: '' });
        expect(broadcast).not.toHaveBeenCalledWith('chat', { sender: 'Alice', text: 'partial' });

        complete.mockResolvedValueOnce(reply(JSON.stringify({
            action: 'talk', target: 'Denis', message: 'What shall we discuss?', thought: 'private'
        })));
        handler('step')(client);
        await room.update(100);
        await new Promise(resolve => setImmediate(resolve));
        expect(complete).toHaveBeenLastCalledWith(expect.objectContaining({ model: 'round-test' }));
        expect(broadcast).toHaveBeenCalledWith('chat', { sender: 'Alice', text: 'What shall we discuss?' });
        expect(JSON.stringify(broadcast.mock.calls)).not.toContain('private');
        await handler('sync')(client);
        await handler('sync')(client);
        expect(send.mock.calls.filter(([type]) => type === 'chat-history')).toHaveLength(1);
    } finally {
        await room.onDispose();
        jest.restoreAllMocks();
    }
});
