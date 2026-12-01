import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ADVICE_BUNDLE_KEY, readAdviceBundle, writeAdviceBundle, clearAdviceBundle, describeDocs, schemaKind} from '../analysis_web/advice-bundle-session.mjs';

function mem(seed = {}) {
  const m = new Map(Object.entries(seed));
  return {
    getItem: k => (m.has(k) ? m.get(k) : null),
    setItem(k, v) { m.set(k, String(v)); },
    removeItem(k) { m.delete(k); },
  };
}

const summary = {schema: 'aspen-probe/1.1', blocks: []};
const graph = {schema: 'aspen-model-graph/1', blocks: [], streams: []};
const docs = [{name: 'probe-summary.json', data: summary}, {name: 'graph.json', data: graph}];

test('schemaKind identifies docs by schema, not filename', () => {
  assert.equal(schemaKind({schema: 'aspen-probe/1', blocks: []}), 'summary');
  assert.equal(schemaKind({schema: 'aspen-roles/1'}), 'roles');
  assert.equal(schemaKind({schema: 'nope'}), null);
  assert.deepEqual(describeDocs([{name: 'foo.json', data: summary}]), {summary: 'foo.json'});
});

test('write/read prefers sessionStorage then localStorage and requires a probe summary', () => {
  const session = mem();
  const local = mem();
  assert.equal(writeAdviceBundle(docs, {source: 'workspace', storages: [session, local]}), true);
  const state = readAdviceBundle([session, local]);
  assert.equal(state.version, 1);
  assert.equal(state.source, 'workspace');
  assert.equal(state.docs.length, 2);
  assert.equal(JSON.parse(session.getItem(ADVICE_BUNDLE_KEY)).docs[0].name, 'probe-summary.json');
  assert.equal(JSON.parse(local.getItem(ADVICE_BUNDLE_KEY)).source, 'workspace');
  // session takes priority
  local.setItem(ADVICE_BUNDLE_KEY, JSON.stringify({version: 1, source: 'stale', docs: [{name: 'old.json', data: summary}]}));
  assert.equal(readAdviceBundle([session, local]).source, 'workspace');
  assert.equal(writeAdviceBundle([{name: 'only-graph.json', data: graph}], {storages: [session]}), false);
  clearAdviceBundle([session, local]);
  assert.equal(readAdviceBundle([session, local]), null);
});

test('damaged session falls through to localStorage', () => {
  const session = mem({[ADVICE_BUNDLE_KEY]: '{not json'});
  const local = mem();
  writeAdviceBundle(docs, {source: 'advice-upload', storages: [local]});
  const state = readAdviceBundle([session, local]);
  assert.equal(state.source, 'advice-upload');
});
