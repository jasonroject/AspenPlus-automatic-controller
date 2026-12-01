// Pure helpers for the generic research-workspace v1 (no DOM).
// HTL archive is an explicit example mode; probe/import stay on existing session keys.
import {readSession} from './workspace-session.mjs';
import {readAdviceBundle, describeDocs, schemaKind} from './advice-bundle-session.mjs';
import {balance} from './universal-core.mjs';

export const MODE_KEY = 'process-studio-workspace-mode-v1';

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);

export function normalizeModeState(state) {
  if (!object(state) || state.version !== 1) return null;
  if (!['empty', 'generic', 'htl-example'].includes(state.mode)) return null;
  const name = state.projectName;
  return {version: 1, mode: state.mode, projectName: typeof name === 'string' || name == null ? name : null, savedAt: Number.isFinite(state.savedAt) ? state.savedAt : null};
}

export function readMode(storages) {
  const list = storages || [typeof sessionStorage !== 'undefined' ? sessionStorage : null, typeof localStorage !== 'undefined' ? localStorage : null];
  for (const storage of list) {
    if (!storage) continue;
    try {
      const state = normalizeModeState(JSON.parse(storage.getItem(MODE_KEY)));
      if (state) return state;
    } catch { /* try the next store */ }
  }
  return null;
}

export function writeMode(mode, {projectName = null, storages} = {}) {
  const state = normalizeModeState({version: 1, mode, projectName, savedAt: Date.now()});
  if (!state) return false;
  const list = storages || [typeof sessionStorage !== 'undefined' ? sessionStorage : null, typeof localStorage !== 'undefined' ? localStorage : null];
  let ok = false;
  const payload = JSON.stringify(state);
  for (const storage of list) {
    if (!storage) continue;
    try { storage.setItem(MODE_KEY, payload); ok = true; } catch { try { storage.removeItem(MODE_KEY); } catch {} }
  }
  return ok;
}

export function hasImportedProject(session) {
  const project = session && session.project;
  if (!object(project) || project.schema_version !== 1) return false;
  const tables = ['cases', 'streams', 'blocks', 'inventory', 'factors'];
  return tables.some(k => Array.isArray(project[k]) && project[k].length > 0) || Boolean(String(project.meta?.name || '').trim());
}

export function hasProbeSummary(bundle) {
  return Boolean(bundle && (bundle.docs || []).some(d => schemaKind(d && d.data) === 'summary'));
}

export function resolveWorkspaceMode({search = '', hash = '', modeState = null, hasProject = false, hasBundle = false} = {}) {
  const q = new URLSearchParams(String(search || '').replace(/^\?/, ''));
  const h = String(hash || '').replace(/^#/, '');
  if (h) {
    const hq = new URLSearchParams(h.includes('=') ? h : '');
    if (hq.get('example') === 'htl') return 'htl-example';
  }
  const example = q.get('example');
  if (example === 'htl') return 'htl-example';
  if (q.get('mode') === 'empty') return 'empty';
  if (example === 'probe' || q.get('mode') === 'generic' || q.get('from') === 'import' || q.get('from') === 'workspace') {
    return (hasProject || hasBundle || example === 'probe') ? 'generic' : 'empty';
  }
  if (modeState && modeState.mode === 'htl-example') return 'htl-example';
  if (hasProject || hasBundle || (modeState && modeState.mode === 'generic')) return (hasProject || hasBundle) ? 'generic' : 'empty';
  return 'empty';
}

export function inspectSources({session, bundle} = {}) {
  const project = session && session.project ? session.project : null;
  const kinds = describeDocs(bundle && bundle.docs);
  return {
    project: hasImportedProject(session) ? project : null,
    bundle: hasProbeSummary(bundle) ? bundle : null,
    hasProject: hasImportedProject(session),
    hasBundle: hasProbeSummary(bundle),
    hasGraph: Boolean(kinds.graph),
    hasRoles: Boolean(kinds.roles),
    kinds,
  };
}

export function workspaceHeading({mode, project, summary, zh = false} = {}) {
  if (mode === 'htl-example') return zh ? '木质素水热液化 · 示例项目' : 'Lignin hydrothermal liquefaction · example';
  if (mode !== 'generic') return zh ? '过程工作台' : 'Process workspace';
  const fromMeta = String(project?.meta?.name || '').trim();
  const fromModel = String(summary?.model?.file || '').trim();
  return fromMeta || fromModel || (zh ? '未命名项目' : 'Untitled project');
}

function present(value) {
  return value !== null && value !== undefined && String(value).trim() !== '';
}

export function hasDeclaredProduct(project) {
  return Boolean((project?.cases || []).some(row => present(row && row.product_rate)));
}

export function lcaDisclosure(project, {zh = false} = {}) {
  const missing = [];
  if (!project) missing.push('project', 'factors', 'product', 'functional_unit');
  else {
    if (!Array.isArray(project.factors) || !project.factors.length) missing.push('factors');
    if (!hasDeclaredProduct(project)) missing.push('product');
    if (!present(project.meta && project.meta.functional_unit)) missing.push('functional_unit');
  }
  if (!missing.length) return {ready: true, missing, message: null};
  const labels = zh
    ? {factors: '影响因子', product: '声明产品', functional_unit: '功能单位', project: '导入的过程表'}
    : {factors: 'impact factors', product: 'a declared product', functional_unit: 'a functional unit', project: 'imported process tables'};
  const need = [...new Set(missing.filter(k => k !== 'project'))].map(k => labels[k]);
  const message = zh
    ? `完整足迹只在同时提供影响因子、声明产品和功能单位后显示。当前缺少：${need.join('、') || labels.project}。本站不会编造这些数据。`
    : `A complete footprint is shown only when you supply impact factors, a declared product, and a functional unit. Missing: ${need.join(', ') || labels.project}. This site will not invent them.`;
  return {ready: false, missing, message};
}

export function importedBalances(project) {
  if (!project || !Array.isArray(project.cases) || !project.cases.length) {
    return {available: false, results: [], message: 'No imported cases are available for mass or energy balances.'};
  }
  return {available: true, message: null, results: project.cases.map(c => ({id: c.id, balance: balance(project, c)}))};
}

export function loadWorkspaceSources(storages) {
  const sessionStores = storages && storages.session ? storages.session : (typeof sessionStorage !== 'undefined' ? sessionStorage : null);
  const bundleStores = storages && storages.bundle;
  const session = sessionStores ? readSession(sessionStores) : null;
  const bundle = bundleStores ? readAdviceBundle(bundleStores) : readAdviceBundle();
  const modeState = readMode(storages && storages.mode);
  return {session, bundle, modeState, ...inspectSources({session, bundle})};
}
