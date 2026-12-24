"""Constrained Swift regression worker. Only reviewed inputs and transformations may run."""
import hashlib
import json
from pathlib import Path
import subprocess as sp
import tempfile

SOURCE = 'Meadow/Meadow/Models/ProfileLinks.swift'
TEST = 'Meadow/MeadowTests/ProfileLinksTests.swift'
REVIEWED = '00d8274a127a9dd22fea1f134536e2d64b2351ae5771ecfbafa911d9af8354e6'
# The same assertions are run as a standalone Foundation program and packaged for XCTest.
CASES = [
    ('UppercaseWWW', 'ProfileLinks.displayHost(URL(string: "https://WWW.Example.com/a")!)', '"Example.com"'),
    ('NestedQueryURL', 'ProfileLinks.website("example.com/?next=https://other.example").url?.absoluteString', '"https://example.com/?next=https://other.example"'),
    ('LowercaseWWW', 'ProfileLinks.displayHost(URL(string: "https://www.example.com")!)', '"example.com"'),
    ('KeepSubdomain', 'ProfileLinks.displayHost(URL(string: "https://music.example.com")!)', '"music.example.com"'),
    ('BareDomain', 'ProfileLinks.website(" example.com ").url?.absoluteString', '"https://example.com"'),
    ('KeepHTTP', 'ProfileLinks.website("http://example.org").url?.absoluteString', '"http://example.org"'),
    ('RejectFTP', 'ProfileLinks.website("ftp://example.org").canSave', 'false'),
    ('RejectSpaces', 'ProfileLinks.website("not valid").canSave', 'false'),
    ('RejectCredentials', 'ProfileLinks.website("https://user@example.org").canSave', 'false'),
    ('BareWithPort', 'ProfileLinks.website("example.org:8080").url?.absoluteString', '"https://example.org:8080"'),
]
RULES = {
    'UppercaseWWW': ('host.hasPrefix("www.")', 'host.lowercased().hasPrefix("www.")'),
    'NestedQueryURL': ('trimmed.contains("://")', r'trimmed.range(of: #"^[A-Za-z][A-Za-z0-9+.-]*://"#, options: .regularExpression) != nil'),
}


def digest(b):
    return hashlib.sha256(b).hexdigest()


def check(source, tmp):
    program = tmp/'main.swift'
    program.write_text('import Foundation\n' + '\n'.join(
        f'if {expr} != {expected} {{ print("{name}") }}' for name, expr, expected in CASES))
    binary = tmp/'checks'
    sp.run(['/usr/bin/nice','-n','15','/usr/bin/swiftc','-j','1',str(source),str(program),'-o',str(binary)],
           check=True, timeout=75, stdout=sp.DEVNULL, stderr=sp.PIPE)
    profile = '(version 1)(allow default)(deny network*)(deny file-write*)(deny process-fork)'
    output = sp.check_output(['/usr/bin/sandbox-exec','-p',profile,str(binary)],timeout=8,
                             env={'PATH':'/usr/bin:/bin','HOME':str(tmp),'LANG':'en_US.UTF-8'},stderr=sp.PIPE)
    return output.decode().splitlines()


def investigate(root, commit, progress):
    git = ['/usr/bin/git','--git-dir='+str(root/'source.git')]
    def read(path):
        return sp.check_output(git+['show',commit+':'+path],timeout=10)
    original = read(SOURCE)
    if digest(original) != REVIEWED:
        return {'status':'Needs source review','base':commit}
    folder = root/'candidates'/commit
    folder.mkdir(parents=True,exist_ok=True)
    record = folder/'candidate.json'
    if record.exists():
        prior = json.loads(record.read_text())
        live = sp.check_output(['/usr/bin/git','-C',str(folder/'worktree'),'diff',
                                '--no-ext-diff','--no-textconv','--',SOURCE,TEST],timeout=10)
        if digest(commit.encode()+b'\0'+live)!=prior['id'] or live!=prior['patch'].encode():
            return {'status':'Worktree changed. Review required.','base':commit}
        return prior
    progress('investigating')
    with tempfile.TemporaryDirectory(dir=folder) as temp:
        tmp = Path(temp)
        base = tmp/'ProfileLinks.swift'
        base.write_bytes(original)
        failures = check(base,tmp)
        if not failures or not set(failures).issubset(RULES):
            return {'status':'No eligible reproducible failure','base':commit}
        progress('implementing')
        tree = folder/'worktree'
        if tree.exists():
            return {'status':'Existing worktree requires inspection','base':commit}
        def run(args):
            sp.run(args,check=True,timeout=40,stdout=sp.DEVNULL,stderr=sp.PIPE)
        run(git+['worktree','add','--detach','--no-checkout',str(tree),commit])
        wt = ['/usr/bin/git','-C',str(tree)]
        run(wt+['sparse-checkout','set','--no-cone','/'+SOURCE,'/'+TEST])
        run(wt+['read-tree','-mu','HEAD'])
        source, tests = tree/SOURCE, tree/TEST
        if source.is_symlink() or tests.is_symlink() or source.read_bytes()!=original or tests.read_bytes()!=read(TEST):
            raise ValueError('Unexpected checkout')
        fixed = original.decode()
        additions = []
        for name, expr, expected in CASES:
            if name not in failures:
                continue
            before, after = RULES[name]
            if fixed.count(before)!=1:
                raise ValueError('Unexpected edit site')
            fixed = fixed.replace(before,after)
            additions.append(f'    func testOffice{name}() {{\n        XCTAssertEqual({expr}, {expected})\n    }}\n')
        source.write_text(fixed)
        marker = 'final class ProfileLinksTests: XCTestCase {'
        if tests.read_text().count(marker)!=1:
            raise ValueError('Missing test class')
        tests.write_text(tests.read_text().replace(marker,marker+'\n\n'+'\n'.join(additions)))
        progress('testing')
        run(['/usr/bin/swiftc','-frontend','-parse',str(tests)])
        if check(source,tmp):
            raise ValueError('Regression check failed')
        run(wt+['diff','--check'])
        patch = sp.check_output(wt+['diff','--no-ext-diff','--no-textconv','--',SOURCE,TEST],timeout=10)
        if not patch or len(patch)>16000:
            raise ValueError('Unexpected patch')
        sp.run(wt+['apply','--reverse','--check','-'],input=patch,check=True,timeout=10)
        identity = digest(commit.encode()+b'\0'+patch)
        (folder/'review.patch').write_bytes(patch)
        result = dict(status='Awaiting approval',id=identity,base=commit,failed=failures,
                      count=len(CASES),patch=patch.decode())
        record.write_text(json.dumps(result))
        return result
