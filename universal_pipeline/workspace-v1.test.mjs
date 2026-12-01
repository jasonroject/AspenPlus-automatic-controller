import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {
  resolveWorkspaceMode, workspaceHeading, lcaDisclosure, importedBalances,
  inspectSources, hasImportedProject, hasProbeSummary, writeMode, readMode, MODE_KEY,
} from '../analysis_web/workspace-v1.mjs';
import {writeSession, readSession, SESSION_KEY} from '../analysis_web/workspace-session.mjs';
import {writeAdviceBundle, readAdviceBundle, ADVICE_BUNDLE_KEY} from '../analysis_web/advice-bundle-session.mjs';
import {classifyBundle, loadRules, energyRows, applyHeatStreamExchange} from '../analysis_web/aspen-advice.mjs';

const example = JSON.parse(await readFile(new URL('../analysis_web/data/universal-example.json', import.meta.url), 'utf8'));
const probeDir = new URL('../analysis_web/data/aspen-probe-example/', import.meta.url);
const docs = await Promise.all(['probe-summary.json', 'graph.json', 'roles.json'].map(async name => ({
  name, data: JSON.parse(await readFile(new URL(name, probeDir), 'utf8')),
})));

function mem(seed = {}) {
  const m = new Map(Object.entries(seed));
  return {getItem: k => (m.has(k) ? m.get(k) : null), setItem(k, v) { m.set(k, String(v)); }, removeItem(k) { m.delete(k); }};
}

test('empty workspace is the default first-run mode', () => {
  assert.equal(resolveWorkspaceMode({}), 'empty');
  assert.equal(resolveWorkspaceMode({modeState: {version: 1, mode: 'empty'}}), 'empty');
  assert.equal(workspaceHeading({mode: 'empty', zh: true}), '过程工作台');
  assert.equal(workspaceHeading({mode: 'empty', zh: false}), 'Process workspace');
});

test('probe-only load is generic and does not use the lignin title', () => {
  const summary = docs[0].data;
  const mode = resolveWorkspaceMode({hasBundle: true, hasProject: false});
  assert.equal(mode, 'generic');
  const title = workspaceHeading({mode, summary, zh: false});
  assert.match(title, /heatrecovery|Heat|\.bkp/i);
  assert.doesNotMatch(title, /Lignin Hydrothermal Liquefaction/i);
  const lca = lcaDisclosure(null);
  assert.equal(lca.ready, false);
  assert.ok(lca.missing.includes('factors'));
  assert.match(lca.message, /will not invent/i);
});

test('heatrecovery probe energy reuses advice totals (net excludes internal exchange)', async () => {
  const rules = await loadRules();
  const result = classifyBundle(docs, rules);
  const rows = energyRows(result.summary);
  assert.ok(result.graph && result.graph.blocks.length);
  assert.equal(rows.totals.overall.kW, rows.totals.heating.kW + rows.totals.cooling.kW + rows.totals.shaft_work.kW);
  assert.notEqual(rows.totals.internal_exchange.kW, 0);
  const applied = applyHeatStreamExchange(result.summary, result.graph);
  assert.deepEqual(applied.group_totals.overall, result.summary.group_totals.overall);
});

test('import + probe: balances come from imported tables; heading uses the project name', () => {
  const mode = resolveWorkspaceMode({hasProject: true, hasBundle: true});
  assert.equal(mode, 'generic');
  assert.equal(workspaceHeading({mode, project: example, summary: docs[0].data, zh: false}), example.meta.name);
  const balances = importedBalances(example);
  assert.equal(balances.available, true);
  assert.equal(balances.results.length, example.cases.length);
  assert.ok('complete' in balances.results[0].balance);
});

test('HTL example stays an explicit load path, including ?example=htl', () => {
  assert.equal(resolveWorkspaceMode({search: '?example=htl', hasBundle: true}), 'htl-example');
  assert.equal(resolveWorkspaceMode({modeState: {version: 1, mode: 'htl-example'}}), 'htl-example');
  assert.equal(resolveWorkspaceMode({search: '?mode=empty', modeState: {version: 1, mode: 'htl-example'}}), 'empty');
  const title = workspaceHeading({mode: 'htl-example', zh: false});
  assert.match(title, /example/i);
  assert.match(title, /Lignin/i);
});

test('LCA is withheld without factors, product, or functional unit, and complete when they are supplied', () => {
  const bare = structuredClone(example);
  bare.factors = [];
  const noFactors = lcaDisclosure(bare);
  assert.equal(noFactors.ready, false);
  assert.deepEqual(noFactors.missing, ['factors']);
  assert.match(noFactors.message, /impact factors/i);
  assert.match(noFactors.message, /will not invent/i);

  const noProduct = structuredClone(example);
  noProduct.cases = noProduct.cases.map(c => ({...c, product_rate: '', product_low: '', product_high: ''}));
  assert.ok(lcaDisclosure(noProduct).missing.includes('product'));

  const noFu = structuredClone(example);
  noFu.meta.functional_unit = '';
  assert.ok(lcaDisclosure(noFu).missing.includes('functional_unit'));

  const ok = lcaDisclosure(example);
  assert.equal(ok.ready, true);
  assert.equal(ok.message, null);
});

test('session helpers persist mode and recognize existing workspace-session / advice-bundle keys', () => {
  const session = mem();
  const local = mem();
  assert.equal(writeMode('generic', {projectName: example.meta.name, storages: [session, local]}), true);
  assert.equal(readMode([session, local]).mode, 'generic');
  assert.equal(session.getItem(MODE_KEY).includes('generic'), true);

  const tab = mem();
  assert.ok(writeSession(tab, {project: example, calculated: false}));
  assert.equal(hasImportedProject(readSession(tab)), true);

  const bundleStore = mem();
  assert.ok(writeAdviceBundle(docs, {source: 'workspace', storages: [bundleStore]}));
  const bundle = readAdviceBundle([bundleStore]);
  assert.equal(hasProbeSummary(bundle), true);
  const sources = inspectSources({session: readSession(tab), bundle});
  assert.equal(sources.hasProject, true);
  assert.equal(sources.hasBundle, true);
  assert.equal(sources.hasGraph, true);
  assert.equal(tab.getItem(SESSION_KEY).includes('schema_version'), true);
  assert.equal(bundleStore.getItem(ADVICE_BUNDLE_KEY).includes('aspen-probe'), true);
});
