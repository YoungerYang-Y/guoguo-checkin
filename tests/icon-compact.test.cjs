'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

test('第二轮 icon 化：edit/sync 图标资源合法且为 RGBA', () => {
  for (const name of ['edit.png', 'sync.png']) {
    const buf = fs.readFileSync(path.join(root, 'assets/icons', name));
    assert.deepEqual([...buf.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], name + ' 不是合法 PNG');
    assert.equal(buf.readUInt32BE(16), 48, name + ' 宽度异常');
    assert.equal(buf.readUInt32BE(20), 48, name + ' 高度异常');
    assert.equal(buf[25], 6, name + ' 缺少透明通道');
  }
});

test('第二轮 icon 化：6 处编辑/同步按钮均已图标化且保留事件与无障碍标签', () => {
  const cases = [
    ['pages/learn-library/learn-library.wxml', 'openForm', 'edit.png', 'aria-label="编辑这条内容"'],
    ['pages/family/family.wxml', 'editFamilyName', 'edit.png', 'aria-label="修改家庭名称"'],
    ['pages/family/family.wxml', 'onEditMemberName', 'edit.png', 'aria-label="修改成员显示名"'],
    ['pages/settings/settings.wxml', 'editName', 'edit.png', 'aria-label="修改成员显示名"'],
    ['pages/target-edit/target-edit.wxml', 'editTarget', 'edit.png', 'aria-label="编辑这个目标"'],
    ['pages/mine/mine.wxml', 'onSyncNow', 'sync.png', 'aria-label="立即同步云数据"'],
  ];
  for (const [rel, evt, icon, a11y] of cases) {
    const s = read(rel);
    const i = s.indexOf(evt);
    assert.ok(i >= 0, rel + ' 事件 ' + evt + ' 丢失');
    const block = s.slice(Math.max(0, i - 300), i + 300);
    assert.ok(block.includes('/assets/icons/' + icon), rel + ' ' + evt + ' 未使用图标');
    assert.ok(block.includes(a11y), rel + ' ' + evt + ' 无障碍标签缺失');
    assert.ok(block.includes('hover-class="ui-hover"'), rel + ' ' + evt + ' 按下态缺失');
  }
});

test('第二轮 icon 化：同步状态文案保留、归档与高风险按钮未被误改', () => {
  const mine = read('pages/mine/mine.wxml');
  assert.ok(mine.includes("syncing ? '同步中' : '立即同步'"), '同步状态文案丢失');
  assert.ok(mine.includes('sync-action-text'), '同步状态文案未与图标并排');
  const target = read('pages/target-edit/target-edit.wxml');
  assert.ok(target.includes('bindtap="archiveTarget">归档'), '归档按钮被误改为图标');
  const index = read('pages/index/index.wxml');
  assert.ok(index.includes('>恢复</text>'), '首页恢复入口被误改');
  const growth = read('pages/growth/growth.wxml');
  assert.ok(growth.includes('icon-poem') && growth.includes('icon-lib') && growth.includes('icon-weight'), '成长页品牌入口被误改');
});

test('第二轮紧凑：留白按方案收紧，且守住 88rpx 触区与 token 规范', () => {
  const app = read('app.wxss');
  const sheet = app.split('.sheet {')[1].split('}')[0];
  assert.ok(sheet.includes('var(--sp-4, 32rpx) var(--sp-4, 32rpx)'), '全局弹层内边距未收紧');
  assert.ok(sheet.includes('var(--safe-bottom, 0px)'), 'Home Indicator 底部留白被破坏');
  for (const rel of ['pages/learn/learn.wxss', 'pages/learn-library/learn-library.wxss']) {
    const s = read(rel);
    const block = s.split('.sheet-actions {')[1].split('}')[0];
    assert.ok(block.includes('margin-top: var(--sp-3, 24rpx)'), rel + ' 弹层按钮区未收紧');
  }
  const lib = read('pages/learn-library/learn-library.wxss');
  const poem = lib.split('.poem-body {')[1].split('}')[0];
  assert.ok(poem.includes('padding: var(--sp-4, 32rpx)'), '诗文正文内边距未收紧');
  const mine = read('pages/mine/mine.wxss');
  const hero = mine.split('.profile-card {')[1].split('}')[0];
  assert.ok(hero.includes('padding: var(--sp-4, 32rpx)') && hero.includes('margin-bottom: var(--sp-3, 24rpx)'), '我的页资料卡未收紧');
  const sync = mine.split('.sync-action {')[1].split('}')[0];
  assert.ok(sync.includes('min-height: 88rpx'), '同步按钮触区不足');
});
