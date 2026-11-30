const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');

// ---------- 静态结构：只检查字面量，避免因正则转义失手 ----------
test('报表视觉B：控件合并一行、加载骨架、本期重点、对比空态与禁用态齐全', () => {
  const wxml = fs.readFileSync(path.join(root, 'pages/report/report.wxml'), 'utf8');
  const wxss = fs.readFileSync(path.join(root, 'pages/report/report.wxss'), 'utf8');
  const detailCss = fs.readFileSync(path.join(root, 'pages/report-detail/report-detail.wxss'), 'utf8');

  // 周期类型与翻页合并进同一 .control-bar
  const bar = wxml.indexOf('class="control-bar"');
  const types = wxml.indexOf('class="type-tabs"');
  const nav = wxml.indexOf('class="period-nav"');
  const barEnd = wxml.indexOf('<!-- 加载态', bar);
  assert.ok(bar >= 0 && types > bar && nav > types && nav < barEnd, '周期类型与翻页未合并到同一行');

  // 加载骨架（复用全局 .sk-line）
  assert.ok(wxml.includes('class="loading-block"') && wxml.includes('class="sk-line sk-w55"'), '加载骨架缺失');

  // 本期重点在概览卡内、四宫格之前
  const overview = wxml.indexOf('本期概览');
  const focus = wxml.indexOf('class="focus-hero"');
  const grid = wxml.indexOf('class="summary-grid"');
  assert.ok(overview >= 0 && focus > overview && grid > focus, '本期重点未置于概览卡内四宫格之前');
  assert.ok(wxml.includes('{{focusCard.value}}') && wxml.includes('{{focusCard.label}}'), '本期重点未绑定数据');

  // 对比视图：有数据才渲染四块内容，否则统一空态
  const compare = wxml.indexOf("view === 'compare'");
  const hasDataGate = wxml.indexOf('wx:if="{{hasData}}"', compare);
  const empty = wxml.indexOf('样本不足，暂不作对比结论', compare);
  assert.ok(compare >= 0 && hasDataGate > compare && empty > hasDataGate, '对比视图缺少有数据守门或统一空态');
  assert.ok(wxml.includes('class="empty-block"') && wxml.includes('class="empty-desc"'), '空态未复用全局组件');

  // 翻页禁用态口径与日历页一致（is-disabled，不是旧 disabled）
  assert.ok(wxml.includes('canNext ? \'\' : \'is-disabled\''), 'next 禁用态口径错误');
  assert.ok(wxml.includes('canPrev ? \'\' : \'is-disabled\''), 'prev 禁用态口径错误');
  assert.ok(wxss.includes('.nav-btn.is-disabled'), '禁用态样式缺失');
  assert.ok(!wxss.includes('.nav-btn.disabled'), '旧禁用态类未清除');

  // 裸色收口：两个页面 WXSS 不得出现无 var 包裹的独立裸色
  const bare = css => css.split('\n').filter(l => l.includes('#') && !l.includes('var('));
  assert.equal(bare(wxss).length, 0, '报表页仍有裸色: ' + bare(wxss).join(' | '));
  assert.equal(bare(detailCss).length, 0, '详情页仍有裸色: ' + bare(detailCss).join(' | '));

  // 新增样式与字号归阶
  assert.ok(wxss.includes('.control-bar') && wxss.includes('.focus-hero'), '合并行/重点样式缺失');
  assert.ok(!wxss.includes('font-size: 22rpx') && !wxss.includes('font-size: 48rpx'), '报表页字号未归阶');
  assert.ok(!detailCss.includes('font-size: 22rpx'), '详情页字号未归阶');
});

// ---------- 运行时：mock 页面逻辑，验证重点数字与样本不足兜底 ----------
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

test('报表视觉B：果果样本有效时本期重点取指数，样本不足退回完成项总数', () => {
  const good = loadPage(true);
  assert.equal(good.data.focusCard.value, 82, '有效样本应显示果果指数');
  assert.equal(good.data.focusCard.label, '果果本期指数');
  assert.equal(good.data.focusCard.unit, '分');
  assert.equal(good.data.hasData, true);
  assert.equal(good.data.focusCard.hint.includes('完成 12 项'), true, '重点副文案未带本期完成项');

  const bad = loadPage(false);
  assert.equal(bad.data.focusCard.value, 12, '样本不足应退回完成项总数');
  assert.equal(bad.data.focusCard.label, '本期完成项');
  assert.equal(bad.data.focusCard.unit, '项');
  assert.equal(bad.data.hasData, false);
  assert.equal(bad.data.focusCard.hint, '样本不足，暂不作指数结论');
});
