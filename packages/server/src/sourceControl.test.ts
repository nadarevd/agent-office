import { parseGraph, parseStatus } from './sourceControl';

it('preserves the staged and working states of the same path and reads rename pairs', () => {
    expect(parseStatus('## build/1.2.5...origin/build/1.2.5\0MM Sources/UI.swift\0R  new name.swift\0old name.swift\0?? notes.txt\0'))
        .toEqual({
            branch: 'build/1.2.5...origin/build/1.2.5',
            changes: [
                { path: 'Sources/UI.swift', index: 'M', worktree: 'M' },
                { path: 'new name.swift', from: 'old name.swift', index: 'R', worktree: ' ' },
                { path: 'notes.txt', index: '?', worktree: '?' }
            ]
        });
});

it('preserves graph connectors and returns commit metadata separately from rails', () => {
    const commit = ['* ', 'abc123', 'abc', 'Developer', '2025-01-01', 'HEAD -> build/1.2.5', 'Update controls'].join('\x1f');
    expect(parseGraph(commit + '\n|\\\n')).toEqual([
        { rail: '* ', id: 'abc123', short: 'abc', author: 'Developer', date: '2025-01-01', refs: 'HEAD -> build/1.2.5', subject: 'Update controls' },
        { rail: '|\\' }
    ]);
});
