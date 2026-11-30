// 建议面板与能量表的纯 HTML 渲染（无 DOM 依赖，可在 Node 测试）。样式在 aspen-advice.css（ink-vivid）。
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
export const SEVERITY_ZH = {critical: '严重', warn: '警告', suggest: '建议', info: '提示'};
export const CATEGORY_ZH = {convergence: '收敛与运行', 'thermo/phase': '物性与相态', reaction: '反应', units: '单位', energy: '能量', 'heat-integration': '热集成', 'data-completeness': '数据完整性', 'lca-readiness': 'LCA 就绪度'};
export const STATE_ZH = {ok: '正常', warning: '有警告', error: '有错误', unknown: '未知'};
export const CONFIDENCE_ZH = {verified: '直接读数', heuristic: '经验推断'};
const GROUP_META = [
  ['heating', '外部加热', ''],
  ['cooling', '外部冷却', ''],
  ['shaft_work', '轴功', ''],
  ['internal_exchange', '内部换热', '不计入净值'],
  ['overall', '净值（带符号）', '加热+冷却+轴功'],
];
const kw = v => (v === null || v === undefined ? '—' : Number(v).toLocaleString('en-US', {maximumFractionDigits: 3}));
const signOf = v => (v === null || v === undefined || v === 0 ? '' : v < 0 ? '-' : '+');

export function resolvePointer(path, docs = {}) {
  const m = /^(probe-summary|graph|roles)\.json#(\/.*)?$/.exec(String(path || ''));
  if (!m) return {ok: false, why: '不是“文件名#JSON Pointer”的形式', highlight: null, value: undefined};
  const key = { 'probe-summary': 'summary', graph: 'graph', roles: 'roles' }[m[1]];
  const doc = docs[key];
  if (!doc) return {ok: false, why: `没上传 ${m[1]}.json，无法解析这条证据`, highlight: null, value: undefined};
  const parts = (m[2] || '').split('/').slice(1).map(x => x.replace(/~1/g, '/').replace(/~0/g, '~'));
  let cur = doc;
  for (const p of parts) {
    if (cur !== null && typeof cur === 'object' && p in cur) cur = cur[p];
    else return {ok: false, why: `路径在 ${m[1]}.json 里找不到：“${p}”`, highlight: null, value: undefined};
  }
  const [a, b] = parts;
  let highlight = null;
  if (m[1] === 'probe-summary') {
    if (a === 'blocks' && /^\d+$/.test(b)) highlight = doc.blocks?.[+b]?.id ?? null;
    else if ((a === 'energy_gaps' || a === 'unverified_paths') && /^\d+$/.test(b)) highlight = doc[a]?.[+b]?.block ?? null;
  } else if (m[1] === 'graph') {
    if (a === 'blocks' && /^\d+$/.test(b)) highlight = doc.blocks?.[+b]?.id ?? null;
    else if (a === 'streams' && /^\d+$/.test(b)) highlight = doc.streams?.[+b]?.id ?? null;
  } else if (m[1] === 'roles') {
    if ((a === 'blocks' || a === 'streams') && b) highlight = b;
  }
  if (highlight === 'global') highlight = null;
  return {ok: true, value: cur, highlight, why: null};
}

export function adviceHTML(advice, docs = null) {
  if (!advice.items.length) return '<div class="advice-panel"><h3>模型建议</h3><p class="advice-empty">没有发现需要提醒的问题。这不等于模型没有问题：规则只覆盖探针读到的字段。</p></div>';
  return '<div class="advice-panel"><h3>模型建议</h3><ol class="advice-list">' + advice.items.map(it => `<li class="advice-item" data-severity="${esc(it.severity)}" data-rule="${esc(it.rule)}" data-confidence="${esc(it.confidence)}" data-target="${esc(it.target)}" tabindex="0">
<header><span class="advice-sev">${esc(SEVERITY_ZH[it.severity])}</span> <strong>${esc(it.title_zh)}</strong>
${it.confidence === 'heuristic' ? '<span class="confidence-tag">推断</span>' : ''}
<span class="advice-meta">${esc(CATEGORY_ZH[it.category] || it.category)} · ${it.target === 'global' ? '整体' : esc(it.target)} · ${esc(CONFIDENCE_ZH[it.confidence])}</span></header>
<p>${esc(it.detail_zh)}</p><p class="advice-action"><b>建议：</b>${esc(it.action_zh)}</p>
<details><summary>证据（${it.evidence.length}）</summary><ul>${it.evidence.map(e => {
    const resolved = docs ? resolvePointer(e.path, docs) : null;
    const hl = resolved?.highlight;
    return `<li class="ev-item" data-path="${esc(e.path)}"${hl ? ` data-highlight="${esc(hl)}"` : ''}><code>${esc(e.path)}</code> = <code>${esc(JSON.stringify(e.value))}${e.unit ? ' ' + esc(e.unit) : ''}</code>${hl ? `<span class="ev-hl">指向 ${esc(hl)}</span>` : resolved && !resolved.ok ? `<span class="ev-hl">${esc(resolved.why)}</span>` : ''}</li>`;
  }).join('')}</ul></details></li>`).join('') + '</ol></div>';
}

function energyKpisHTML({totals}) {
  const t = totals || {};
  return `<div class="energy-kpis">${GROUP_META.map(([k, label, note]) => {
    const g = t[k] || {};
    const incomplete = g.complete === false;
    const extra = [note, incomplete ? '仅供参考' : ''].filter(Boolean).join(' · ');
    return `<article class="energy-kpi" data-group="${k}" data-complete="${incomplete ? 'false' : 'true'}">
      <span class="energy-kpi-label">${label}</span>
      <strong class="energy-kpi-value">${kw(g.kW)}</strong>
      <span class="energy-kpi-unit">kW${extra ? ' · ' + extra : ''}</span>
    </article>`;
  }).join('')}</div>`;
}

function niceMax(x) {
  if (!(x > 0) || !Number.isFinite(x)) return 1;
  const e = 10 ** Math.floor(Math.log10(x));
  const n = x / e;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * e;
}
const GROUP_COLOR = {
  heating: 'var(--energy-heating)',
  cooling: 'var(--energy-cooling)',
  shaft_work: 'var(--energy-shaft-work)',
  internal_exchange: 'var(--energy-internal-exchange)',
  overall: 'var(--energy-overall)',
};
const GROUP_LABEL = {heating: '外部加热', cooling: '外部冷却', shaft_work: '轴功', internal_exchange: '内部换热', overall: '净值'};

function energyBarsHTML({totals, totalsComplete}) {
  const t = totals || {};
  const steps = [['heating', '外部加热'], ['cooling', '外部冷却'], ['shaft_work', '轴功']];
  let run = 0;
  const rows = [];
  for (const [k, label] of steps) {
    const g = t[k] || {};
    const v = g.kW;
    const from = run;
    if (v != null) run += v;
    rows.push({k, label, v, from, to: v != null ? from + v : from, incomplete: g.complete === false || v == null, kind: 'delta'});
  }
  const ov = t.overall || {};
  rows.push({k: 'overall', label: '净值（带符号）', v: ov.kW, from: 0, to: ov.kW == null ? 0 : ov.kW, incomplete: ov.complete === false || ov.kW == null || totalsComplete === false, kind: 'total'});
  const nums = rows.flatMap(r => r.v == null ? [0] : [r.from, r.to, 0]);
  const minV = Math.min(...nums);
  const maxV = Math.max(...nums);
  const extent = niceMax(Math.max(Math.abs(minV), Math.abs(maxV), 1e-9));
  const lo = minV < 0 ? -extent : 0;
  const hi = maxV > 0 ? extent : extent;
  const left = 132, right = 56, top = 18, plotW = 520, rowH = 36, axisH = 24;
  const height = top + rows.length * rowH + axisH + 8;
  const width = left + plotW + right;
  const xOf = v => left + plotW * (v - lo) / (hi - lo || 1);
  const zeroX = xOf(0);
  const ticks = [];
  const step = niceMax((hi - lo) / 4);
  for (let v = Math.ceil(lo / step) * step; v <= hi + step / 2; v = Math.round((v + step) * 1e6) / 1e6) ticks.push(v);
  const tickSvg = ticks.map(v => {
    const x = xOf(v);
    return `<line x1="${x}" x2="${x}" y1="${top - 4}" y2="${top + rows.length * rowH}" stroke="var(--line-soft)" stroke-width="1"/>
<text class="chart-tick" x="${x}" y="${top + rows.length * rowH + 16}" text-anchor="middle">${v === 0 ? '0' : kw(v)}</text>`;
  }).join('');
  const bars = rows.map((r, i) => {
    const y = top + i * rowH + 8;
    const x1 = xOf(r.from), x2 = xOf(r.to);
    const bx = Math.min(x1, x2), bw = Math.max(Math.abs(x2 - x1), r.v == null ? 0 : 2);
    const valX = r.v == null ? xOf(r.from) + 8 : (x2 >= x1 ? x2 + 8 : x2 - 8);
    const anchor = r.v == null || x2 >= x1 ? 'start' : 'end';
    const inc = r.incomplete ? ' is-incomplete' : '';
    const bar = r.v == null ? '' : `<rect class="wf-bar" data-group="${r.k}" x="${bx}" y="${y}" width="${bw}" height="20" rx="3" fill="${GROUP_COLOR[r.k]}"/>`;
    return `<g class="wf-row${inc}" data-group="${r.k}">
<text class="wf-label" x="${left - 10}" y="${y + 15}" text-anchor="end">${r.label}</text>
${bar}
<text class="wf-val" x="${valX}" y="${y + 15}" text-anchor="${anchor}">${r.v == null ? '—' : (r.kind === 'delta' && r.v > 0 ? '+' : '') + kw(r.v) + ' kW'}</text></g>`;
  }).join('');
  const connectors = rows.filter(r => r.kind === 'delta' && r.v != null).slice(0, -1).map((r, i) => {
    const y1 = top + i * rowH + 28, y2 = top + (i + 1) * rowH + 8;
    const x = xOf(r.to);
    return `<line class="wf-connect" x1="${x}" y1="${y1}" x2="${x}" y2="${y2}"/>`;
  }).join('');
  const inn = t.internal_exchange || {};
  const innInc = inn.complete === false || inn.kW == null;
  const innLo = inn.kW != null && inn.kW < 0 ? -niceMax(Math.abs(inn.kW)) : 0;
  const innHi = inn.kW != null && inn.kW > 0 ? niceMax(Math.abs(inn.kW)) : (innLo < 0 ? 0 : niceMax(1));
  const eLeft = 48, eRight = 64, ePlot = 400, eTop = 8, eH = 56, eWidth = eLeft + ePlot + eRight;
  const eX = v => eLeft + ePlot * (v - innLo) / (innHi - innLo || 1);
  const eStep = niceMax((innHi - innLo) / 4);
  const eTicks = [innLo];
  for (let v = innLo + eStep; v < innHi - eStep * 0.25; v = Math.round((v + eStep) * 1e6) / 1e6) eTicks.push(v);
  if (eTicks[eTicks.length - 1] !== innHi) eTicks.push(innHi);
  const eTickSvg = eTicks.map(v => {
    const x = eX(v);
    const last = v === innHi;
    const first = v === innLo;
    const label = v === 0 ? '0' : kw(v);
    const anchor = last ? 'start' : first ? 'middle' : 'middle';
    const lx = last ? x + 4 : x;
    return `<line x1="${x}" x2="${x}" y1="${eTop + 2}" y2="${eTop + 26}" stroke="${last || first ? 'var(--ink)' : 'var(--line-soft)'}" stroke-width="${last || first ? 1.8 : 1}"/>
<text class="chart-tick${last ? ' exchange-max' : ''}" x="${lx}" y="${eTop + 42}" text-anchor="${anchor}">${label}${last ? ' kW' : ''}</text>`;
  }).join('');
  const eBar = inn.kW == null ? '' : `<rect class="exchange-bar" data-group="internal_exchange" x="${Math.min(eX(0), eX(inn.kW))}" y="${eTop + 6}" width="${Math.max(Math.abs(eX(inn.kW) - eX(0)), 2)}" height="16" rx="3" fill="var(--energy-internal-exchange)"/>`;
  const exchange = `<div class="exchange-panel${innInc ? ' is-incomplete' : ''}" data-group="internal_exchange">
<div class="exchange-head"><strong>内部换热</strong><span class="exchange-callout">不计入净值 · 尺度不同</span></div>
<p class="exchange-kpi">${kw(inn.kW)} <span>kW</span></p>
<svg class="exchange-axis" viewBox="0 0 ${eWidth} ${eH}" width="100%" preserveAspectRatio="xMidYMid meet" aria-label="内部换热尺度 ${kw(innLo)} 至 ${kw(innHi)} kW">
<line x1="${eX(innLo)}" x2="${eX(innHi)}" y1="${eTop + 14}" y2="${eTop + 14}" stroke="var(--ink)" stroke-width="1.2"/>
${eTickSvg}${eBar}
</svg>
<p class="exchange-caption">本条尺度是 ${kw(innLo)} 至 ${kw(innHi)} kW，不能与上方净值瀑布图的 ${kw(lo === 0 ? 0 : lo)} 至 ${kw(hi)} kW 比长短。</p>
</div>`;
  return `<div class="energy-bars" role="img" aria-label="净值构成瀑布图（kW，不含内部换热）">
<p class="chart-caption">净值构成（加热 + 冷却 + 轴功，不含内部换热）· 共用尺度 ${kw(lo === 0 ? 0 : lo)} 至 ${kw(hi)} kW</p>
<svg class="waterfall" viewBox="0 0 ${width} ${height}" width="100%" preserveAspectRatio="xMidYMid meet">
${tickSvg}
<line class="zero-line" x1="${zeroX}" x2="${zeroX}" y1="${top - 4}" y2="${top + rows.length * rowH}" />
<text class="chart-tick zero-label" x="${zeroX}" y="${top - 6}" text-anchor="middle">0</text>
${connectors}${bars}
</svg>
${exchange}
</div>`;
}

function rowGroup(r) {
  if (r.empty || (r.kW == null && (r.value === null || r.value === undefined))) return null;
  if (r.hint === 'exchanged') return 'internal_exchange';
  if (r.label === 'work' || r.hint === 'work') return 'shaft_work';
  if (r.kW == null) return null;
  return r.kW >= 0 ? 'heating' : 'cooling';
}

function blockEnergyHTML({rows}) {
  const by = new Map();
  for (const r of rows || []) {
    if (!by.has(r.block)) by.set(r.block, {block: r.block, type: r.type, status: r.status, items: []});
    const g = by.get(r.block);
    g.type = r.type; g.status = r.status;
    const group = rowGroup(r);
    if (group && r.kW != null) g.items.push({group, kW: r.kW, label: r.label});
  }
  const list = [...by.values()].map(b => {
    const total = b.items.reduce((s, it) => s + Math.abs(it.kW), 0);
    return {...b, total, signed: b.items.reduce((s, it) => s + it.kW, 0)};
  }).sort((a, b) => b.total - a.total || a.block.localeCompare(b.block));
  const max = Math.max(...list.map(b => b.total), 1e-9);
  const body = list.map(b => {
    const segs = b.items.map(it => {
      const pct = 100 * Math.abs(it.kW) / max;
      return `<span class="bbar-seg" data-group="${it.group}" style="width:${pct}%" title="${GROUP_LABEL[it.group]} ${kw(it.kW)} kW"></span>`;
    }).join('');
    const detail = b.items.length ? b.items.map(it => `${GROUP_LABEL[it.group]} ${kw(it.kW)}`).join('，') : '无负荷';
    return `<div class="bbar" data-node="${esc(b.block)}" data-status="${esc(b.status)}" tabindex="0">
<span class="bbar-id">${esc(b.block)}</span>
<span class="bbar-type">${esc(b.type)}</span>
<span class="state-badge" data-state="${esc(b.status)}">${esc(STATE_ZH[b.status] || b.status)}</span>
<div class="bbar-track" aria-hidden="true">${segs}</div>
<span class="bbar-val">${b.items.length ? kw(b.signed) + ' kW' : '—'}<small>${esc(detail)}</small></span>
</div>`;
  }).join('');
  return `<div class="block-energy"><h4>各块能量</h4>
<p class="energy-note">按 |kW| 从大到小，颜色与合计一致，看得出哪些块在拉动合计。缺失为 —，不当 0。</p>
${body || '<p class="energy-note">没有块能量读数。</p>'}
</div>`;
}

function energyTableHTML({rows, totals, totalsComplete}, caption = '') {
  const t = totals || {};
  const body = rows.map(r => `<tr data-status="${esc(r.status)}"><td>${esc(r.block)}</td><td>${esc(r.type)}</td><td><span class="state-badge" data-state="${esc(r.status)}">${esc(STATE_ZH[r.status] || r.status)}</span></td><td>${esc(r.label)}</td>
<td class="num">${r.value === null ? '—' : esc(r.value)}</td><td>${esc(r.unit)}</td><td class="num">${kw(r.kW)}</td><td>${r.verified === null ? '' : `<span class="verify-badge" data-verified="${r.verified ? '1' : '0'}">${r.verified ? '已验证' : '未验证'}</span>`}</td></tr>`).join('');
  const tot = [['外部加热', 'heating'], ['外部冷却', 'cooling'], ['轴功', 'shaft_work'], ['内部换热（不计入外购）', 'internal_exchange'], ['净值（加热+冷却+轴功，不含内部换热）', 'overall']]
    .map(([label, k]) => `<tr data-group="${k}"><th scope="row" colspan="6">${label}</th><td class="num">${kw((t[k] || {}).kW)}</td><td></td></tr>`).join('');
  const cap = caption ? `<caption>${caption}</caption>` : '';
  return `<div class="table-scroll"><table class="energy-table">${cap}<thead><tr><th>块</th><th>类型</th><th>状态</th><th>项目</th><th>原生值</th><th>单位</th><th>kW</th><th>读取</th></tr></thead><tbody>${body}</tbody><tfoot>${tot}${totalsComplete ? '' : '<tr><td colspan="8">合计不完整：有块缺读数或单位无法换算，合计仅供参考。</td></tr>'}</tfoot></table></div>`;
}

const ENERGY_NOTE = 'kW 由原生单位换算；缺失为 —，不当 0。净值是带符号的代数和，不是总能耗。内部换热单列，不计入净值。';

export function energySummaryHTML(energy) {
  return `<section class="energy-panel"><h3>能量合计</h3>
<p class="energy-note">${ENERGY_NOTE}</p>
${energyKpisHTML(energy)}${energyBarsHTML(energy)}${blockEnergyHTML(energy)}</section>`;
}

export function energyHTML({rows, totals, totalsComplete}) {
  return `<section class="energy-panel"><h3>能量合计</h3>
<p class="energy-note">${ENERGY_NOTE}</p>
${energyKpisHTML({totals})}
${energyBarsHTML({totals, totalsComplete})}
${blockEnergyHTML({rows})}
${energyTableHTML({rows, totals, totalsComplete}, "逐块能量表")}</section>`;
}

export function headerHTML(result, advice) {
  const S = result.summary, c = advice.counts;
  const inputs = [['probe-summary', result.names.summary], ['graph', result.names.graph], ['roles', result.names.roles]].map(([k, v]) => `${k}：${v ? esc(v) : '未提供'}`).join('　');
  const counts = [['critical', '严重'], ['warn', '警告'], ['suggest', '建议'], ['info', '提示']]
    .map(([k, label]) => `<li data-sev="${k}"><b>${c[k] ?? 0}</b> ${label}</li>`).join('');
  return `<section class="advice-head"><div class="advice-head-row"><h2>${esc(S.model.file)}</h2>
<span class="state-badge" data-state="${esc(S.status.state)}">${esc(STATE_ZH[S.status.state])}</span></div>
<p class="advice-files">${inputs}${S.migrated_from ? '　（旧版 aspen-probe/1，已在浏览器里升级）' : ''}</p>
<ul class="advice-counts">${counts}</ul>
${result.warnings.map(w => `<p class="advice-note">${esc(w)}</p>`).join('')}</section>`;
}

export function skippedHTML(advice) {
  const sk = advice.skipped || [];
  if (!sk.length) return '';
  const groups = new Map();
  for (const s of sk) {
    const miss = (s.missing_inputs || []).join(',');
    const key = miss || '_engine';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(s);
  }
  const title = key => {
    if (key === 'graph') return '因为没上传 graph.json，所以跳过了这些检查：';
    if (key === 'roles') return '因为没上传 roles.json，所以跳过了这些检查：';
    if (key === 'graph,roles') return '因为没上传 graph.json 和 roles.json，所以跳过了这些检查：';
    return '引擎还跳过了：';
  };
  const body = [...groups].map(([key, rows]) => `<div class="skip-group" data-skip="${esc(key)}"><b>${title(key)}</b><ul>${rows.map(s => `<li><code>${esc(s.rule)}</code> ${esc(s.reason_zh)}</li>`).join('')}</ul></div>`).join('');
  return `<section class="advice-skipped"><h3>跳过的检查</h3>${body}</section>`;
}

/** 最长路径分层 + 重心排序。仅在有 graph 时用于绘图。 */
export function layoutFlowsheet(graph, summary) {
  const nodes = new Map();
  const edges = [];
  const blocks = graph?.blocks || [];
  blocks.forEach((b, i) => nodes.set(b.id, {id: b.id, kind: 'block', type: b.type, layer: 0, ord: i}));
  const streams = graph?.streams || [];
  for (const s of streams) {
    let a = s.from, z = s.to;
    if (a === 'BOUNDARY') { a = `in:${s.id}`; nodes.set(a, {id: a, kind: 'in', sid: s.id, layer: 0, ord: nodes.size}); }
    if (z === 'BOUNDARY') { z = `out:${s.id}`; nodes.set(z, {id: z, kind: 'out', sid: s.id, layer: 0, ord: nodes.size}); }
    if (nodes.has(a) && nodes.has(z)) edges.push({id: s.id, a, z, back: false, cls: s.class || 'MATERIAL'});
  }
  if (!nodes.size) return {nodes, edges, width: 320, height: 160};
  const adj = new Map([...nodes.keys()].map(k => [k, []]));
  edges.forEach(e => adj.get(e.a)?.push(e));
  const state = new Map();
  const dfs = n => { state.set(n, 1); for (const e of adj.get(n) || []) { if (state.get(e.z) === 1) e.back = true; else if (!state.get(e.z)) dfs(e.z); } state.set(n, 2); };
  [...nodes.keys()].filter(k => k.startsWith('in:')).concat([...nodes.keys()]).forEach(k => { if (!state.get(k)) dfs(k); });
  const fwd = edges.filter(e => !e.back);
  for (let it = 0; it < nodes.size; it++) {
    let ch = false;
    for (const e of fwd) { const l = nodes.get(e.a).layer + 1; if (nodes.get(e.z).layer < l) { nodes.get(e.z).layer = l; ch = true; } }
    if (!ch) break;
  }
  const maxL = Math.max(...[...nodes.values()].map(n => n.layer), 0);
  const layers = Array.from({length: maxL + 1}, () => []);
  nodes.forEach(n => layers[n.layer].push(n));
  const pos = n => n.row ?? 0;
  layers.forEach(L => L.forEach((n, i) => { n.row = i; }));
  for (let pass = 0; pass < 3; pass++) layers.forEach((L, li) => {
    if (!li) return;
    L.forEach(n => { const ps = fwd.filter(e => e.z === n.id).map(e => pos(nodes.get(e.a))); n.bc = ps.length ? ps.reduce((a, b) => a + b, 0) / ps.length : n.row; });
    L.sort((a, b) => a.bc - b.bc || a.ord - b.ord).forEach((n, i) => { n.row = i; });
  });
  const colW = 152, rowH = 126, W = 120, H = 86, padX = 64, padTop = 48, padBot = 52, outExtra = 22;
  const maxN = Math.max(...layers.map(l => l.length), 1);
  layers.forEach((L, li) => L.forEach(n => {
    n.w = n.kind === 'block' ? W : 14;
    n.h = n.kind === 'block' ? H : 14;
    n.x = padX + li * colW + (n.kind === 'block' ? W / 2 : n.kind === 'out' ? outExtra : 0);
    n.y = padTop + (n.row + (maxN - L.length) / 2) * rowH + H / 2;
  }));
  const width = padX * 2 + Math.max(maxL, 0) * colW + W + outExtra + 28;
  const height = padTop + maxN * rowH + padBot;
  return {nodes, edges, width, height};
}

function blockStatus(summary, id) {
  return summary?.blocks?.find(b => b.id === id)?.status || 'unknown';
}
function blockKw(summary, id) {
  const b = summary?.blocks?.find(x => x.id === id);
  if (!b?.energy?.length) return null;
  const vals = b.energy.map(e => e.kW).filter(v => v != null);
  if (!vals.length) return null;
  return vals.reduce((a, c) => a + c, 0);
}
function attachX(n, towardX) {
  if (n.kind !== 'block') return n.x;
  return towardX >= n.x ? n.x + n.w / 2 : n.x - n.w / 2;
}
function cubicPoint(x0, y0, x1, y1, x2, y2, x3, y3, t) {
  const u = 1 - t, uu = u * u, tt = t * t;
  return {
    x: uu * u * x0 + 3 * uu * t * x1 + 3 * u * tt * x2 + tt * t * x3,
    y: uu * u * y0 + 3 * uu * t * y1 + 3 * u * tt * y2 + tt * t * y3,
  };
}

export function flowsheetHTML(graph, summary, advice) {
  const hasGraph = !!(graph && graph.blocks && graph.blocks.length);
  if (!hasGraph) return '<section class="pfd-panel" id="advice-pfd" hidden></section>';
  const {nodes, edges, width, height} = layoutFlowsheet(graph, summary);
  const targets = new Set((advice?.items || []).map(i => i.target).filter(t => t && t !== 'global'));
  const fromCount = new Map();
  edges.forEach(e => fromCount.set(e.a, (fromCount.get(e.a) || 0) + 1));
  const fromSeen = new Map();
  const edgeSvg = edges.map(e => {
    const a = nodes.get(e.a), z = nodes.get(e.z);
    const heat = e.cls && e.cls !== 'MATERIAL';
    let x1, y1, x2, y2, cx1, cy1, cx2, cy2;
    if (e.back) {
      x1 = a.x; y1 = a.y + a.h / 2; x2 = z.x; y2 = z.y + z.h / 2;
      const midY = Math.max(a.y, z.y) + Math.max(a.h, z.h) / 2 + 36;
      cx1 = x1; cy1 = midY; cx2 = x2; cy2 = midY;
    } else {
      x1 = attachX(a, z.x); y1 = a.y; x2 = attachX(z, a.x); y2 = z.y;
      cx1 = (x1 + x2) / 2; cy1 = y1; cx2 = (x1 + x2) / 2; cy2 = y2;
    }
    const d = `M${x1},${y1} C${cx1},${cy1} ${cx2},${cy2} ${x2},${y2}`;
    const tPos = z.kind === 'out' || a.kind === 'in' ? 0.72 : 0.5;
    const pt = cubicPoint(x1, y1, cx1, cy1, cx2, cy2, x2, y2, tPos);
    const idx = fromSeen.get(e.a) || 0;
    fromSeen.set(e.a, idx + 1);
    const dy = (fromCount.get(e.a) || 1) > 1 ? (idx % 2 === 0 ? -14 : 16) : (e.back ? 16 : -12);
    const lx = pt.x, ly = pt.y + dy;
    const lw = Math.max(24, String(e.id).length * 8 + 12), lh = 18;
    return `<g class="pfd-edge" data-node="${esc(e.id)}"><path d="${d}" fill="none" ${e.back || heat ? 'stroke-dasharray="6 4"' : ''} marker-end="url(#adv-arr)"/>
<g class="pfd-edge-label"><rect x="${lx - lw / 2}" y="${ly - 12}" width="${lw}" height="${lh}" rx="3"/>
<text class="pfd-label" x="${lx}" y="${ly}" text-anchor="middle">${esc(e.id)}</text></g></g>`;
  }).join('');
  const nodeSvg = [...nodes.values()].map(n => {
    if (n.kind !== 'block') {
      return `<g class="pfd-port" data-node="${esc(n.sid)}"><circle cx="${n.x}" cy="${n.y}" r="5.5"/><title>${esc(n.sid)}</title></g>`;
    }
    const st = blockStatus(summary, n.id);
    const cls = ['pfd-node', st === 'warning' ? 'is-warn' : '', st === 'error' ? 'is-error' : ''].filter(Boolean).join(' ');
    const kW = blockKw(summary, n.id);
    const duty = kW == null ? '' : `${kw(kW)} kW`;
    const dutyCls = st === 'error' ? 'pfd-duty is-error' : 'pfd-duty';
    const mark = targets.has(n.id) ? `<text class="pfd-mark" x="${n.x + n.w / 2 - 10}" y="${n.y - n.h / 2 + 14}" text-anchor="middle">◆</text>` : '';
    return `<g data-node="${esc(n.id)}" tabindex="0" role="button" aria-label="块 ${esc(n.id)}，${esc(STATE_ZH[st] || st)}${duty ? '，' + duty : ''}${targets.has(n.id) ? '，有建议' : ''}">
<rect class="${cls}" x="${n.x - n.w / 2}" y="${n.y - n.h / 2}" width="${n.w}" height="${n.h}" rx="10"/>
${mark}
<text class="pfd-id" x="${n.x}" y="${n.y - 10}" text-anchor="middle">${esc(n.id)}</text>
${n.type ? `<text class="pfd-type" x="${n.x}" y="${n.y + 6}" text-anchor="middle">${esc(n.type)}</text>` : ''}
${duty ? `<text class="${dutyCls}" x="${n.x}" y="${n.y + 24}" text-anchor="middle">${duty}</text>` : ''}</g>`;
  }).join('');
  return `<section class="pfd-panel" id="advice-pfd"><h3>流程图</h3>
<p class="energy-note">来自 graph.json。点击一条建议或一条证据，会用红圈高亮对应模块。虚线是回路或非物流。<br>带 ◆ 的块至少有一条建议。能量相关块在框内标出 kW。</p>
<div class="pfd-canvas"><svg viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" style="min-width:${width}px" role="img" aria-label="工艺流程图">
<defs><marker id="adv-arr" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 Z"/></marker></defs>
${edgeSvg}${nodeSvg}</svg></div>
<p class="pfd-legend"><span class="lg-ok">正常</span><span class="lg-warn">警告</span><span class="lg-err">错误</span><span class="lg-hot">选中高亮</span></p>
<p id="advice-hot-caption">点击一条建议或一条证据，会在流程图上高亮对应模块。</p></section>`;
}

export function resultHTML(result, advice, energy) {
  const docs = {summary: result.summary, graph: result.graph, roles: result.roles};
  return headerHTML(result, advice)
    + energySummaryHTML(energy)
    + flowsheetHTML(result.graph, result.summary, advice)
    + skippedHTML(advice)
    + adviceHTML(advice, docs)
    + `<section class="energy-panel energy-table-panel"><h3>逐块能量表</h3>${energyTableHTML(energy)}</section>`;
}
