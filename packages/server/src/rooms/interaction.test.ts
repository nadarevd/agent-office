import { advance, clear, destination, places, recipients, route, seat, Zone } from './interaction';
import { MemoryStore } from '../memory/MemoryStore';

const team = [{ id: 'alice', name: 'Alice' }, { id: 'bob', name: 'Bob' }];

it('distinguishes directions from discussion and negated instructions', () => {
    expect(destination('Can you meet me at the meeting room?')).toBe('meeting');
    expect(destination('Alice, go to the studio')).toBe('desks');
    expect(destination('Join me in the research area')).toBe('research');
    expect(destination('Go to the collaboration area')).toBe('lounge');
    expect(destination('Head over to the kitchen')).toBe('pantry');
    expect(destination('Go back to your respective offices and do your research')).toBe('home');
    expect(destination('Everyone, return to your work areas')).toBe('home');
    expect(destination('Olivia, come here')).toBe('meeting');
    expect(destination('Do not meet me in the meeting room')).toBeUndefined();
    expect(destination('Can we redecorate the meeting room?')).toBeUndefined();
});

it('keeps ordinary conversation to one responder and honors explicit directions', () => {
    expect(recipients('what are status from everybody?',team,false)).toEqual(['alice','bob']);
    expect(recipients('anyone else?',team,false,'Alice')).toEqual(['bob']);
    expect(recipients('Bob, please update everyone',team,false)).toEqual(['bob']);
    expect(recipients('hi', team, false)).toEqual(['alice']);
    expect(recipients('what about our roadmap?', team, false)).toEqual(['bob']);
    expect(recipients('why?', team, false, 'Bob')).toEqual(['bob']);
    expect(recipients('@Alice, head to the pantry', team, true)).toEqual(['alice']);
    expect(recipients('meet me at the meeting room', team, true)).toEqual(['alice', 'bob']);
});

it('routes all hires via clear aisles and stays still after arrival', () => {
    const zones = Object.keys(places) as Zone[];
    for (const start of zones) for (const end of zones) for (let i = 0; i < 7; i++) {
        const agent = { ...seat(start, i), direction: 'down' };
        const goal = seat(end, i);
        const path = route(agent, goal, i);
        for (let tick = 0; tick < 80 && path.length; tick++) {
            const { x, y } = agent;
            advance(agent, path);
            expect(Math.abs(agent.x - x) + Math.abs(agent.y - y)).toBe(1);
            if(path.length) expect(clear(agent.x,agent.y)).toBe(true);
        }
        expect(path).toEqual([]);
        advance(agent, path);
        expect(agent).toMatchObject(goal);
    }
});

it('restores a bounded chat transcript in chronological order', async () => {
    const store = new MemoryStore();
    await store.initialize(':memory:');
    try {
        for (let i = 0; i < 85; i++) await store.saveChat({ sender: 'User', text: String(i) });
        const history = await store.recentChat();
        expect(history).toHaveLength(80);
        expect(history[0]).toEqual({ sender: 'User', text: '5' });
        expect(history.at(-1)).toEqual({ sender: 'User', text: '84' });
    } finally {
        await store.close();
    }
});

it('keeps archived decisions out of the active notes budget', async () => {
    const store = new MemoryStore();
    await store.initialize(':memory:');
    try {
        for (let i = 0; i < 5; i++) expect(await store.pin('Decision', 'x'.repeat(500))).toBe(true);
        expect(await store.pin('Preference', 'y'.repeat(500))).toBe(false);
        await store.archive(1);
        expect(await store.pin('Preference', 'y'.repeat(500))).toBe(true);
        expect((await store.notes()).at(-1)).toMatchObject({id:1,active:0});
    } finally {
        await store.close();
    }
});
