import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { AppRuntime } from '../src/assembly/AppRuntime.js';
import statsPlugin from '../src/plugins/stats/index.js';

test('stats registers its own help and validates arity and document availability', async () => {
  const runtime = AppRuntime.create();
  const { runner } = runtime;
  assert.deepEqual(await runner.run('stats'), ['error: unknown command: stats']);
  runtime.activatePlugin(statsPlugin);
  assert.match((await runner.run('help')).join('\n'), /^stats\s+Count leaves/m);
  assert.deepEqual(await runner.run('dir'), ['error: unknown command: dir']);
  assert.deepEqual(await runner.run('stats extra'), ['error: usage: stats']);
  assert.deepEqual(await runner.run('stats'), ["error: no document. use 'init' or 'read' first"]);

  await runner.run('init');
  assert.deepEqual(await runner.run('stats'), ['(total 0, containers 0)']);
  await runner.run('create g outer');
  await runner.run('create g inner in outer');
  assert.deepEqual(await runner.run('stats'), ['(total 0, containers 2)']);
});

test('stats follows depth-first order and preserves the document, save point and both history stacks', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'svg-stats-history-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const path = join(root, 'saved.svg');
  const runtime = AppRuntime.create();
  runtime.activatePlugin(statsPlugin);
  const { runner, editor } = runtime;
  await runner.run('init');
  await runner.run('create g layer');
  await runner.run('create circle c 1 2 3');
  await runner.run('create text title 0 0 "Title" in layer');
  await runner.run('create g nested in layer');
  await runner.run('create rect r 1 2 3 4 in nested');
  await editor.save(path);
  const saved = editor.viewDocument();

  await runner.run('create text caption 2 3 "Caption"');
  const original = ['text: 2  rect: 1  circle: 1  (total 4, containers 2)'];
  const reordered = ['circle: 1  text: 2  rect: 1  (total 4, containers 2)'];
  assert.deepEqual(await runner.run('stats'), original);
  await runner.run('back c');
  assert.deepEqual(await runner.run('stats'), reordered);
  assert.deepEqual(await runner.run('undo'), ['circle#c z-order restored']);
  const document = editor.viewDocument();
  const before = editor.getTreeState();
  assert.deepEqual(before.savedDocument, saved);
  assert.deepEqual(await runner.run('stats'), original);
  assert.deepEqual(editor.viewDocument(), document);
  assert.deepEqual(editor.getTreeState(), before);
  assert.equal(editor.currentPath, path);

  assert.deepEqual(await runner.run('undo'), ['text#caption creation undone']);
  assert.deepEqual(editor.viewDocument(), saved);
  assert.deepEqual(await runner.run('redo'), ['text#caption created']);
  assert.deepEqual(editor.viewDocument(), document);
  assert.deepEqual(await runner.run('redo'), ['circle#c sent to back']);
  assert.deepEqual(await runner.run('stats'), reordered);
});
