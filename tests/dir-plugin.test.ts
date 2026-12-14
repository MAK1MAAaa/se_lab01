import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { AppRuntime } from '../src/assembly/AppRuntime.js';
import { NodeDirectoryAccess, type DirectoryAccess, type DirectoryEntry } from '../src/plugins/dir/DirectoryAccess.js';
import { DirPlugin } from '../src/plugins/dir/index.js';

class StubDirectory implements DirectoryAccess {
  entries: readonly DirectoryEntry[] = [];
  fail = false;
  readonly requests: string[] = [];

  currentDirectory(): string { return '/work/project'; }

  async list(path: string): Promise<readonly DirectoryEntry[]> {
    this.requests.push(path);
    if (this.fail) throw new Error('permission denied');
    return this.entries;
  }
}

function withDirectory(directory: DirectoryAccess): AppRuntime {
  const runtime = AppRuntime.create();
  runtime.activatePlugin(new DirPlugin(directory));
  return runtime;
}

test('dir works before init and validates arguments before touching the directory', async () => {
  const directory = new StubDirectory();
  const { runner, editor } = withDirectory(directory);
  assert.match((await runner.run('help')).join('\n'), /^dir\s+List entries/m);
  assert.deepEqual(await runner.run('stats'), ['error: unknown command: stats']);
  assert.deepEqual(await runner.run('dir docs'), ['error: usage: dir']);
  assert.deepEqual(directory.requests, []);

  directory.fail = true;
  assert.deepEqual(await runner.run('dir'), ['error: cannot read directory: /work/project']);
  directory.fail = false;
  assert.deepEqual(await runner.run('dir'), ['(empty directory)']);
  assert.deepEqual(directory.requests, ['/work/project', '/work/project']);
  assert.equal(editor.hasDocument, false);
});

test('dir reports "." if the working directory is unavailable and can retry', async (t) => {
  const directory = new StubDirectory();
  t.mock.method(directory, 'currentDirectory', () => {
    throw new Error('working directory removed');
  }, { times: 1 });
  const { runner } = withDirectory(directory);
  assert.deepEqual(await runner.run('dir'), ['error: cannot read directory: .']);
  assert.deepEqual(directory.requests, []);
  assert.deepEqual(await runner.run('dir'), ['(empty directory)']);
  assert.deepEqual(directory.requests, ['/work/project']);
});

test('dir groups and sorts raw names independently of adapter order', async () => {
  const directory = new StubDirectory();
  const { runner } = withDirectory(directory);
  directory.entries = [
    { name: 'a.txt', kind: 'file' }, { name: 'docs', kind: 'directory' },
    { name: '..', kind: 'directory' }, { name: '.', kind: 'directory' },
    { name: 'link', kind: 'other' }, { name: '.env', kind: 'file' },
    { name: '.cache', kind: 'directory' }, { name: 'Z.txt', kind: 'file' },
    { name: 'one\ntwo', kind: 'file' },
  ];
  const expected = [
    '[DIR]  .cache', '[DIR]  docs', '[FILE]  .env', '[FILE]  Z.txt',
    '[FILE]  a.txt', '[FILE]  "one\\ntwo"', '[OTHER]  link',
  ];
  assert.deepEqual(await runner.run('dir'), expected);
  directory.entries = [...directory.entries].reverse();
  assert.deepEqual(await runner.run('dir'), expected);
});

test('successful and failed dir preserve the document, save point and both history stacks', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'svg-dir-history-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const directory = new StubDirectory();
  const { runner, editor } = withDirectory(directory);
  const cwd = process.cwd();
  const path = join(root, 'saved.svg');
  await runner.run('init');
  await runner.run('create rect r 0 0 1 1');
  await editor.save(path);
  const clean = editor.getTreeState();
  assert.deepEqual(await runner.run('dir'), ['(empty directory)']);
  assert.deepEqual(editor.getTreeState(), clean);
  assert.deepEqual(await runner.run('undo'), ['error: undo not allowed after io command']);

  await runner.run('move r 5 0');
  await runner.run('move r 2 0');
  await runner.run('undo');
  const document = editor.viewDocument();
  const dirty = editor.getTreeState();
  for (const fail of [false, true]) {
    directory.fail = fail;
    assert.deepEqual(await runner.run('dir'), [fail ? 'error: cannot read directory: /work/project' : '(empty directory)']);
    assert.deepEqual(editor.viewDocument(), document);
    assert.deepEqual(editor.getTreeState(), dirty);
    assert.equal(editor.currentPath, path);
    assert.equal(process.cwd(), cwd);
  }
  assert.deepEqual(await runner.run('undo'), ['rect#r moved back by (-5,0)']);
  assert.deepEqual(await runner.run('redo'), ['rect#r moved by (5,0)']);
  assert.deepEqual(await runner.run('redo'), ['rect#r moved by (2,0)']);
});

test('Node directory adapter lists immediate entries without following links and reports read errors', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'svg-dir-adapter-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const disk = new NodeDirectoryAccess();
  assert.equal(disk.currentDirectory(), process.cwd());
  let target = root;
  const { runner } = withDirectory({ currentDirectory: () => target, list: path => disk.list(path) });
  assert.deepEqual(await runner.run('dir'), ['(empty directory)']);
  const nested = join(root, 'nested');
  await mkdir(nested);
  await writeFile(join(nested, 'child'), '');
  await writeFile(join(root, '.hidden'), '');
  await symlink(nested, join(root, 'shortcut'), 'junction');
  assert.deepEqual(await runner.run('dir'), ['[DIR]  nested', '[FILE]  .hidden', '[OTHER]  shortcut']);
  target = join(root, '.hidden');
  assert.deepEqual(await runner.run('dir'), [`error: cannot read directory: ${target}`]);
});
