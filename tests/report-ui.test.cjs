const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');

// ---------- 运行时：mock 页面逻辑，验证进度引导与焦点数字兜底 ----------
function makeReport(guoguoValid) {
  const dims = { index: 82, gap: 18, completion: 80, continuity: 85, goal: 75, breadth: 90 };
  const base = {
    valid: guoguoValid, effectiveDays: guoguoValid ? 8 : 1, minDays: 3,
    dims: guoguoValid ? dims : null, delta: 2, trend: 'up',
    advice: { texts: ['多做户外'], low: ['完成率'] }, detail: { doneTotal: 4 },
  };
  return {
    key: '2026-W48', title: '2026年第48周', generatedAt: '2026-11-30T00:00:00.000Z',
    totalDone: 12, fullDays: 3, backfillRate: 8,
    members: {
      guoguo: base,
      papa: Object.assign({}, base, { valid: false, dims: null, effectiveDays: 0 }),
      mama: Object.assign({}, base, { valid: false, dims: null, effectiveDays: 0 }),
    },
    trend: [], highlights: [],
  };
}

function loadPage(guoguoValid) {
  let definition;
  const store = {
    getFamily: () => ({ members: [
      { id: 'guoguo', name: '果果' }, { id: 'papa', name: '爸爸' }, { id: 'mama', name: '妈妈' },
    ] }),
    saveSnapshot: () => {},
  };
  const stats = { buildReport: () => makeReport(guoguoValid) };
  const date = {
    today: () => '2026-11-30', weekStart: () => '2026-11-23',
    monthStart: () => '2026-11-01', yearStart: () => '2026-01-01',
  };
  vm.runInNewContext(fs.readFileSync(path.join(root, 'pages/report/report.js'), 'utf8'), {
    Page(value) { definition = value; },
    getApp: () => ({}), wx: {},
    require(name) {
      if (name === '../../utils/store.js') return store;
      if (name === '../../utils/stats.js') return stats;
      if (name === '../../utils/date.js') return date;
      throw new Error('unexpected module ' + name);
    },
    Date, Math, Number, String, Array, Object,
  }, { filename: path.join(root, 'pages/report/report.js') });
  const page = Object.assign({}, definition, {
    data: structuredClone(definition.data),
    setData(values, callback) { Object.assign(this.data, values); if (callback) callback(); },
  });
  page.onLoad();
  page.build();
  return page;
}

test('报表C1：果果样本有效时焦点取指数，三人条形按指数', () => {
  const good = loadPage(true);
  assert.equal(good.data.focusCard.value, 82, '有效样本应显示果果指数');
  assert.equal(good.data.focusCard.label, '果果本期指数');
  assert.equal(good.data.focusCard.unit, '分');
  assert.equal(good.data.hasData, true);
  assert.equal(good.data.focusCard.hint.includes('完成 12 项'), true, '重点副文案未带本期完成项');
  const gg = good.data.memberCards.find(c => c.id === 'guoguo');
  assert.equal(gg.barPct, 82, '有效样本条形应为指数');
  assert.equal(gg.barLabel, '82');
});

test('报表C1：样本不足走进度引导，三人条形按有效天数，不铺大 0', () => {
  const bad = loadPage(false);
  assert.equal(bad.data.hasData, false);
  assert.equal(bad.data.progress.recorded, 1, '进度已记录天数错误');
  assert.equal(bad.data.progress.minDays, 3, '进度最低天数错误');
  assert.equal(bad.data.progress.needDays, 2, '还差天数错误');
  assert.equal(bad.data.progress.pct, 33, '进度百分比错误');
  assert.equal(bad.data.progress.totalDone, 12, '进度完成项错误');
  const gg = bad.data.memberCards.find(c => c.id === 'guoguo');
  assert.equal(gg.barPct, 33, '样本不足条形应为有效天数占比');
  assert.equal(gg.barLabel, '1/3');
});

test('报表C1：周期类型提供单字短标签，切换一步到位', () => {
  const good = loadPage(true);
  assert.deepEqual(good.data.types.map(t => t.short), ['周', '月', '年'], '周期短标签缺失');
});
