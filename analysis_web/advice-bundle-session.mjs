// Shared probe/advice bundle for the research workspace and the advice page.
// Reuses the existing {name, data} docs shape (schema, not filename). No new file format.
export const ADVICE_BUNDLE_KEY = 'process-studio-advice-bundle-v1';

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const PROBE = new Set(['aspen-probe/1', 'aspen-probe/1.1']);
const GRAPH = 'aspen-model-graph/1';
const ROLES = 'aspen-roles/1';
const ADVICE = 'aspen-advice/1';

export function schemaKind(data) {
  const sch = data && data.schema;
  if (PROBE.has(sch)) return 'summary';
  if (sch === GRAPH) return 'graph';
  if (sch === ROLES) return 'roles';
  if (sch === ADVICE) return 'advice';
  return null;
}

export function describeDocs(docs) {
  const kinds = {};
  for (const d of docs || []) {
    const k = schemaKind(d && d.data);
    if (k && !kinds[k]) kinds[k] = d.name || k;
  }
  return kinds;
}

function normalize(state) {
  if (!object(state) || state.version !== 1 || !Array.isArray(state.docs) || !state.docs.length) return null;
  const docs = [];
  for (const d of state.docs) {
    if (!object(d) || !object(d.data) || typeof (d.name || '') !== 'string') return null;
    if (!schemaKind(d.data)) return null;
    docs.push({name: d.name || 'unnamed.json', data: d.data});
  }
  if (!docs.some(d => schemaKind(d.data) === 'summary')) return null;
  return {version: 1, docs, source: typeof state.source === 'string' ? state.source : null, savedAt: Number.isFinite(state.savedAt) ? state.savedAt : null};
}

export function readAdviceBundle(storages) {
  const list = storages || [typeof sessionStorage !== 'undefined' ? sessionStorage : null, typeof localStorage !== 'undefined' ? localStorage : null];
  for (const storage of list) {
    if (!storage) continue;
    try {
      const state = normalize(JSON.parse(storage.getItem(ADVICE_BUNDLE_KEY)));
      if (state) return state;
    } catch { /* ignore a damaged slot and try the next store */ }
  }
  return null;
}

export function writeAdviceBundle(docs, {source = null, storages} = {}) {
  const state = normalize({version: 1, docs, source, savedAt: Date.now()});
  if (!state) return false;
  const list = storages || [typeof sessionStorage !== 'undefined' ? sessionStorage : null, typeof localStorage !== 'undefined' ? localStorage : null];
  let ok = false;
  const payload = JSON.stringify(state);
  for (const storage of list) {
    if (!storage) continue;
    try { storage.setItem(ADVICE_BUNDLE_KEY, payload); ok = true; } catch { try { storage.removeItem(ADVICE_BUNDLE_KEY); } catch {} }
  }
  return ok;
}

export function clearAdviceBundle(storages) {
  const list = storages || [typeof sessionStorage !== 'undefined' ? sessionStorage : null, typeof localStorage !== 'undefined' ? localStorage : null];
  for (const storage of list) {
    if (!storage) continue;
    try { storage.removeItem(ADVICE_BUNDLE_KEY); } catch {}
  }
}
