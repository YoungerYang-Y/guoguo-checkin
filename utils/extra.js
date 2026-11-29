// 扩展数据层：体重记录与果果培训费。
// 复用 store.read / store.write，写入会自动触发 cloudstore 的云同步钩子。
const store = require('./store.js');
const D = require('./date.js');

const MEMBERS = [
  { id: 'guoguo', name: '果果', color: '#F58AAE' },
  { id: 'papa', name: '爸爸', color: '#3BA99C' },
  { id: 'mama', name: '妈妈', color: '#F0A93B' },
];

const CHART = { w: 620, h: 300, padL: 64, padT: 18 };

function uid(p) { return p + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function ymOf(y, m) { return y + '-' + D.pad(m); }
function num(v) { return Math.round(Number(v) * 100) / 100; }
function money(v) { return num(v).toFixed(2).replace(/\.00$/, ''); }
function pct(part, total) { return total > 0 ? Math.round(part / total * 1000) / 10 : 0; }
function validYm(s) { return /^\d{4}-\d{2}$/.test(s || ''); }

// ---------- 体重 ----------
function getWeights() { return store.read(store.KEYS.WEIGHTS, []); }

function saveWeight(entry) {
  const ym = entry.ym, memberId = entry.member_id;
  if (!validYm(ym)) return { data: null, error: 'BAD_MONTH' };
  if (!MEMBERS.some(m => m.id === memberId)) return { data: null, error: 'BAD_MEMBER' };
  const has = v => v !== '' && v !== undefined && v !== null;
  const rawW = has(entry.weight) ? num(entry.weight) : null;
  const rawH = has(entry.height) ? num(entry.height) : null;
  const weight = rawW !== null && isFinite(rawW) && rawW > 0 && rawW <= 400 ? rawW : null;
  const height = rawH !== null && isFinite(rawH) && rawH > 0 && rawH <= 250 ? rawH : null;
  if (has(entry.weight) && weight === null) return { data: null, error: 'BAD_WEIGHT' };
  if (has(entry.height) && height === null) return { data: null, error: 'BAD_HEIGHT' };
  if (weight === null && height === null) return { data: null, error: 'EMPTY_VALUE' };
  // 身高只记果果；体重与身高至少填一项，未填的那项保留历史值
  if (height !== null && memberId !== 'guoguo') return { data: null, error: 'HEIGHT_ONLY_CHILD' };
  const list = getWeights();
  const idx = list.findIndex(w => w.member_id === memberId && w.ym === ym);
  const prev = idx >= 0 ? list[idx] : null;
  const now = new Date().toISOString();
  const rec = {
    id: prev ? prev.id : uid('w'),
    member_id: memberId, ym,
    weight: weight !== null ? weight : (prev && prev.weight != null ? prev.weight : null),
    height: height !== null ? height : (prev && prev.height != null ? prev.height : null),
    note: String(entry.note || '').slice(0, 200),
    created_at: prev ? prev.created_at : now,
    updated_at: now,
  };
  if (idx >= 0) list[idx] = rec; else list.push(rec);
  const w = store.write(store.KEYS.WEIGHTS, list);
  return w.error ? w : { data: rec, error: null };
}

function removeWeight(id) {
  const list = getWeights().filter(w => w.id !== id);
  const w = store.write(store.KEYS.WEIGHTS, list);
  return w.error ? w : { data: null, error: null };
}

function weightYears() {
  const set = {};
  getWeights().forEach(w => { set[w.ym.slice(0, 4)] = 1; });
  const years = Object.keys(set).map(Number).sort((a, b) => a - b);
  const cur = Number(D.today().slice(0, 4));
  if (years.indexOf(cur) < 0) years.push(cur);
  return years.sort((a, b) => a - b);
}

function weightTable(year) {
  const all = getWeights();
  return Array.from({ length: 12 }, (_, i) => {
    const ym = ymOf(year, i + 1);
    return {
      ym, label: (i + 1) + '月',
      values: MEMBERS.map(m => {
        const r = all.find(w => w.member_id === m.id && w.ym === ym);
        return { memberId: m.id, value: r ? r.weight : null };
      }),
    };
  });
}

// 把若干条序列转换成 WXML 可直接渲染的线段与圆点（纯 CSS 折线图）
function buildLineChart(labels, series, connectGaps) {
  const values = [];
  series.forEach(s => s.points.forEach(p => { if (p.value !== null) values.push(p.value); }));
  if (!values.length) return { empty: true, segments: [], dots: [], yLabels: [], xLabels: [], gridLines: [], axisCount: 0 };
  // 纵轴固定从 0 起（不向下留白），顶部留 12% 余量避免最高点贴边
  const rawMax = Math.max.apply(null, values);
  const min = 0;
  const max = rawMax > 0 ? rawMax * 1.12 : 2;
  const n = labels.length;
  const xStep = n > 1 ? (CHART.w - 70) / (n - 1) : 0;
  const px = i => CHART.padL + i * xStep;
  const py = v => CHART.padT + (max - v) / (max - min) * CHART.h;

  // 每个节点都标出数值；单序列按点序奇偶错位，多序列按序列错位，
  // 保证相邻标签、以及同一 X 位置上的两条线不会压字
  const multiSeries = series.length > 1;

  const segments = [], dots = [];
  series.forEach((s, si) => {
    let prev = null;
    let lastIdx = -1;
    s.points.forEach((p, i) => { if (p.value !== null) lastIdx = i; });
    s.points.forEach((p, i) => {
      if (p.value === null) { if (!connectGaps) prev = null; return; }
      const x = px(i), y = py(p.value);
      dots.push({
        key: s.id + '-' + i,
        left: x.toFixed(1) + 'rpx', top: y.toFixed(1) + 'rpx',
        color: s.color, value: p.value, label: s.name + ' ' + p.label,
        idx: i,
        isLast: i === lastIdx,
        showLabel: true,
        labelShift: (multiSeries ? si : i) % 2 === 0 ? 'up' : 'down',
      });
      if (prev) {
        const dx = x - prev.x, dy = y - prev.y;
        segments.push({
          key: s.id + '-s' + i,
          left: prev.x.toFixed(1) + 'rpx', top: prev.y.toFixed(1) + 'rpx',
          width: Math.sqrt(dx * dx + dy * dy).toFixed(1) + 'rpx',
          rotate: 'rotate(' + (Math.atan2(dy, dx) * 180 / Math.PI).toFixed(2) + 'deg)',
          color: s.color,
        });
      }
      prev = { x, y };
    });
  });

  const yLabels = [], gridLines = [];
  for (let i = 0; i <= 4; i++) {
    const v = max - (max - min) * i / 4;
    const top = (CHART.padT + CHART.h * i / 4).toFixed(1) + 'rpx';
    yLabels.push({ key: 'y' + i, top, text: v % 1 === 0 ? v.toFixed(0) : v.toFixed(1) });
    gridLines.push({ key: 'g' + i, top });
  }
  const xLabels = labels.map((l, i) => ({ key: 'x' + i, left: px(i).toFixed(1) + 'rpx', text: l }));
  return { empty: false, segments, dots, yLabels, xLabels, gridLines, axisCount: n };
}

// 等间距轴用短标签（22/11），避免长标签在密集轴上互相压住
function ymShort(ym) { return ym.slice(2, 4) + '/' + Number(ym.slice(5, 7)); }
// X 轴标签抽稀：点再多也只留 7 个左右，首尾必留
function thinXLabels(xLabels, n) {
  if (n <= 8) return xLabels;
  const stride = Math.ceil(n / 7);
  return xLabels.filter((_, i) => i % stride === 0 || i === n - 1);
}

// 年度曲线：当年 12 个月 × 三人
function weightYearChart(year, visible) {
  const all = getWeights();
  const labels = Array.from({ length: 12 }, (_, i) => (i + 1) + '月');
  const series = MEMBERS.filter(m => !visible || visible.indexOf(m.id) >= 0).map(m => ({
    id: m.id, name: m.name, color: m.color,
    points: Array.from({ length: 12 }, (_, i) => {
      const ym = ymOf(year, i + 1);
      const r = all.find(w => w.member_id === m.id && w.ym === ym);
      return { value: r ? r.weight : null, label: ym };
    }),
  }));
  return Object.assign({ legend: series.map(s => ({ id: s.id, name: s.name, color: s.color })) }, buildLineChart(labels, series));
}

// 全部记录曲线（等间距）：X 轴只取「有记录的月份」并集，
// 每个记录点均匀铺开；不再用连续月份区间，避免几十个空月把点挤在两端
function weightCrossChart(visible) {
  const all = getWeights().filter(w => !visible || visible.indexOf(w.member_id) >= 0);
  const picked = MEMBERS.filter(mm => !visible || visible.indexOf(mm.id) >= 0);
  // 图例按成员生成，无记录时也保留，用户才知道这张图代表谁
  const legend = picked.map(mm => ({ id: mm.id, name: mm.name, color: mm.color }));
  if (!all.length) return Object.assign({ legend, labels: [], ymList: [] }, buildLineChart([], []));
  const months = [], seen = {};
  all.forEach(w => {
    if (w.weight === null || w.weight === undefined) return;
    if (seen[w.ym]) return;
    seen[w.ym] = 1;
    months.push(w.ym);
  });
  months.sort();
  const labels = months.map(ymShort);
  const series = picked.map(mm => ({
    id: mm.id, name: mm.name, color: mm.color,
    points: months.map(ym => {
      const r = all.find(w => w.member_id === mm.id && w.ym === ym);
      const v = r && r.weight !== null && r.weight !== undefined ? r.weight : null;
      return { value: v, label: ym };
    }),
  }));
  const chart = buildLineChart(labels, series);
  chart.xLabels = thinXLabels(chart.xLabels, months.length);
  chart.legend = legend;
  chart.monthCount = months.length;
  chart.ymList = months;
  return chart;
}

// ---------- 果果身高 ----------
function heightRecords() {
  return getWeights()
    .filter(w => w.member_id === 'guoguo' && w.height !== null && w.height !== undefined && Number(w.height) > 0)
    .slice().sort((a, b) => a.ym.localeCompare(b.ym));
}

function heightYears() {
  const set = {};
  heightRecords().forEach(w => { set[w.ym.slice(0, 4)] = 1; });
  const years = Object.keys(set).map(Number).sort((a, b) => a - b);
  const cur = Number(D.today().slice(0, 4));
  if (years.indexOf(cur) < 0) years.push(cur);
  return years.sort((a, b) => a - b);
}

function heightTable(year) {
  const all = heightRecords();
  return Array.from({ length: 12 }, (_, i) => {
    const ym = ymOf(year, i + 1);
    const r = all.find(w => w.ym === ym);
    return { ym, label: (i + 1) + '月', value: r ? r.height : null };
  });
}

function heightYearChart(year) {
  const all = heightRecords();
  const labels = Array.from({ length: 12 }, (_, i) => (i + 1) + '月');
  const series = [{
    id: 'height', name: '果果身高', color: '#EC5B8C',
    points: Array.from({ length: 12 }, (_, i) => {
      const ym = ymOf(year, i + 1);
      const r = all.find(w => w.ym === ym);
      return { value: r ? r.height : null, label: ym };
    }),
  }];
  return Object.assign({ legend: [{ id: 'guoguo', name: '果果', color: '#EC5B8C' }] }, buildLineChart(labels, series, true));
}

// 全部记录曲线（等间距）：每条身高记录均匀铺开，一条不落
function heightCrossChart() {
  const all = heightRecords();
  if (!all.length) return Object.assign({ legend: [], monthCount: 0 }, buildLineChart([], []));
  const months = all.map(w => w.ym);
  const labels = months.map(ymShort);
  const series = [{
    id: 'height', name: '果果身高', color: '#EC5B8C',
    points: months.map(ym => {
      const r = all.find(w => w.ym === ym);
      return { value: r ? r.height : null, label: ym };
    }),
  }];
  const chart = buildLineChart(labels, series, true);
  chart.xLabels = thinXLabels(chart.xLabels, months.length);
  chart.legend = [{ id: 'guoguo', name: '果果', color: '#EC5B8C' }];
  chart.monthCount = months.length;
  chart.ymList = months;
  return chart;
}

// 年度对比：每年首末身高、年内增长、相对上一年末增长
function heightYearCompare() {
  const all = heightRecords();
  if (!all.length) return { empty: true, rows: [] };
  const byYear = {};
  all.forEach(w => {
    const y = Number(w.ym.slice(0, 4));
    if (!byYear[y]) byYear[y] = [];
    byYear[y].push(w);
  });
  const years = Object.keys(byYear).map(Number).sort((a, b) => a - b);
  let prevLast = null;
  const rows = years.map(y => {
    const arr = byYear[y];
    const first = arr[0], last = arr[arr.length - 1];
    const growth = arr.length > 1 ? num(last.height - first.height) : null;
    const growthNum = growth === null ? 0 : growth;
    const yoy = prevLast !== null ? num(last.height - prevLast) : null;
    prevLast = last.height;
    return {
      year: y, firstYm: first.ym, firstText: num(first.height).toFixed(1),
      lastYm: last.ym, lastText: num(last.height).toFixed(1),
      growth: growth === null ? '—' : (growth >= 0 ? '+' : '') + growth.toFixed(1),
      growthNum,
      yoy: yoy === null ? '—' : (yoy >= 0 ? '+' : '') + yoy.toFixed(1),
      count: arr.length,
    };
  });
  const maxGrowth = Math.max.apply(null, [1].concat(rows.map(r => Math.abs(r.growthNum))));
  rows.forEach(r => {
    r.barHeight = Math.max(8, Math.round(Math.abs(r.growthNum) / maxGrowth * 100));
    r.barColor = r.growthNum >= 0 ? '#EC5B8C' : '#F0A93B';
  });
  return { empty: false, rows, latest: rows[rows.length - 1] };
}

// ---------- 扩展设置 ----------
function getExtraSettings() { return store.read(store.KEYS.EXTRA_SETTINGS, { guoguoBirth: '' }); }
function setGuoguoBirth(ym) {
  const s = getExtraSettings();
  s.guoguoBirth = validYm(ym) ? ym : '';
  const w = store.write(store.KEYS.EXTRA_SETTINGS, s);
  return w.error ? w : { data: s, error: null };
}

module.exports = {
  MEMBERS, money, pct, ymOf,
  getWeights, saveWeight, removeWeight, weightYears, weightTable, weightYearChart, weightCrossChart,
  heightYears, heightTable, heightYearChart, heightCrossChart, heightYearCompare,
  getExtraSettings, setGuoguoBirth,
};
