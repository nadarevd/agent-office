import { execFile } from 'node:child_process';
import { lstat, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const separator = '\x1f';

async function directory(path: string) {
    return (await lstat(path).catch(() => undefined))?.isDirectory() === true;
}

export async function repositories(root: string | undefined, company: string) {
    if (!root || !/^[a-z0-9-]+$/.test(company)) return [];
    const folder = resolve(root, company);
    if (!(await directory(folder))) return [];
    const entries = await readdir(folder, { withFileTypes: true });
    const candidates = entries.filter(entry => entry.isDirectory() && /^[a-z0-9][a-z0-9._-]*$/i.test(entry.name));
    const results = await Promise.all(candidates.map(async entry => ({
        name: entry.name,
        valid: await directory(join(folder, entry.name, '.git'))
    })));
    return results.filter(entry => entry.valid).map(entry => entry.name).sort();
}

async function git(path: string, ...args: string[]) {
    const { stdout } = await run('git', [
        '--no-pager', '--literal-pathspecs', '-C', path, '-c', 'safe.directory=' + path,
        '-c', 'core.fsmonitor=false', '-c', 'core.untrackedCache=false', '-c', 'core.hooksPath=/dev/null',
        '-c', 'core.quotepath=false', '-c', 'diff.submodule=short', ...args
    ], {
        timeout: 10000,
        maxBuffer: 2 * 1024 * 1024,
        env: { PATH: process.env.PATH, LANG: 'C.UTF-8', GIT_CONFIG_NOSYSTEM: '1',
            GIT_CONFIG_GLOBAL: '/dev/null', GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0',
            GIT_NO_LAZY_FETCH: '1', GIT_ALLOW_PROTOCOL: '' }
    });
    return stdout;
}

export function parseStatus(output: string) {
    const [header, ...records] = output.split('\0');
    const changes: { path: string; from?: string; index: string; worktree: string }[] = [];
    for (let i = 0; i < records.length && records[i]; i++) {
        const record = records[i];
        const index = record[0];
        const worktree = record[1];
        const path = record.slice(3);
        const from = /[RC]/.test(index + worktree) ? records[++i] : undefined;
        changes.push({ path, from, index, worktree });
    }
    return { branch: header.replace(/^## /, '').replace(/^No commits yet on /, ''), changes };
}

export function parseGraph(output: string) {
    return output.trimEnd().split('\n').filter(Boolean).map(line => {
        const [rail, id, short, author, date, refs, subject] = line.split(separator);
        return id ? { rail, id, short, author, date, refs, subject } : { rail };
    });
}

const patchOptions = ['--no-ext-diff', '--no-textconv', '--no-color', '--ignore-submodules=all'];
export async function inspectRepository(root: string, company: string, repo: string, query: {
    ref?: unknown; file?: unknown; section?: unknown; commit?: unknown;
}) {
    if (!(await repositories(root, company)).includes(repo)) return;
    const path = resolve(root, company, repo);
    const config = await git(path, 'config', '--local', '--list', '--name-only', '--null', '--no-includes');
    if (config.split('\0').some(key => /^(?:filter\.|include(?:if)?\.|core\.worktree$)/i.test(key)))
        throw Error('Unsupported checkout configuration');

    if (typeof query.commit === 'string' && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(query.commit)) {
        const patch = await git(path, 'show', ...patchOptions, '--format=%h %s%n%an · %cs%n', query.commit, '--');
        return { patch: patch.slice(0, 36000), truncated: patch.length > 36000 };
    }
    if (typeof query.file === 'string' && query.file.length <= 4096 && !query.file.includes('\0') &&
        (query.section === 'staged' || query.section === 'working')) {
        const status = parseStatus(await git(path, 'status', '--porcelain=v1', '-z', '--branch', '--untracked-files=all', '--ignore-submodules=all'));
        const change = status.changes.find(entry => entry.path === query.file && entry.index !== '?');
        if (!change) return;
        const patch = await git(path, 'diff', ...patchOptions, ...(query.section === 'staged' ? ['--cached'] : []),
            '--', change.path, ...(change.from ? [change.from] : []));
        return { patch: patch.slice(0, 36000), truncated: patch.length > 36000 };
    }

    const [status, refs] = await Promise.all([
        git(path, 'status', '--porcelain=v1', '-z', '--branch', '--untracked-files=all', '--ignore-submodules=all'),
        git(path, 'for-each-ref', '--count=150', '--sort=-committerdate', '--format=%(refname)%00%(committerdate:short)%00%(symref)', 'refs/heads', 'refs/remotes')
    ]);
    const branches = refs.trimEnd().split('\n').filter(Boolean).flatMap(row => {
        const [ref, date, symbolic] = row.split('\0');
        return symbolic ? [] : [{ ref, date, name: ref.replace(/^refs\/(heads|remotes)\//, '') }];
    });
    const selected = branches.find(branch => branch.ref === query.ref);
    const { branch, changes } = parseStatus(status);
    const graph = branches.length || !status.startsWith('## No commits yet') ?
        await git(path, 'log', '--graph', '--date-order', '--no-color', '--decorate=short', '--max-count=80',
            '--format=%x1f%H%x1f%h%x1f%an%x1f%cs%x1f%D%x1f%s',
            ...(selected ? [selected.ref] : ['--branches', '--remotes', 'HEAD']), '--').catch(() => '') : '';
    return { branch, changes: changes.slice(0, 500), changeCount: changes.length, branches, graph: parseGraph(graph) };
}
