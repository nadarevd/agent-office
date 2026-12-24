import { MemoryStore } from '../memory/MemoryStore';
import { wantsVisualEvidence } from './MeadowResearch';

it.each([
    ['Research SwiftUI animation performance', false],
    ['Compare the Liquid Glass screenshots', true],
    ['Text-only research on where screenshots help the design', false],
    ['Review visual examples without screenshots', false]
])('selects the browser only for a visual task (%s)', (request, visual) => {
    expect(wantsVisualEvidence(request)).toBe(visual);
});

it('transfers a running research task to Maya once and preserves the findings', async () => {
    const store = new MemoryStore();
    await store.initialize(':memory:');
    try {
        const task = await store.createTask('Compare Liquid Glass bars', 'olivia');
        await store.assignTask(task, 'olivia');
        await store.handOffResearch(task, 'olivia', 'maya', 'Findings from Olivia');
        await expect(store.handOffResearch(task, 'olivia', 'maya', 'Retry')).rejects.toThrow();
        expect(await store.getTasks()).toEqual([
            expect.objectContaining({ id: task, assigned_to: 'maya', status: 'review', result: 'Findings from Olivia' })
        ]);
    } finally {
        await store.close();
    }
});
