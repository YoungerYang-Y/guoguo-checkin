const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');

// ---------- 静态结构：C1 一页到底 ----------
test('报表C1：无双视图切换、控件一行、骨架与禁用态齐全', () => {
  const wxml = fs.readFileSync(path.join(root, 'pages/report/report.wxml'), 'utf8');
  const wxss = fs.readFileSync(path.join(root, 'pages/report/report.wxss'), 'utf8');
  const detailCss = fs.readFileSync(path.join(root, 'pages/report-detail/report-detail.wxss'), 'utf8');

  // 周期类型与翻页合并进同一 .control-bar
  const bar = wxml.indexOf('class="control-bar"');
  const types = wxml.indexOf('class="type-tabs"');
  const nav = wxml.indexOf('class="period-nav"');
  const barEnd = wxml.indexOf('<!-- 加载态', bar);
  assert.ok(bar >= 0 && types > bar && nav > types && nav < barEnd, '周期类型与翻页未合并到同一行');

  // 双视图切换已取消
  assert.ok(!wxml.includes('view-tabs') && !wxml.includes('switchView'), '仍残留报表/对比双视图切换');
  assert.ok(!wxml.includes('sample-banner') && !wxml.includes('sample-mark'), '仍残留警示条');

  // 加载骨架（复用全局 .sk-line）
  assert.ok(wxml.includes('class="loading-block"') && wxml.includes('class="sk-line sk-w55"'), '加载骨架缺失');

  // 四段结构：结论区 → 三人条形 → 雷达 → 建议，且雷达区可被详情页定位
  const conclusion = wxml.indexOf('class="conclusion-label"');
  const member = wxml.indexOf('class="member-row"');
  const radar = wxml.indexOf('id="radar-section"');
  const advice = wxml.indexOf('class="advice-block"');
  assert.ok(conclusion >= 0 && member > conclusion && radar > member && advice > radar, '四段结构顺序错误');
  assert.ok(wxml.includes('wx:if="{{hasData}}"'), '雷达/建议缺少有数据守门');
  assert.ok(wxml.includes('class="detail-entry"'), '详情文字入口缺失');

  // 样本不足走进度引导，不铺 0 矩阵
  assert.ok(wxml.includes('{{progress.needDays}}') && wxml.includes('{{progress.pct}}'), '样本不足进度引导缺失');
  assert.ok(wxml.includes('{{item.barPct}}') && wxml.includes('{{item.barLabel}}'), '三人横向条形未绑定数据');

  // 翻页禁用态口径与日历页一致（is-disabled，不是旧 disabled）
  assert.ok(wxml.includes('canNext ? \'\' : \'is-disabled\''), 'next 禁用态口径错误');
  assert.ok(wxml.includes('canPrev ? \'\' : \'is-disabled\''), 'prev 禁用态口径错误');
  assert.ok(wxss.includes('.nav-btn.is-disabled'), '禁用态样式缺失');
  assert.ok(!wxss.includes('.nav-btn.disabled'), '旧禁用态类未清除');

  // 裸色收口：两个页面 WXSS 不得出现无 var 包裹的独立裸色
  const bare = css => css.split('\n').filter(l => l.includes('#') && !l.includes('var('));
  assert.equal(bare(wxss).length, 0, '报表页仍有裸色: ' + bare(wxss).join(' | '));
  assert.equal(bare(detailCss).length, 0, '详情页仍有裸色: ' + bare(detailCss).join(' | '));

  // 字号归阶、无野值
  assert.ok(wxss.includes('.control-bar') && wxss.includes('.focus-hero'), '控件行/结论区样式缺失');
  assert.ok(!wxss.includes('font-size: 22rpx') && !wxss.includes('font-size: 48rpx') && !wxss.includes('font-size: 52rpx'), '报表页字号未归阶');
  assert.ok(!detailCss.includes('font-size: 22rpx'), '详情页字号未归阶');
});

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
