const stats = require('../../utils/stats.js');
const store = require('../../utils/store.js');
const D = require('../../utils/date.js');

const COLORS = { guoguo: '#F58AAE', papa: '#61DDAA', mama: '#F6BD16' };
// canvas 2d 的 strokeStyle/fillStyle 必须拿真实 hex，不能用 CSS 变量；
// 下面三个值与 app.wxss 的成员/线色 token 对齐（--c-member-* / --c-line-strong / --c-muted），改色板时同步这里。
const CANVAS_GRID = '#e5e8eb';
const CANVAS_LABEL = '#646a73';
const COLOR_FALLBACK = '#9aa0a6'; // 未知成员兜底灰（与 --c-muted 同族）
const app = getApp();

Page({
  data: {
    // C1：一页到底，取消报表/对比双视图切换
    type: 'week',
    types: [
      { key: 'week', label: '周报', short: '周' },
      { key: 'month', label: '月报', short: '月' },
      { key: 'year', label: '年报', short: '年' },
    ],
    anchor: '',
    key: '',
    title: '',
    canPrev: true,
    canNext: false,
    report: null,
    focusCard: null,
    // 样本不足时的进度引导，替代原先满屏 0 与 —
    progress: { needDays: 0, recorded: 0, minDays: 3, pct: 0, totalDone: 0 },
    memberCards: [],
    dimNames: ['完成率', '连续性', '目标达成', '广度与自主'],
    hasData: false,
    loading: true,
  },

  onLoad() { this.setData({ anchor: D.today() }); },
  onShow() {
    // 报表详情页的"查看对比"改为滚动定位到本页雷达区（原双视图切换已取消）
    if (app.globalData && app.globalData.reportView) {
      this.setData({ scrollTarget: 'radar' });
      app.globalData.reportView = '';
    }
    this.build();
  },

  // 周期类型切换：周/月/年一步到位（一页到底，不再需要视图切换）
  setType(e) {
    const key = e.currentTarget.dataset.key;
    if (!key || key === this.data.type) return;
    this.setData({ type: key, anchor: D.today(), loading: true }, () => this.build());
  },

  build() {
    const type = this.data.type;
    const report = stats.buildReport(type, this.data.anchor);
    // 保存快照
    store.saveSnapshot({ type, key: report.key, generatedAt: report.generatedAt, totalDone: report.totalDone });

    const memberCards = store.getFamily().members.map(m => {
      const r = report.members[m.id] || {};
      const dims = r.dims;
      const minDays = r.minDays || (type === 'week' ? 3 : (type === 'month' ? 10 : 90));
      const effectiveDays = r.effectiveDays || 0;
      return {
        id: m.id, name: m.name, color: COLORS[m.id] || COLOR_FALLBACK,
        index: dims ? dims.index : null,
        valid: !!r.valid,
        gap: dims ? dims.gap : null,
        delta: r.delta, trend: r.trend,
        effectiveDays, minDays,
        dims: dims ? [dims.completion, dims.continuity, dims.goal, dims.breadth] : [0, 0, 0, 0],
        advice: r.advice ? r.advice.texts : [],
        low: r.advice && r.advice.low ? r.advice.low.join('、') : '',
        // 横向条形：有数据用指数，样本不足用有效打卡天数占比
        barPct: r.valid ? (dims ? Math.max(0, Math.min(100, dims.index)) : 0)
                        : Math.min(100, Math.round(effectiveDays / minDays * 100)),
        barLabel: r.valid ? (dims ? String(dims.index) : '—') : effectiveDays + '/' + minDays,
      };
    });

    const invalid = memberCards.filter(c => !c.valid);
    const hasData = memberCards.some(c => c.valid);

    // 果果样本不足时，结论区改成还差几天出报告
    const gg = memberCards.find(c => c.id === 'guoguo');
    const ggMin = gg ? gg.minDays : 3;
    const ggDays = gg ? gg.effectiveDays : 0;
    const progress = {
      needDays: Math.max(0, ggMin - ggDays),
      recorded: ggDays, minDays: ggMin,
      pct: Math.min(100, Math.round(ggDays / ggMin * 100)),
      totalDone: report.totalDone,
    };

    // 有数据时结论区仍显示果果指数（样本不足则由 progress 接管，focusCard 兜底不渲染）
    const focusCard = gg && gg.valid
      ? { value: gg.index, unit: '分', label: '果果本期指数', hint: '完成 ' + report.totalDone + ' 项 · 全勤 ' + report.fullDays + ' 天' }
      : { value: report.totalDone, unit: '项', label: '本期完成项', hint: '样本不足，暂不作指数结论' };

    // 当前周期不允许再向后翻
    const curStart = type === 'week' ? D.weekStart(D.today()) : (type === 'month' ? D.monthStart(D.today()) : D.yearStart(D.today()));
    const anchorStart = type === 'week' ? D.weekStart(this.data.anchor) : (type === 'month' ? D.monthStart(this.data.anchor) : D.yearStart(this.data.anchor));

    this.setData({
      report, memberCards, focusCard, progress, hasData,
      key: report.key, title: report.title,
      loading: false,
      canNext: anchorStart < curStart,
      canPrev: true,
    }, () => {
      if (hasData) this.renderRadar();
      // 详情页跳来的对比信号：滚到雷达区，而不是切视图
      if (this.data.scrollTarget === 'radar' && hasData && wx.pageScrollTo) {
        this.setData({ scrollTarget: '' });
        wx.pageScrollTo({ selector: '#radar-section', duration: 300 });
      }
    });
  },

  prevPeriod() {
    const t = this.data.type, a = this.data.anchor;
    let next;
    if (t === 'week') next = D.addDays(a, -7);
    else if (t === 'month') {
      const y = Number(a.slice(0,4)), m = Number(a.slice(5,7));
      const pm = m === 1 ? 12 : m - 1, py = m === 1 ? y-1 : y;
      next = py + '-' + (pm<10?'0'+pm:pm) + '-01';
    } else next = String(Number(a.slice(0,4)) - 1) + '-01-01';
    this.setData({ anchor: next, loading: true }, () => this.build());
  },
  nextPeriod() {
    if (!this.data.canNext) return;
    const t = this.data.type, a = this.data.anchor;
    let next;
    if (t === 'week') next = D.addDays(a, 7);
    else if (t === 'month') {
      const y = Number(a.slice(0,4)), m = Number(a.slice(5,7));
      const nm = m === 12 ? 1 : m+1, ny = m === 12 ? y+1 : y;
      next = ny + '-' + (nm<10?'0'+nm:nm) + '-01';
    } else next = String(Number(a.slice(0,4)) + 1) + '-01-01';
    this.setData({ anchor: next, loading: true }, () => this.build());
  },

  // ---- 雷达图 ----
  renderRadar() {
    if (!wx.createSelectorQuery) return; // 测试/非小程序环境无 canvas 查询能力
    const valid = (this.data.memberCards || []).filter(m => m.valid);
    if (!valid.length) return;
    this.drawRadar(valid);
  },

  // 用 canvas 绘制四维雷达图
  drawRadar(validMembers) {
    const query = wx.createSelectorQuery();
    query.select('#radar').fields({ node: true, size: true }).exec((res) => {
      if (!res || !res[0] || !res[0].node) return;
      const canvas = res[0].node;
      const ctx = canvas.getContext('2d');
      const dpr = wx.getSystemInfoSync().pixelRatio || 2;
      const size = 260;
      canvas.width = size * dpr;
      canvas.height = size * dpr;
      ctx.scale(dpr, dpr);
      const cx = size / 2, cy = size / 2, R = 92;
      const N = 4;
      const angle = i => (Math.PI * 2 * i) / N - Math.PI / 2;

      ctx.clearRect(0, 0, size, size);
      // 网格
      for (let level = 1; level <= 4; level++) {
        ctx.beginPath();
        for (let i = 0; i < N; i++) {
          const r = R * level / 4;
          const x = cx + r * Math.cos(angle(i)), y = cy + r * Math.sin(angle(i));
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.strokeStyle = CANVAS_GRID; ctx.lineWidth = 1; ctx.stroke();
      }
      // 轴线
      for (let i = 0; i < N; i++) {
        ctx.beginPath(); ctx.moveTo(cx, cy);
        ctx.lineTo(cx + R * Math.cos(angle(i)), cy + R * Math.sin(angle(i)));
        ctx.strokeStyle = CANVAS_GRID; ctx.stroke();
      }
      // 各成员多边形
      validMembers.forEach(m => {
        ctx.beginPath();
        m.dims.forEach((v, i) => {
          const r = R * Math.max(0, Math.min(100, v)) / 100;
          const x = cx + r * Math.cos(angle(i)), y = cy + r * Math.sin(angle(i));
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        });
        ctx.closePath();
        ctx.fillStyle = this.hexToRgba(m.color, 0.14); ctx.fill();
        ctx.strokeStyle = m.color; ctx.lineWidth = 2; ctx.stroke();
      });
      // 顶点标签
      ctx.fillStyle = CANVAS_LABEL; ctx.font = '11px sans-serif'; ctx.textAlign = 'center';
      const labels = ['完成率', '连续性', '目标达成', '广度'];
      labels.forEach((l, i) => {
        const x = cx + (R + 20) * Math.cos(angle(i));
        const y = cy + (R + 20) * Math.sin(angle(i)) + 4;
        ctx.fillText(l, x, y);
      });
    });
  },

  hexToRgba(hex, a) {
    const h = hex.replace('#', '');
    const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
    return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')';
  },

  goDetail() { wx.navigateTo({ url: '/pages/report-detail/report-detail?type=' + this.data.type + '&anchor=' + this.data.anchor }); },
});
