const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');

test('calendar selected-member summary uses current family display names', () => {
  let definition;
  const store = {
    getFamily: () => ({ members: [
      { id: 'guoguo', name: '小果' },
      { id: 'papa', name: '爸爸（改名）' },
      { id: 'mama', name: '妈妈（改名）' },
    ] }),
    canBackfill: () => true,
  };
  const stats = {
    dayStat: () => ({ isFull: false, hasAny: false, backfillCount: 0, doneTotal: 0, doneRequired: 0, required: 0 }),
  };
  const date = {
    today: () => '2026-11-27',
    weekday: value => new Date(value + 'T00:00:00').getDay() || 7,
  };
  vm.runInNewContext(fs.readFileSync(path.join(root, 'pages/calendar/calendar.js'), 'utf8'), {
    Page(value) { definition = value; },
    getApp: () => ({}), wx: {},
    require(name) {
      if (name === '../../utils/store.js') return store;
      if (name === '../../utils/stats.js') return stats;
      if (name === '../../utils/date.js') return date;
      throw new Error('unexpected module ' + name);
    },
    Date, Math, Number, String, Array, Object,
  }, { filename: path.join(root, 'pages/calendar/calendar.js') });

  const page = Object.assign({}, definition, {
    data: structuredClone(definition.data),
    setData(values, callback) { Object.assign(this.data, values); if (callback) callback(); },
  });
  page.onLoad();
  page.build();
  assert.deepEqual(Array.from(page.data.selectedStat.members, member => member.name), [
    '小果', '爸爸（改名）', '妈妈（改名）',
  ]);
});

test('日历视觉B：成员色走语义 token，JS 算出完成率与翻页可用态', () => {
  let definition;
  const store = {
    getFamily: () => ({ members: [
      { id: 'guoguo', name: '果果' }, { id: 'papa', name: '爸爸' }, { id: 'mama', name: '妈妈' },
    ] }),
    canBackfill: () => true,
  };
  const stats = {
    dayStat: () => ({ isFull: false, hasAny: true, backfillCount: 0, doneTotal: 1, doneRequired: 1, required: 2, rate: 50 }),
  };
  const date = { today: () => '2026-11-30', weekday: v => new Date(v + 'T00:00:00').getDay() || 7 };
  vm.runInNewContext(fs.readFileSync(path.join(root, 'pages/calendar/calendar.js'), 'utf8'), {
    Page(value) { definition = value; }, getApp: () => ({}), wx: {},
    require(name) {
      if (name === '../../utils/store.js') return store;
      if (name === '../../utils/stats.js') return stats;
      if (name === '../../utils/date.js') return date;
      throw new Error('unexpected module ' + name);
    },
    Date, Math, Number, String, Array, Object,
  }, { filename: path.join(root, 'pages/calendar/calendar.js') });
  const page = Object.assign({}, definition, {
    data: structuredClone(definition.data),
    setData(values, cb) { Object.assign(this.data, values); if (cb) cb(); },
  });
  page.onLoad();
  page.build();
  // 3 人各 required=2 / doneRequired=1 → 3/6 = 50%
  assert.equal(page.data.selectedStat.rate, 50, '完成率计算错误');
  assert.equal(page.data.canPrev, true, '上月可用态错误');
  assert.equal(page.data.canNext, false, '当月（11月）不应允许翻到 12 月');
  assert.equal(Array.from(page.data.selectedStat.members, m => m.color).join('|'),
    'var(--c-member-child)|var(--c-member-parent)|var(--c-member-other)',
    '成员色未走语义 token');

  // 无必修排期时完成率应为 0，不能出现 NaN
  const zero = { dayStat: () => ({ isFull: false, hasAny: false, backfillCount: 0, doneTotal: 0, doneRequired: 0, required: 0, rate: 0 }) };
  const ctx = { Page() {}, getApp: () => ({}), wx: {},
    require(n) { if (n.includes('store')) return store; if (n.includes('stats')) return zero; if (n.includes('date')) return date; return {}; },
    Date, Math, Number, String, Array, Object };
  let zeroDef;
  ctx.Page = v => { zeroDef = v; };
  vm.runInNewContext(fs.readFileSync(path.join(root, 'pages/calendar/calendar.js'), 'utf8'), ctx);
  const zp = Object.assign({}, zeroDef, { data: structuredClone(zeroDef.data), setData(v, cb) { Object.assign(this.data, v); if (cb) cb(); } });
  zp.onLoad(); zp.build();
  assert.equal(zp.data.selectedStat.rate, 0, '无排期时完成率应为 0 而非 NaN');
});

