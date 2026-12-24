import { execFile } from 'node:child_process';
import { constants } from 'node:fs';
import { lstat, open, readdir, realpath } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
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
const patchLimit = 36000;
const patchResult = (patch: string) => ({ patch: patch.slice(0, patchLimit), truncated: patch.length > patchLimit });

async function untrackedPatch(root: string, file: string) {
    const target = resolve(root, file);
    const rel = relative(root, target);
    const label = file.replace(/[\r\n]/g, ' ');
    const header = 'diff --git a/' + label + ' b/' + label + '\nnew file\n';
    if (!rel || rel === '..' || rel.startsWith('..' + sep) || isAbsolute(rel)) return '';
    const info = await lstat(target).catch(() => undefined);
    if (!info?.isFile() || await realpath(target).catch(() => '') !== target)
        return header + 'File contents unavailable\n';
    const handle = await open(target, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    try {
        const opened = await handle.stat();
        if (!opened.isFile() || opened.dev !== info.dev || opened.ino !== info.ino)
            return header + 'File changed while being read\n';
        const buffer = Buffer.alloc(patchLimit);
        const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
        const contents = buffer.subarray(0, bytesRead);
        if (contents.includes(0)) return header + 'Binary file\n';
        const lines = contents.toString('utf8').replace(/\r\n/g, '\n').split('\n');
        if (lines.at(-1) === '') lines.pop();
        return header + '--- /dev/null\n+++ b/' + label + '\n@@ -0,0 +1,' + lines.length + ' @@\n' +
            lines.map(line => '+' + line).join('\n') + (info.size > bytesRead ? '\n…' : '');
    } finally {
        await handle.close();
    }
}
export function parseBranchChanges(output: string) {
    const fields = output.split('\0');
    const changes = [];
    for (let i = 0; fields[i];) {
        const index = fields[i++][0];
        const first = fields[i++];
        const renamed = index === 'R' || index === 'C';
        changes.push({ index, worktree: ' ', path: renamed ? fields[i++] : first, from: renamed ? first : undefined });
    }
    return changes;
}

export async function inspectRepository(root: string, company: string, repo: string, query: {
    ref?: unknown; file?: unknown; folder?: unknown; section?: unknown; commit?: unknown;
}) {
    if (!(await repositories(root, company)).includes(repo)) return;
    const path = resolve(root, company, repo);
    const config = await git(path, 'config', '--local', '--list', '--name-only', '--null', '--no-includes');
    if (config.split('\0').some(key => /^(?:filter\.|include(?:if)?\.|core\.worktree$)/i.test(key)))
        throw Error('Unsupported checkout configuration');
    const [refs, currentRef] = await Promise.all([
        git(path, 'for-each-ref', '--count=150', '--sort=-committerdate', '--format=%(refname)%00%(committerdate:short)%00%(symref)', 'refs/heads', 'refs/remotes'),
        git(path, 'symbolic-ref', '--quiet', 'HEAD').then(result => result.trim()).catch(() => '')
    ]);
    const branches = refs.trimEnd().split('\n').filter(Boolean).flatMap(row => {
        const [ref, date, symbolic] = row.split('\0');
        return symbolic ? [] : [{ ref, date, name: ref.replace(/^refs\/(heads|remotes)\//, '') }];
    });
    const selected = branches.find(branch => branch.ref === query.ref);
    const comparison = selected && selected.ref !== currentRef
        ? await git(path, 'merge-base', 'HEAD', selected.ref).then(result => result.trim() + '..' + selected.ref).catch(() => undefined)
        : undefined;

    if (typeof query.commit === 'string' && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(query.commit)) {
        const patch = await git(path, 'show', ...patchOptions, '--format=%h %s%n%an · %cs%n', query.commit, '--');
        return patchResult(patch);
    }
    const target = query.file ?? query.folder;
    if (typeof target === 'string' && target.length <= 4096 && !target.includes('\0') &&
        ['staged', 'working', 'branch', 'untracked'].includes(String(query.section))) {
        if (query.section === 'branch' && !comparison) return;
        const changes = query.section === 'branch'
            ? parseBranchChanges(await git(path, 'diff', ...patchOptions, '--name-status', '-z', comparison!, '--'))
            : parseStatus(await git(path, 'status', '--porcelain=v1', '-z', '--branch', '--untracked-files=all', '--ignore-submodules=all')).changes;
        const matches = changes.filter(change =>
            (query.file !== undefined ? change.path === target : change.path.startsWith(target + '/')) &&
            (query.section === 'branch' || (query.section === 'untracked' ? change.index === '?' :
                change.index !== '?' && (query.section === 'staged' ? change.index : change.worktree) !== ' ')));
        if (!matches.length) return;
        const subset = matches.slice(0, 30);
        if (query.section === 'untracked') {
            let patch = '';
            for (const { path: file } of subset) {
                patch += await untrackedPatch(path, file) + '\n';
                if (patch.length > patchLimit) break;
            }
            return { ...patchResult(patch), truncated: patch.length > patchLimit || matches.length > subset.length };
        }
        const revisions = query.section === 'branch' ? [comparison!] : query.section === 'staged' ? ['--cached'] : [];
        const paths = subset.flatMap(change => change.from ? [change.path, change.from] : [change.path]);
        const patch = await git(path, 'diff', ...patchOptions, ...revisions, '--', ...paths);
        return { ...patchResult(patch), truncated: patch.length > patchLimit || matches.length > subset.length };
    }

    const status = await git(path, 'status', '--porcelain=v1', '-z', '--branch', '--untracked-files=all', '--ignore-submodules=all');
    const { branch, changes: workingChanges } = parseStatus(status);
    const branchFocus = !!selected && selected.ref !== currentRef;
    const changes = branchFocus
        ? comparison ? parseBranchChanges(await git(path, 'diff', ...patchOptions, '--name-status', '-z', comparison, '--')) : []
        : workingChanges;
    const graph = branches.length || !status.startsWith('## No commits yet') ?
        await git(path, 'log', '--graph', '--date-order', '--no-color', '--decorate=short', '--max-count=80',
            '--format=%x1f%H%x1f%h%x1f%an%x1f%cs%x1f%D%x1f%s',
            selected?.ref ?? (currentRef || 'HEAD'), '--').catch(() => '') : '';
    return { branch, currentRef, branchFocus, canCompare: !!comparison, changes: changes.slice(0, 500), changeCount: changes.length, branches, graph: parseGraph(graph) };
}
