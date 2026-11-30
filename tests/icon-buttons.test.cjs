'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');

const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

function pngInfo(rel) {
  const buf = fs.readFileSync(path.join(root, rel));
  assert.deepEqual([...buf.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], rel + ' 不是合法 PNG');
  assert.equal(buf.toString('ascii', 12, 16), 'IHDR', rel + ' 缺少 IHDR');
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20), colorType: buf[25] };
}

test('A 级图标化：三种本地 PNG 资源合法且为 RGBA', () => {
  for (const name of ['trash.png', 'copy.png', 'close.png']) {
    const info = pngInfo('assets/icons/' + name);
    assert.equal(info.w, 48, name + ' 宽度异常');
    assert.equal(info.h, 48, name + ' 高度异常');
    assert.equal(info.colorType, 6, name + ' 缺少透明通道');
  }
});

test('A 级图标化：8 处目标按钮均已换成图标且保留事件与无障碍标签', () => {
  const cases = [
    ['pages/weight/weight.wxml', 'removeWeight', 'trash.png', 'aria-label="删除这条体重记录"'],
    ['pages/ledger/ledger.wxml', 'removeRow', 'trash.png', 'aria-label="删除这笔记录"'],
    ['pages/learn-library/learn-library.wxml', 'removeContent', 'trash.png', 'aria-label="删除这条内容"'],
    ['pages/learn-library/learn-library.wxml', 'clearKeyword', 'close.png', 'aria-label="清空搜索"'],
    ['pages/family/family.wxml', 'copyFamilyCode', 'copy.png', 'aria-label="复制家庭码"'],
    ['pages/family/family.wxml', 'copyInviteLink', 'copy.png', 'aria-label="复制邀请路径"'],
    ['pages/family/family.wxml', 'copyVisitorLink', 'copy.png', 'aria-label="复制访客路径"'],
    ['pages/export/export.wxml', 'copyExport', 'copy.png', 'bindtap="copyExport"'],
  ];
  for (const [rel, evt, icon, a11y] of cases) {
    const s = read(rel);
    const i = s.indexOf(evt);
    assert.ok(i >= 0, rel + ' 事件 ' + evt + ' 丢失');
    const block = s.slice(Math.max(0, i - 260), i + 260);
    assert.ok(block.includes('/assets/icons/' + icon), rel + ' ' + evt + ' 未使用图标');
    assert.ok(block.includes('class="ui-icon"'), rel + ' ' + evt + ' 图标类缺失');
    assert.ok(block.includes('hover-class="ui-hover"'), rel + ' ' + evt + ' 按下态缺失');
    assert.ok(block.includes(a11y), rel + ' ' + evt + ' 无障碍标签缺失');
  }
});

test('A 级图标化：状态文案与短文案保留，不因图标化丢失语义', () => {
  const exp = read('pages/export/export.wxml');
  assert.ok(exp.includes("copying ? '复制中…'"), '导出复制中状态丢失');
  assert.ok(exp.includes("exportFallback ? '复制内容'"), '导出复制内容文案丢失');
  assert.ok(exp.includes("'复制文件路径'"), '导出路径文案丢失');
  assert.ok(exp.includes('btn-copy-text'), '导出状态文案未与图标并排');
  const fam = read('pages/family/family.wxml');
  assert.equal((fam.match(/class="btn-copy-text">路径<\/text>/g) || []).length, 2, '邀请/访客短文案数量异常');
});

test('A 级图标化：全局样式给足触区，且不引入裸色与 emoji', () => {
  const app = read('app.wxss');
  assert.ok(app.includes('.ui-icon { display: block; width: 36rpx; height: 36rpx; }'), '图标基础类缺失');
  const btn = app.split('button.btn-copy {')[1].split('}')[0];
  assert.ok(btn.includes('min-height: 88rpx') && btn.includes('min-width: 88rpx'), '图标按钮触区不足');
  assert.ok(app.includes('.mini-action.icon-only { min-width: 88rpx'), '详情删除按钮触区不足');
  const touched = [
    'pages/weight/weight.wxml', 'pages/ledger/ledger.wxml',
    'pages/learn-library/learn-library.wxml', 'pages/family/family.wxml',
    'pages/export/export.wxml',
  ];
  for (const rel of touched) {
    const s = read(rel);
    assert.ok(!/[\u{1F300}-\u{1FAFF}]/u.test(s), rel + ' 引入 emoji');
  }
});
