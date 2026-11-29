'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const utils = path.resolve(__dirname, '../utils');

function harness() {
  const mem = {}, cache = {};
  const wx = {
    getStorageSync: k => (k in mem ? structuredClone(mem[k]) : ''),
    setStorageSync: (k, v) => { mem[k] = structuredClone(v); },
    removeStorageSync: k => { delete mem[k]; },
  };
  function load(name) {
    if (cache[name]) return cache[name];
    if (name === 'cloudstore.js') return { markDirty() {} };
    const module = { exports: {} };
    vm.runInNewContext(fs.readFileSync(path.join(utils, name), 'utf8'), {
      module, exports: module.exports, wx, Date,
      require: p => load(path.basename(p)),
    });
    cache[name] = module.exports;
    return module.exports;
  }
  const store = load('store.js');
  store.initFamily();
  const seed = load('weight-seed.js');
  seed.ensureSeeded();
  return { extra: load('extra.js'), seed };
}

const px = s => parseFloat(String(s).replace('rpx', ''));

test('身高曲线：全部记录等间距铺开，13 条一条不落', () => {
  const { extra } = harness();
  const chart = extra.heightCrossChart();
  assert.equal(chart.empty, false, '有数据时不应为空态');
  assert.equal(chart.dots.length, 13, '13 条身高记录应全部上曲线');
  assert.ok(chart.dots.every(d => d.value !== null), '等间距轴上不应出现空点');
  assert.ok(chart.dots.every(d => d.showLabel), '单序列每个点都应标注数值');

  // 等间距：相邻点的 X 差值必须一致（容差 0.3rpx）
  const xs = chart.dots.map(d => px(d.left));
  const steps = xs.slice(1).map((x, i) => x - xs[i]);
  const spread = Math.max.apply(null, steps) - Math.min.apply(null, steps);
  assert.ok(spread < 0.3, '相邻点间距应相等，实际步长 ' + steps.map(s => s.toFixed(1)).join(','));
  assert.ok(xs[0] > 0 && xs[xs.length - 1] <= 620, '所有点应落在图表宽度内');
  // 纵轴从 0 起
  assert.equal(chart.yLabels[chart.yLabels.length - 1].text, '0', '身高曲线纵轴底部刻度应为 0');
  assert.ok(Number(chart.yLabels[0].text) > 104.9, '顶部刻度应高于最大实测身高，最高点不贴边');
});

test('体重曲线：每个节点都标注数值', () => {
  const { extra } = harness();
  const chart = extra.weightCrossChart(['guoguo']);
  assert.ok(chart.dots.every(d => d.showLabel), '每个节点都应标出数值');
  assert.equal(chart.yLabels[chart.yLabels.length - 1].text, '0', '体重曲线纵轴底部刻度应为 0');
  const maxV = Math.max.apply(null, chart.dots.map(d => d.value));
  assert.ok(Number(chart.yLabels[0].text) > maxV, '顶部刻度应高于最大实测体重');
});

test('果果与爸爸妈妈分图：各自的轴与成员互不混入', () => {
  const { extra } = harness();
  const guoguo = extra.weightCrossChart(['guoguo']);
  const parents = extra.weightCrossChart(['papa', 'mama']);
  // vm 里产出的数组与本测试上下文的原型不同，用值比较而不是 deepEqual
  assert.equal(guoguo.legend.length, 1, '果果图只应有一条线');
  assert.equal(guoguo.legend[0].id, 'guoguo');
  assert.equal(parents.legend.length, 2, '爸妈图应有两条线');
  assert.equal(parents.legend.map(l => l.id).join(','), 'papa,mama');
  assert.equal(new Set(parents.legend.map(l => l.color)).size, 2, '爸爸与妈妈颜色应不同');
  assert.equal(guoguo.dots.length, 13, '果果图应含 13 条体重记录');
  if (!parents.empty) {
    assert.ok(parents.dots.every(d => /^爸爸 |^妈妈 /.test(d.label)), '爸妈图不应混入果果的点');
  }
});

test('体重曲线：同样等间距，且不出现整月无数据的占位点', () => {
  const { extra } = harness();
  const chart = extra.weightCrossChart(['guoguo']);
  assert.equal(chart.empty, false);
  assert.equal(chart.dots.length, 13, '13 条体重记录应全部上曲线');
  assert.ok(chart.dots.every(d => d.value !== null), '不应出现空点占位');
  assert.ok(chart.dots.every(d => d.value > 0), '每个点都应带真实数值');
  const xs = chart.dots.map(d => px(d.left));
  const steps = xs.slice(1).map((x, i) => x - xs[i]);
  assert.ok(Math.max.apply(null, steps) - Math.min.apply(null, steps) < 0.3, '间距应相等');
});

test('X 轴标签：密集时抽稀但首尾必留，短格式不压字', () => {
  const { extra } = harness();
  const chart = extra.heightCrossChart();
  assert.ok(chart.xLabels.length <= 8, '13 个点应抽稀到 8 个标签以内，实际 ' + chart.xLabels.length);
  assert.equal(chart.xLabels[0].text, '22/11', '首个标签应是起始记录月');
  assert.equal(chart.xLabels[chart.xLabels.length - 1].text, '26/11', '末尾标签应是最近记录月');
  assert.ok(chart.xLabels.every(l => /^\d{2}\/\d{1,2}$/.test(l.text)), '标签应为 年/月 短格式');
});

test('数值标签排布：奇偶点上下错位，相邻标签不重叠', () => {
  const { extra } = harness();
  const chart = extra.heightCrossChart();
  const shifts = chart.dots.map(d => d.labelShift);
  assert.ok(shifts.every(s => s === 'up' || s === 'down'), '每个点都要有错位方向');
  assert.ok(shifts[0] !== shifts[1], '相邻点应上下交替');
  // 同侧标签间距 = 两倍点间距，必然大于标签宽度
  const xs = chart.dots.map(d => px(d.left));
  const sameSide = xs[2] - xs[0];
  assert.ok(sameSide > 80, '同侧标签间距应大于标签宽度，实际 ' + sameSide.toFixed(1) + 'rpx');
});

test('本年度模式未被破坏：仍按 12 个月定位', () => {
  const { extra } = harness();
  const chart = extra.heightYearChart(2026);
  assert.equal(chart.xLabels.length, 12, '年度模式应保留 12 个月标签');
  assert.equal(chart.axisCount, 12);
});

test('图例筛选会同步收窄 X 轴', () => {
  const { extra } = harness();
  const onlyGuoguo = extra.weightCrossChart(['guoguo']);
  const allThree = extra.weightCrossChart();
  assert.ok(onlyGuoguo.ymList.length >= 13);
  assert.ok(allThree.ymList.length >= onlyGuoguo.ymList.length, '全员并集不应少于单人');
  assert.deepEqual(onlyGuoguo.ymList.slice(), onlyGuoguo.ymList.slice().sort(), '轴月份应升序');
});
