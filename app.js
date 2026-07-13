/**
 * =====================================================
 *   TEAM NAEEM LIVE REPORT — app.js
 *   Executive Sales Intelligence Dashboard
 *   Version: 2.0 Production
 * =====================================================
 */

'use strict';

/* =====================================================
   CONFIGURATION
   ===================================================== */
const DEFAULT_CONFIG = {
  SHEET_URL: 'https://docs.google.com/spreadsheets/d/1fz136PRTzq3x81_k25aRS7sjmSePQri7XSL-Cn1fRhg',
  SALES_SHEET_NAME: 'Sales Data',
  SETTINGS_SHEET_NAME: 'Settings',
  REFRESH_INTERVAL: 45,
  MONTHLY_GOAL_PER_MANAGER: 54000,
  MANAGERS: ['M Asad Abbas', 'Abdul Moiz Baig', 'Syeda Shahnoor Fatima'],
  MANAGER_COLORS: ['#2563EB', '#16A34A', '#F59E0B'],
  TOP_CLIENTS_COUNT: 8,
  TOP_AGENTS_COUNT: 10,
};

/* =====================================================
   STATE MANAGEMENT
   ===================================================== */
const State = {
  config: { ...DEFAULT_CONFIG },
  rawData: [],
  settingsData: [],
  filteredData: [],
  workingDays: 23,
  filters: {
    preset: 'monthly',
    startDate: null,
    endDate: null,
    manager: '',
    agent: '',
    client: '',
  },
  charts: {},
  refreshTimer: null,
  countdownTimer: null,
  countdownSeconds: 45,
  lastUpdated: null,
  darkMode: false,
  sortCol: 'Date',
  sortDir: 'desc',
  currentPage: 1,
  pageSize: 50,
  tableSearch: '',
  drillData: null,
  modalChart: null,
  trendView: 'daily',
  revTrendType: 'line',
  loadingProgress: 0,
};

/* =====================================================
   UTILITY FUNCTIONS
   ===================================================== */
const Utils = {
  fmt: (n) => {
    if (n === undefined || n === null || isNaN(n)) return '$0';
    return '$' + parseFloat(n).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
  },
  fmtShort: (n) => {
    if (!n || isNaN(n)) return '$0';
    const v = parseFloat(n);
    if (v >= 1_000_000) return '$' + (v / 1_000_000).toFixed(1) + 'M';
    if (v >= 1_000) return '$' + (v / 1_000).toFixed(1) + 'K';
    return '$' + v.toFixed(0);
  },
  pct: (a, b) => (b === 0 ? 0 : Math.round((a / b) * 1000) / 10),
  clamp: (val, min, max) => Math.min(Math.max(val, min), max),
  parseDate: (str) => {
    if (!str) return null;
    if (str instanceof Date) return str;
    // Handle various date formats
    const s = String(str).trim();
    // Try native parse first
    let d = new Date(s);
    if (!isNaN(d)) return d;
    // DD/MM/YYYY
    const p1 = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (p1) return new Date(+p1[3], +p1[2] - 1, +p1[1]);
    // MM-DD-YYYY
    const p2 = s.match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
    if (p2) return new Date(+p2[3], +p2[1] - 1, +p2[2]);
    return null;
  },
  formatDate: (d) => {
    if (!d) return '';
    const dt = d instanceof Date ? d : new Date(d);
    return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  },
  formatDateShort: (d) => {
    if (!d) return '';
    const dt = d instanceof Date ? d : new Date(d);
    return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  },
  today: () => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  },
  monthKey: (d) => {
    const dt = d instanceof Date ? d : new Date(d);
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${months[dt.getMonth()]}-${dt.getFullYear()}`;
  },
  weekNum: (d) => {
    const dt = new Date(d);
    dt.setHours(0, 0, 0, 0);
    dt.setDate(dt.getDate() + 3 - (dt.getDay() + 6) % 7);
    const week1 = new Date(dt.getFullYear(), 0, 4);
    return 1 + Math.round(((dt.getTime() - week1.getTime()) / 86400000 - 3 + (week1.getDay() + 6) % 7) / 7);
  },
  getQuarter: (d) => Math.floor((new Date(d).getMonth()) / 3) + 1,
  unique: (arr) => [...new Set(arr.filter(Boolean))].sort(),
  sumBy: (arr, key) => arr.reduce((s, r) => s + (parseFloat(r[key]) || 0), 0),
  groupBy: (arr, key) => arr.reduce((acc, r) => {
    const k = r[key] || 'Unknown';
    if (!acc[k]) acc[k] = [];
    acc[k].push(r);
    return acc;
  }, {}),
  randomId: () => Math.random().toString(36).substr(2, 9),
  deepClone: (obj) => JSON.parse(JSON.stringify(obj)),
  getElapsedWorkingDays: () => {
    const today = Utils.today();
    const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);
    let count = 0;
    const cur = new Date(firstDay);
    while (cur <= today) {
      const day = cur.getDay();
      if (day !== 0 && day !== 6) count++;
      cur.setDate(cur.getDate() + 1);
    }
    return count;
  },
};

/* =====================================================
   TOAST NOTIFICATIONS
   ===================================================== */
const Toast = {
  show(title, msg, type = 'info', duration = 4000) {
    const icons = { success: 'fa-check-circle', error: 'fa-exclamation-circle', warning: 'fa-exclamation-triangle', info: 'fa-info-circle' };
    const c = document.getElementById('toastContainer');
    const t = document.createElement('div');
    t.className = `toast ${type}`;
    t.innerHTML = `
      <i class="fas ${icons[type]} toast-icon"></i>
      <div class="toast-text">
        <div class="toast-title">${title}</div>
        ${msg ? `<div class="toast-msg">${msg}</div>` : ''}
      </div>
      <i class="fas fa-times toast-close" onclick="this.parentElement.remove()"></i>
    `;
    c.appendChild(t);
    if (duration > 0) {
      setTimeout(() => {
        t.classList.add('removing');
        setTimeout(() => t.remove(), 350);
      }, duration);
    }
  },
  success: (t, m) => Toast.show(t, m, 'success'),
  error:   (t, m) => Toast.show(t, m, 'error', 6000),
  warning: (t, m) => Toast.show(t, m, 'warning'),
  info:    (t, m) => Toast.show(t, m, 'info'),
};

/* =====================================================
   SETTINGS MANAGER
   ===================================================== */
const Settings = {
  load() {
    try {
      const saved = localStorage.getItem('tnr_config');
      if (saved) {
        const parsed = JSON.parse(saved);
        State.config = { ...DEFAULT_CONFIG, ...parsed };
      }
    } catch (e) { console.warn('Settings load error', e); }
  },
  save() {
    localStorage.setItem('tnr_config', JSON.stringify(State.config));
  },
  apply() {
    const url     = document.getElementById('settingsSheetUrl').value.trim();
    const sName   = document.getElementById('settingsSheetName').value.trim();
    const setName = document.getElementById('settingsSettingsName').value.trim();
    const interval= parseInt(document.getElementById('settingsRefreshInterval').value) || 45;
    const goal    = parseFloat(document.getElementById('settingsMonthlyGoal').value) || 54000;
    const mgrs    = [...document.querySelectorAll('.manager-input')].map(i => i.value.trim()).filter(Boolean);

    if (url) State.config.SHEET_URL = url;
    if (sName) State.config.SALES_SHEET_NAME = sName;
    if (setName) State.config.SETTINGS_SHEET_NAME = setName;
    State.config.REFRESH_INTERVAL = interval;
    State.config.MONTHLY_GOAL_PER_MANAGER = goal;
    if (mgrs.length) State.config.MANAGERS = mgrs;

    Settings.save();
  },
  populateModal() {
    document.getElementById('settingsSheetUrl').value   = State.config.SHEET_URL;
    document.getElementById('settingsSheetName').value   = State.config.SALES_SHEET_NAME;
    document.getElementById('settingsSettingsName').value= State.config.SETTINGS_SHEET_NAME;
    document.getElementById('settingsRefreshInterval').value = State.config.REFRESH_INTERVAL;
    document.getElementById('settingsMonthlyGoal').value = State.config.MONTHLY_GOAL_PER_MANAGER;
    const list = document.getElementById('settingsManagersList');
    list.innerHTML = '';
    State.config.MANAGERS.forEach(m => {
      const row = document.createElement('div');
      row.className = 'manager-input-row';
      row.innerHTML = `
        <input type="text" class="settings-input manager-input" value="${m}" />
        <button class="btn-icon-sm" onclick="App.removeManagerInput(this)"><i class="fas fa-times"></i></button>
      `;
      list.appendChild(row);
    });
  },
};

/* =====================================================
   DATA LOADER — Google Sheets CSV
   ===================================================== */
const DataLoader = {
  buildCSVUrl(sheetName) {
    const baseUrl = State.config.SHEET_URL;
    const id = baseUrl.match(/\/d\/([a-zA-Z0-9-_]+)/)?.[1];
    if (!id) return null;
    return `https://docs.google.com/spreadsheets/d/${id}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(sheetName)}`;
  },

  parseCSV(text) {
    const lines = text.trim().split('\n');
    if (!lines.length) return [];
    const headers = DataLoader.parseCSVLine(lines[0]).map(h => h.trim().replace(/^"|"$/g, ''));
    const rows = [];
    for (let i = 1; i < lines.length; i++) {
      const vals = DataLoader.parseCSVLine(lines[i]);
      if (vals.every(v => !v.trim())) continue;
      const row = {};
      headers.forEach((h, idx) => { row[h] = (vals[idx] || '').trim().replace(/^"|"$/g, ''); });
      rows.push(row);
    }
    return rows;
  },

  parseCSVLine(line) {
    const result = [];
    let cur = '', inQ = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (c === '"') {
        if (inQ && line[i+1] === '"') { cur += '"'; i++; }
        else inQ = !inQ;
      } else if (c === ',' && !inQ) { result.push(cur); cur = ''; }
      else cur += c;
    }
    result.push(cur);
    return result;
  },

  normalizeSalesRow(row) {
    const dateVal = Utils.parseDate(row['Date'] || row['date'] || '');
    const revenue = parseFloat((row['Revenue'] || row['revenue'] || '0').toString().replace(/[$,]/g, '')) || 0;
    return {
      HRMS:    row['HRMS']    || row['hrms']    || '',
      Date:    dateVal,
      DateStr: dateVal ? dateVal.toISOString().split('T')[0] : '',
      Number:  row['Number']  || row['number']  || '',
      Client:  (row['Client']  || row['client']  || '').trim(),
      Agent:   (row['Agent']   || row['agent']   || '').trim(),
      Manager: (row['Manager'] || row['manager'] || '').trim(),
      Revenue: revenue,
    };
  },

  async fetchSheet(sheetName) {
    const url = DataLoader.buildCSVUrl(sheetName);
    if (!url) throw new Error('Invalid sheet URL');
    const res = await fetch(url, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return DataLoader.parseCSV(await res.text());
  },

  async load() {
    LoadingManager.setProgress(20);
    try {
      // Load sales data
      const salesRaw = await DataLoader.fetchSheet(State.config.SALES_SHEET_NAME);
      LoadingManager.setProgress(55);
      State.rawData = salesRaw
        .map(r => DataLoader.normalizeSalesRow(r))
        .filter(r => r.Date && !isNaN(r.Date) && r.Revenue >= 0);

      // Load settings
      try {
        const settingsRaw = await DataLoader.fetchSheet(State.config.SETTINGS_SHEET_NAME);
        State.settingsData = settingsRaw;
        DataLoader.readWorkingDays(settingsRaw);
      } catch (e) {
        console.warn('Settings sheet not found, using default working days', e);
        State.workingDays = 23;
      }

      LoadingManager.setProgress(80);
      State.lastUpdated = new Date();
      localStorage.setItem('tnr_cache', JSON.stringify({
        ts: Date.now(),
        data: State.rawData.map(r => ({ ...r, Date: r.Date?.toISOString() })),
        settings: State.settingsData,
      }));
      return true;
    } catch (err) {
      console.error('Data load error:', err);
      // Try cache
      const cached = localStorage.getItem('tnr_cache');
      if (cached) {
        try {
          const c = JSON.parse(cached);
          State.rawData = (c.data || []).map(r => ({ ...r, Date: r.Date ? new Date(r.Date) : null }));
          State.settingsData = c.settings || [];
          DataLoader.readWorkingDays(State.settingsData);
          Toast.warning('Using Cached Data', 'Live data unavailable. Showing last saved data.');
          return true;
        } catch (e2) { /* ignore */ }
      }
      Toast.error('Data Load Failed', err.message);
      return false;
    }
  },

  readWorkingDays(settingsRows) {
    if (!settingsRows?.length) { State.workingDays = 23; return; }
    const now = new Date();
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const curKey = `${months[now.getMonth()]}-${now.getFullYear()}`;
    const monthCol = Object.keys(settingsRows[0])[0];
    const daysCol  = Object.keys(settingsRows[0])[1];
    const row = settingsRows.find(r => (r[monthCol] || '').trim() === curKey);
    if (row) {
      const d = parseInt(row[daysCol]);
      if (!isNaN(d) && d > 0) { State.workingDays = d; return; }
    }
    // Fallback: closest available
    if (settingsRows.length > 0) {
      const last = settingsRows[settingsRows.length - 1];
      const d = parseInt(last[daysCol]);
      if (!isNaN(d) && d > 0) { State.workingDays = d; return; }
    }
    State.workingDays = 23;
  },
};

/* =====================================================
   LOADING MANAGER
   ===================================================== */
const LoadingManager = {
  setProgress(pct) {
    State.loadingProgress = pct;
    const bar  = document.getElementById('loadingBar');
    const span = document.getElementById('loadingPercent');
    if (bar) bar.style.width = pct + '%';
    if (span) span.textContent = pct + '%';
  },
  hide() {
    LoadingManager.setProgress(100);
    setTimeout(() => {
      const ov = document.getElementById('loadingOverlay');
      if (ov) ov.classList.add('hidden');
    }, 400);
  },
};

/* =====================================================
   FILTER ENGINE
   ===================================================== */
const FilterEngine = {
  getDateRange() {
    const { preset, startDate, endDate } = State.filters;
    const today = Utils.today();
    const now   = new Date();

    if (startDate && endDate && preset === 'custom') {
      return { start: new Date(startDate), end: new Date(endDate) };
    }

    switch (preset) {
      case 'daily': {
        return { start: today, end: today };
      }
      case 'weekly': {
        const dow  = today.getDay();
        const start = new Date(today); start.setDate(today.getDate() - dow);
        const end   = new Date(start); end.setDate(start.getDate() + 6);
        return { start, end };
      }
      case 'monthly': {
        const start = new Date(now.getFullYear(), now.getMonth(), 1);
        const end   = new Date(now.getFullYear(), now.getMonth() + 1, 0);
        return { start, end };
      }
      case 'quarterly': {
        const q = Utils.getQuarter(now) - 1;
        const start = new Date(now.getFullYear(), q * 3, 1);
        const end   = new Date(now.getFullYear(), q * 3 + 3, 0);
        return { start, end };
      }
      case 'yearly': {
        const start = new Date(now.getFullYear(), 0, 1);
        const end   = new Date(now.getFullYear(), 11, 31);
        return { start, end };
      }
      default: {
        const start = new Date(now.getFullYear(), now.getMonth(), 1);
        const end   = new Date(now.getFullYear(), now.getMonth() + 1, 0);
        return { start, end };
      }
    }
  },

  apply() {
    const { start, end } = FilterEngine.getDateRange();
    const { manager, agent, client } = State.filters;

    State.filteredData = State.rawData.filter(r => {
      if (!r.Date) return false;
      const d = r.Date;
      if (d < start || d > end) return false;
      if (manager && r.Manager !== manager) return false;
      if (agent   && r.Agent   !== agent)   return false;
      if (client  && r.Client  !== client)  return false;
      return true;
    });
  },

  populateDropdowns() {
    const managers = Utils.unique(State.rawData.map(r => r.Manager).filter(Boolean));
    const agents   = Utils.unique(State.rawData.map(r => r.Agent).filter(Boolean));
    const clients  = Utils.unique(State.rawData.map(r => r.Client).filter(Boolean));

    const fill = (id, items) => {
      const sel = document.getElementById(id);
      const cur = sel.value;
      sel.innerHTML = '<option value="">All ' + id.replace('Filter', 's') + '</option>';
      items.forEach(v => {
        const o = document.createElement('option');
        o.value = o.textContent = v;
        if (v === cur) o.selected = true;
        sel.appendChild(o);
      });
    };
    fill('managerFilter', managers);
    fill('agentFilter', agents);
    fill('clientFilter', clients);
  },
};

/* =====================================================
   KPI ENGINE
   ===================================================== */
const KPIEngine = {
  compute() {
    const data    = State.filteredData;
    const allData = State.rawData;
    const today   = Utils.today();
    const totalRev = Utils.sumBy(data, 'Revenue');

    // Today's revenue
    const todayData = data.filter(r => r.Date && r.Date.toDateString() === today.toDateString());
    const todayRev  = Utils.sumBy(todayData, 'Revenue');

    // Monthly goal
    const numMgr   = State.config.MANAGERS.length;
    const teamGoal = State.config.MONTHLY_GOAL_PER_MANAGER * numMgr;
    const mgrGoal  = State.config.MONTHLY_GOAL_PER_MANAGER;
    const dailyGoal = teamGoal / State.workingDays;
    const dailyMgrGoal = mgrGoal / State.workingDays;

    // MTD
    const elapsedWD = Utils.getElapsedWorkingDays();
    const expectedRev = (teamGoal / State.workingDays) * elapsedWD;

    // Previous period comparison
    const { start, end } = FilterEngine.getDateRange();
    const duration = end - start;
    const prevStart = new Date(start - duration - 86400000);
    const prevEnd   = new Date(start - 86400000);
    const prevData  = allData.filter(r => r.Date >= prevStart && r.Date <= prevEnd);
    const prevRev   = Utils.sumBy(prevData, 'Revenue');
    const growthPct = prevRev === 0 ? 100 : Utils.pct(totalRev - prevRev, prevRev);

    // Active clients
    const clients = Utils.unique(data.map(r => r.Client).filter(Boolean));

    // Avg daily
    const daySet = new Set(data.map(r => r.DateStr));
    const avgDay = daySet.size > 0 ? totalRev / daySet.size : 0;

    // MTD pace
    const paceRatio = expectedRev > 0 ? totalRev / expectedRev : 1;
    let paceStatus = 'on-track';
    if (paceRatio < 0.85) paceStatus = 'critical';
    else if (paceRatio < 0.95) paceStatus = 'behind';
    else if (paceRatio > 1.05) paceStatus = 'ahead';

    // Team goal %
    const teamGoalPct = Utils.pct(totalRev, teamGoal);
    const todayAchPct = Utils.pct(todayRev, dailyGoal);

    return {
      totalRev, todayRev, teamGoal, dailyGoal,
      teamGoalPct, todayAchPct, growthPct, prevRev,
      clients: clients.length, transactions: data.length,
      avgDay, elapsedWD, expectedRev, paceRatio, paceStatus,
      mgrGoal, dailyMgrGoal, numMgr,
    };
  },
};

/* =====================================================
   CHART ENGINE
   ===================================================== */
const ChartEngine = {
  defaultOpts: {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { labels: { color: '#64748B', font: { family: 'Inter', size: 12 } } },
      tooltip: {
        backgroundColor: '#1E293B',
        titleColor: '#F1F5F9',
        bodyColor: '#94A3B8',
        borderColor: '#2D3B52',
        borderWidth: 1,
        cornerRadius: 8,
        padding: 10,
        titleFont: { family: 'Inter', weight: '600' },
        bodyFont: { family: 'Inter' },
      },
    },
    scales: {},
  },

  getTextColor() {
    return State.darkMode ? '#94A3B8' : '#64748B';
  },
  getGridColor() {
    return State.darkMode ? '#1E293B' : '#F1F5F9';
  },

  destroy(key) {
    if (State.charts[key]) {
      try { State.charts[key].destroy(); } catch(e) {}
      delete State.charts[key];
    }
  },

  buildRevenueTrend() {
    ChartEngine.destroy('revenueTrend');
    const data = State.filteredData;
    const view = State.trendView;
    const grouped = {};

    data.forEach(r => {
      if (!r.Date) return;
      let key;
      if      (view === 'daily')   key = r.DateStr;
      else if (view === 'weekly')  key = `${r.Date.getFullYear()}-W${String(Utils.weekNum(r.Date)).padStart(2,'0')}`;
      else                         key = Utils.monthKey(r.Date);
      grouped[key] = (grouped[key] || 0) + r.Revenue;
    });

    const sorted = Object.entries(grouped).sort((a,b) => a[0].localeCompare(b[0]));
    const labels = sorted.map(([k]) => {
      if (view === 'daily')  return Utils.formatDateShort(new Date(k));
      if (view === 'weekly') return k.replace('-', ' ');
      return k;
    });
    const values = sorted.map(([,v]) => v);

    const ctx = document.getElementById('revenueTrendChart')?.getContext('2d');
    if (!ctx) return;

    const gradient = ctx.createLinearGradient(0, 0, 0, 300);
    gradient.addColorStop(0, 'rgba(37,99,235,0.35)');
    gradient.addColorStop(1, 'rgba(37,99,235,0.01)');

    const type = State.revTrendType;
    State.charts.revenueTrend = new Chart(ctx, {
      type,
      data: {
        labels,
        datasets: [{
          label: 'Revenue',
          data: values,
          borderColor: '#2563EB',
          backgroundColor: type === 'line' ? gradient : '#2563EB99',
          borderWidth: 2.5,
          pointBackgroundColor: '#2563EB',
          pointRadius: labels.length > 30 ? 0 : 4,
          pointHoverRadius: 6,
          tension: 0.4,
          fill: type === 'line',
        }],
      },
      options: {
        ...ChartEngine.defaultOpts,
        plugins: {
          ...ChartEngine.defaultOpts.plugins,
          legend: { display: false },
          tooltip: {
            ...ChartEngine.defaultOpts.plugins.tooltip,
            callbacks: { label: ctx => ' ' + Utils.fmt(ctx.raw) },
          },
        },
        scales: {
          x: {
            ticks: { color: ChartEngine.getTextColor(), maxTicksLimit: 12, font: { size: 11, family: 'Inter' } },
            grid:  { color: ChartEngine.getGridColor(), drawBorder: false },
          },
          y: {
            ticks: { color: ChartEngine.getTextColor(), callback: v => Utils.fmtShort(v), font: { size: 11, family: 'Inter' } },
            grid:  { color: ChartEngine.getGridColor(), drawBorder: false },
          },
        },
      },
    });
  },

  buildRevenueByManager() {
    ChartEngine.destroy('revenueManager');
    const data = State.filteredData;
    const grouped = Utils.groupBy(data, 'Manager');
    const labels  = State.config.MANAGERS;
    const values  = labels.map(m => Utils.sumBy(grouped[m] || [], 'Revenue'));
    const colors  = ['#2563EB', '#16A34A', '#F59E0B'];
    const ctx = document.getElementById('revenueManagerChart')?.getContext('2d');
    if (!ctx) return;

    State.charts.revenueManager = new Chart(ctx, {
      type: 'doughnut',
      data: {
        labels,
        datasets: [{ data: values, backgroundColor: colors, borderColor: State.darkMode ? '#1E293B' : '#FFF', borderWidth: 3, hoverOffset: 8 }],
      },
      options: {
        ...ChartEngine.defaultOpts,
        cutout: '68%',
        plugins: {
          ...ChartEngine.defaultOpts.plugins,
          legend: { position: 'bottom', labels: { color: ChartEngine.getTextColor(), padding: 12, font: { size: 11, family: 'Inter' } } },
          tooltip: {
            ...ChartEngine.defaultOpts.plugins.tooltip,
            callbacks: {
              label: ctx => ` ${Utils.fmt(ctx.raw)} (${Utils.pct(ctx.raw, Utils.sumBy(data,'Revenue'))}%)`,
            },
          },
        },
        onClick: (e, els) => {
          if (els.length > 0) {
            const mgr = labels[els[0].index];
            App.openDrillModal('manager', mgr);
          }
        },
      },
    });
  },

  buildRevenueByClient() {
    ChartEngine.destroy('revenueClient');
    const data    = State.filteredData;
    const grouped = Utils.groupBy(data, 'Client');
    const entries = Object.entries(grouped)
      .map(([k, v]) => ({ name: k, rev: Utils.sumBy(v, 'Revenue') }))
      .sort((a,b) => b.rev - a.rev);

    const top = entries.slice(0, State.config.TOP_CLIENTS_COUNT);
    const othersRev = entries.slice(State.config.TOP_CLIENTS_COUNT).reduce((s, e) => s + e.rev, 0);
    if (othersRev > 0) top.push({ name: 'Others', rev: othersRev });

    const palette = ['#2563EB','#16A34A','#F59E0B','#DC2626','#7C3AED','#0891B2','#DB2777','#EA580C','#64748B','#84CC16'];
    const ctx = document.getElementById('revenueClientChart')?.getContext('2d');
    if (!ctx) return;

    State.charts.revenueClient = new Chart(ctx, {
      type: 'doughnut',
      data: {
        labels: top.map(e => e.name),
        datasets: [{
          data: top.map(e => e.rev),
          backgroundColor: top.map((_, i) => palette[i % palette.length]),
          borderColor: State.darkMode ? '#1E293B' : '#FFF',
          borderWidth: 3,
          hoverOffset: 8,
        }],
      },
      options: {
        ...ChartEngine.defaultOpts,
        cutout: '68%',
        plugins: {
          ...ChartEngine.defaultOpts.plugins,
          legend: { position: 'bottom', labels: { color: ChartEngine.getTextColor(), padding: 8, font: { size: 10, family: 'Inter' }, boxWidth: 12 } },
          tooltip: {
            ...ChartEngine.defaultOpts.plugins.tooltip,
            callbacks: {
              label: ctx => ` ${Utils.fmt(ctx.raw)} (${Utils.pct(ctx.raw, Utils.sumBy(data,'Revenue'))}%)`,
            },
          },
        },
        onClick: (e, els) => {
          if (els.length > 0) {
            const client = top[els[0].index].name;
            if (client !== 'Others') App.openDrillModal('client', client);
          }
        },
      },
    });
  },

  buildManagerPerformance() {
    ChartEngine.destroy('managerPerf');
    const data  = State.filteredData;
    const mgrGoal = State.config.MONTHLY_GOAL_PER_MANAGER;
    const grouped = Utils.groupBy(data, 'Manager');
    const labels  = State.config.MANAGERS;
    const actuals = labels.map(m => Utils.sumBy(grouped[m] || [], 'Revenue'));
    const goals   = labels.map(() => mgrGoal);
    const ctx = document.getElementById('managerPerformanceChart')?.getContext('2d');
    if (!ctx) return;

    State.charts.managerPerf = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: labels.map(m => m.split(' ').slice(0,2).join(' ')),
        datasets: [
          { label: 'Goal',   data: goals,   backgroundColor: '#E2E8F099', borderColor: '#94A3B8', borderWidth: 1.5, borderRadius: 4 },
          { label: 'Actual', data: actuals, backgroundColor: ['#2563EBCC','#16A34ACC','#F59E0BCC'], borderColor: ['#2563EB','#16A34A','#F59E0B'], borderWidth: 1.5, borderRadius: 4 },
        ],
      },
      options: {
        ...ChartEngine.defaultOpts,
        plugins: {
          ...ChartEngine.defaultOpts.plugins,
          legend: { position: 'top', labels: { color: ChartEngine.getTextColor(), font: { size: 11, family: 'Inter' } } },
          tooltip: {
            ...ChartEngine.defaultOpts.plugins.tooltip,
            callbacks: { label: ctx => ` ${ctx.dataset.label}: ${Utils.fmt(ctx.raw)}` },
          },
        },
        scales: {
          x: { ticks: { color: ChartEngine.getTextColor(), font: { size: 11, family: 'Inter' } }, grid: { display: false } },
          y: { ticks: { color: ChartEngine.getTextColor(), callback: v => Utils.fmtShort(v), font: { size: 11, family: 'Inter' } }, grid: { color: ChartEngine.getGridColor(), drawBorder: false } },
        },
        onClick: (e, els) => {
          if (els.length > 0) {
            const mgr = labels[els[0].index];
            App.openDrillModal('manager', mgr);
          }
        },
      },
    });
  },

  buildTopAgents() {
    ChartEngine.destroy('topAgents');
    const data    = State.filteredData;
    const grouped = Utils.groupBy(data, 'Agent');
    const entries = Object.entries(grouped)
      .map(([k,v]) => ({ name: k, rev: Utils.sumBy(v,'Revenue') }))
      .sort((a,b) => b.rev - a.rev)
      .slice(0, State.config.TOP_AGENTS_COUNT);

    const totalRev = Utils.sumBy(data, 'Revenue');
    const ctx = document.getElementById('topAgentsChart')?.getContext('2d');
    if (!ctx) return;

    State.charts.topAgents = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: entries.map(e => e.name.split(' ').slice(0,2).join(' ')),
        datasets: [{
          label: 'Revenue',
          data: entries.map(e => e.rev),
          backgroundColor: entries.map((_, i) => `hsl(${220 - i * 15}, 80%, ${50 + i*2}%)99`),
          borderRadius: 4,
          borderSkipped: false,
        }],
      },
      options: {
        ...ChartEngine.defaultOpts,
        indexAxis: 'y',
        plugins: {
          ...ChartEngine.defaultOpts.plugins,
          legend: { display: false },
          tooltip: {
            ...ChartEngine.defaultOpts.plugins.tooltip,
            callbacks: {
              label: ctx => ` ${Utils.fmt(ctx.raw)} (${Utils.pct(ctx.raw, totalRev)}%)`,
            },
          },
        },
        scales: {
          x: { ticks: { color: ChartEngine.getTextColor(), callback: v => Utils.fmtShort(v), font: { size: 11, family: 'Inter' } }, grid: { color: ChartEngine.getGridColor(), drawBorder: false } },
          y: { ticks: { color: ChartEngine.getTextColor(), font: { size: 11, family: 'Inter' } }, grid: { display: false } },
        },
        onClick: (e, els) => {
          if (els.length > 0) {
            const agent = entries[els[0].index].name;
            App.openDrillModal('agent', agent);
          }
        },
      },
    });
  },

  buildSparkline() {
    const existing = State.charts['sparkline'];
    if (existing) { try { existing.destroy(); } catch(e) {} }
    const data = State.filteredData;
    const grouped = {};
    data.forEach(r => { if (r.DateStr) grouped[r.DateStr] = (grouped[r.DateStr] || 0) + r.Revenue; });
    const sorted = Object.entries(grouped).sort((a,b) => a[0].localeCompare(b[0]));
    const values = sorted.slice(-14).map(([,v]) => v);
    const ctx = document.getElementById('sparklineRevenue')?.getContext('2d');
    if (!ctx || !values.length) return;

    State.charts.sparkline = new Chart(ctx, {
      type: 'line',
      data: {
        labels: values.map((_, i) => i),
        datasets: [{ data: values, borderColor: '#2563EB', borderWidth: 1.5, pointRadius: 0, tension: 0.4, fill: true, backgroundColor: 'rgba(37,99,235,0.1)' }],
      },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { enabled: false } }, scales: { x: { display: false }, y: { display: false } }, animation: false },
    });
  },

  buildModalTrend(subset, label) {
    if (State.modalChart) { try { State.modalChart.destroy(); } catch(e) {} }
    const grouped = {};
    subset.forEach(r => { if (r.DateStr) grouped[r.DateStr] = (grouped[r.DateStr] || 0) + r.Revenue; });
    const sorted = Object.entries(grouped).sort((a,b) => a[0].localeCompare(b[0]));
    const ctx = document.getElementById('modalTrendChart')?.getContext('2d');
    if (!ctx) return;

    const gradient = ctx.createLinearGradient(0, 0, 0, 200);
    gradient.addColorStop(0, 'rgba(37,99,235,0.3)');
    gradient.addColorStop(1, 'rgba(37,99,235,0.01)');

    State.modalChart = new Chart(ctx, {
      type: 'line',
      data: {
        labels: sorted.map(([k]) => Utils.formatDateShort(new Date(k))),
        datasets: [{
          label,
          data: sorted.map(([,v]) => v),
          borderColor: '#2563EB',
          backgroundColor: gradient,
          borderWidth: 2,
          pointRadius: 3,
          tension: 0.4,
          fill: true,
        }],
      },
      options: {
        ...ChartEngine.defaultOpts,
        plugins: {
          ...ChartEngine.defaultOpts.plugins,
          legend: { display: false },
          tooltip: { ...ChartEngine.defaultOpts.plugins.tooltip, callbacks: { label: ctx => ' ' + Utils.fmt(ctx.raw) } },
        },
        scales: {
          x: { ticks: { color: '#94A3B8', font: { size: 11, family: 'Inter' } }, grid: { color: '#1E293B' } },
          y: { ticks: { color: '#94A3B8', callback: v => Utils.fmtShort(v), font: { size: 11, family: 'Inter' } }, grid: { color: '#1E293B' } },
        },
      },
    });
  },

  updateAll() {
    ChartEngine.buildRevenueTrend();
    ChartEngine.buildRevenueByManager();
    ChartEngine.buildRevenueByClient();
    ChartEngine.buildManagerPerformance();
    ChartEngine.buildTopAgents();
    ChartEngine.buildSparkline();
  },
};

/* =====================================================
   UI RENDERER
   ===================================================== */
const Renderer = {
  updateKPIs(kpi) {
    // Total Revenue
    const revEl = document.getElementById('kpiRevValue');
    if (revEl) { revEl.classList.remove('skeleton'); revEl.textContent = Utils.fmt(kpi.totalRev); }

    const growthEl = document.getElementById('kpiRevGrowth');
    if (growthEl) {
      const g = kpi.growthPct;
      growthEl.className = `kpi-growth ${g >= 0 ? 'positive' : 'negative'}`;
      growthEl.innerHTML = `<i class="fas fa-arrow-${g >= 0 ? 'up' : 'down'}"></i> ${Math.abs(g).toFixed(1)}%`;
    }

    // Team Goal
    const goalPctEl = document.getElementById('kpiGoalPct');
    if (goalPctEl) { goalPctEl.classList.remove('skeleton'); goalPctEl.textContent = kpi.teamGoalPct.toFixed(1) + '%'; }
    const goalBar = document.getElementById('kpiGoalBar');
    if (goalBar) goalBar.style.width = Utils.clamp(kpi.teamGoalPct, 0, 100) + '%';
    const goalMeta = document.getElementById('kpiGoalMeta');
    if (goalMeta) goalMeta.textContent = `${Utils.fmt(kpi.totalRev)} / ${Utils.fmt(kpi.teamGoal)}`;

    // MTD Pace Badge
    const paceEl = document.getElementById('kpiPaceBadge');
    if (paceEl) {
      const labels = { 'on-track': '✅ On Track', 'ahead': '🚀 Ahead of Pace', 'behind': '⚠️ Behind Pace', 'critical': '🔴 Critical' };
      const classes = { 'on-track': 'pace-on-track', 'ahead': 'pace-ahead', 'behind': 'pace-behind', 'critical': 'pace-critical' };
      paceEl.innerHTML = `<span class="pace-badge ${classes[kpi.paceStatus]}">${labels[kpi.paceStatus]}</span>`;
    }

    // Today Revenue
    const todayEl = document.getElementById('kpiTodayVal');
    if (todayEl) { todayEl.classList.remove('skeleton'); todayEl.textContent = Utils.fmt(kpi.todayRev); }
    const dailyGoalEl = document.getElementById('kpiDailyGoal');
    if (dailyGoalEl) dailyGoalEl.textContent = Utils.fmt(kpi.dailyGoal);
    const todayAchEl = document.getElementById('kpiTodayAch');
    if (todayAchEl) todayAchEl.textContent = kpi.todayAchPct.toFixed(1) + '%';
    const todayBar = document.getElementById('kpiTodayBar');
    if (todayBar) {
      const pct = Utils.clamp(kpi.todayAchPct, 0, 100);
      todayBar.style.width = pct + '%';
      todayBar.style.background = pct >= 100 ? '#16A34A' : pct >= 75 ? '#F59E0B' : '#DC2626';
    }

    // Clients
    const clientsEl = document.getElementById('kpiClientsVal');
    if (clientsEl) { clientsEl.classList.remove('skeleton'); clientsEl.textContent = kpi.clients.toLocaleString(); }
    const clientsMeta = document.getElementById('kpiClientsMeta');
    if (clientsMeta) clientsMeta.textContent = `In ${State.filters.preset} period`;
    const transEl = document.getElementById('kpiTransactions');
    if (transEl) transEl.textContent = kpi.transactions.toLocaleString();
    const avgDayEl = document.getElementById('kpiAvgDay');
    if (avgDayEl) avgDayEl.textContent = Utils.fmtShort(kpi.avgDay);

    // MTD Card
    const mtdEl = document.getElementById('kpiMTDVal');
    if (mtdEl) { mtdEl.classList.remove('skeleton'); mtdEl.textContent = (kpi.paceRatio * 100).toFixed(1) + '%'; }
    const mtdExpEl = document.getElementById('kpiMTDExpected');
    if (mtdExpEl) mtdExpEl.textContent = Utils.fmt(kpi.expectedRev);

    const eBarPct  = Utils.clamp(Utils.pct(kpi.expectedRev, kpi.teamGoal), 0, 100);
    const aBarPct  = Utils.clamp(Utils.pct(kpi.totalRev, kpi.teamGoal), 0, 100);
    const eBar = document.getElementById('mtdExpectedBar');
    const aBar = document.getElementById('mtdActualBar');
    if (eBar) eBar.style.width = eBarPct + '%';
    if (aBar) { aBar.style.width = aBarPct + '%'; aBar.style.background = aBarPct >= eBarPct ? '#16A34A' : '#DC2626'; }

    // Alert Banner
    Renderer.updateAlertBanner(kpi);
  },

  updateAlertBanner(kpi) {
    const banner = document.getElementById('alertBanner');
    if (!banner) return;

    if (kpi.paceStatus === 'critical') {
      banner.className = 'alert-banner danger';
      banner.innerHTML = `<i class="fas fa-exclamation-circle"></i> <strong>Critical Alert:</strong> Team revenue is significantly below pace. Expected ${Utils.fmt(kpi.expectedRev)}, achieved ${Utils.fmt(kpi.totalRev)} (${(kpi.paceRatio*100).toFixed(1)}% of expected).`;
      banner.classList.remove('hidden');
    } else if (kpi.paceStatus === 'behind') {
      banner.className = 'alert-banner warning';
      banner.innerHTML = `<i class="fas fa-exclamation-triangle"></i> <strong>Behind Pace:</strong> Team is at ${(kpi.paceRatio*100).toFixed(1)}% of expected revenue. Expected ${Utils.fmt(kpi.expectedRev)}, achieved ${Utils.fmt(kpi.totalRev)}.`;
      banner.classList.remove('hidden');
    } else if (kpi.paceStatus === 'ahead') {
      banner.className = 'alert-banner success';
      banner.innerHTML = `<i class="fas fa-check-circle"></i> <strong>Ahead of Pace!</strong> Team is at ${(kpi.paceRatio*100).toFixed(1)}% of expected revenue. Excellent performance!`;
      banner.classList.remove('hidden');
    } else {
      banner.classList.add('hidden');
    }
  },

  updateManagerCards() {
    const grid = document.getElementById('managerCardsGrid');
    if (!grid) return;
    grid.innerHTML = '';

    const data    = State.filteredData;
    const mgrGoal = State.config.MONTHLY_GOAL_PER_MANAGER;
    const grouped = Utils.groupBy(data, 'Manager');
    const colors  = ['#2563EB', '#16A34A', '#F59E0B'];

    const mgrData = State.config.MANAGERS.map((m, i) => {
      const mData   = grouped[m] || [];
      const rev     = Utils.sumBy(mData, 'Revenue');
      const pct     = Utils.pct(rev, mgrGoal);
      const clients = Utils.unique(mData.map(r => r.Client)).length;
      const agents  = Utils.unique(mData.map(r => r.Agent)).length;
      return { name: m, rev, pct, clients, agents, color: colors[i], txCount: mData.length };
    }).sort((a,b) => b.rev - a.rev);

    mgrData.forEach((m, i) => {
      const card = document.createElement('div');
      card.className = 'manager-card fade-in';
      card.style.setProperty('--card-color', m.color);
      card.style.cssText += `--card-color:${m.color};`;
      card.querySelector ? null : null;
      const pctColor = m.pct >= 100 ? '#16A34A' : m.pct >= 75 ? '#F59E0B' : '#DC2626';
      const barW = Utils.clamp(m.pct, 0, 100);
      card.innerHTML = `
        <div style="position:absolute;top:0;left:0;right:0;height:4px;background:${m.color};border-radius:var(--radius) var(--radius) 0 0;"></div>
        <div class="manager-card-header">
          <div>
            <div class="manager-name">${m.name}</div>
            <div style="font-size:11px;color:var(--text3);margin-top:2px;">${m.agents} Agent${m.agents !== 1 ? 's' : ''}</div>
          </div>
          <div class="manager-rank">#${i+1}</div>
        </div>
        <div class="manager-revenue">${Utils.fmt(m.rev)}</div>
        <div class="manager-goal-row">
          <span class="manager-goal-label">Goal: ${Utils.fmt(mgrGoal)}</span>
          <span class="manager-goal-pct" style="color:${pctColor}">${m.pct.toFixed(1)}%</span>
        </div>
        <div class="manager-progress">
          <div class="manager-progress-fill" style="width:${barW}%;background:${m.color};"></div>
        </div>
        <div class="manager-stats">
          <div class="manager-stat">
            <div class="manager-stat-label">Clients</div>
            <div class="manager-stat-val">${m.clients}</div>
          </div>
          <div class="manager-stat">
            <div class="manager-stat-label">Deals</div>
            <div class="manager-stat-val">${m.txCount}</div>
          </div>
          <div class="manager-stat">
            <div class="manager-stat-label">Daily Goal</div>
            <div class="manager-stat-val">${Utils.fmtShort(mgrGoal / State.workingDays)}</div>
          </div>
        </div>
      `;
      card.addEventListener('click', () => App.openDrillModal('manager', m.name));
      grid.appendChild(card);
    });
  },

  updateLeaderboard() {
    const grid = document.getElementById('leaderboardGrid');
    if (!grid) return;

    const data    = State.filteredData;
    const grouped = Utils.groupBy(data, 'Agent');
    const totalRev = Utils.sumBy(data, 'Revenue');
    const entries = Object.entries(grouped)
      .map(([k,v]) => ({ name: k, rev: Utils.sumBy(v,'Revenue'), txCount: v.length }))
      .sort((a,b) => b.rev - a.rev);

    const badge = document.getElementById('agent-count-badge');
    if (badge) badge.textContent = `${entries.length} Agents`;

    grid.innerHTML = '';
    const maxRev = entries[0]?.rev || 1;

    entries.slice(0, 10).forEach((e, i) => {
      const item = document.createElement('div');
      item.className = `leaderboard-item rank-${i+1 <= 3 ? i+1 : 'other'} fade-in`;
      const pct = Utils.pct(e.rev, totalRev);
      const rankClass = i < 3 ? `r${i+1}` : '';
      const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : '';
      item.innerHTML = `
        <div class="lb-rank ${rankClass}">${medal || ('#' + (i+1))}</div>
        <div class="lb-name">${e.name}</div>
        <div class="lb-revenue">${Utils.fmt(e.rev)}</div>
        <div class="lb-pct">${pct.toFixed(1)}% contribution • ${e.txCount} deals</div>
        <div class="lb-bar-wrap"><div class="lb-bar" style="width:${Utils.pct(e.rev, maxRev)}%;"></div></div>
      `;
      item.addEventListener('click', () => App.openDrillModal('agent', e.name));
      grid.appendChild(item);
    });

    if (entries.length === 0) {
      grid.innerHTML = '<div class="no-data-msg"><i class="fas fa-users"></i>No agent data in selected period.</div>';
    }
  },

  updateHistorical() {
    const allData = State.rawData;
    const now     = new Date();

    // Month over Month
    const curMStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const curMEnd   = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    const prvMStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const prvMEnd   = new Date(now.getFullYear(), now.getMonth(), 0);
    const curMRev   = Utils.sumBy(allData.filter(r => r.Date >= curMStart && r.Date <= curMEnd), 'Revenue');
    const prvMRev   = Utils.sumBy(allData.filter(r => r.Date >= prvMStart && r.Date <= prvMEnd), 'Revenue');
    Renderer.setHist('histCurrMonthVal', 'histPrevMonthVal', 'histMonthChange', 'histMonthArrow', curMRev, prvMRev);

    const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    const el1 = document.getElementById('histCurrMonth');
    const el2 = document.getElementById('histPrevMonth');
    if (el1) el1.textContent = months[now.getMonth()];
    if (el2) el2.textContent = months[now.getMonth() > 0 ? now.getMonth()-1 : 11];

    // Quarter over Quarter
    const q = Utils.getQuarter(now) - 1;
    const curQStart = new Date(now.getFullYear(), q*3, 1);
    const curQEnd   = new Date(now.getFullYear(), q*3+3, 0);
    const pq = q > 0 ? q-1 : 3;
    const pqy = q > 0 ? now.getFullYear() : now.getFullYear()-1;
    const prvQStart = new Date(pqy, pq*3, 1);
    const prvQEnd   = new Date(pqy, pq*3+3, 0);
    const curQRev   = Utils.sumBy(allData.filter(r => r.Date >= curQStart && r.Date <= curQEnd), 'Revenue');
    const prvQRev   = Utils.sumBy(allData.filter(r => r.Date >= prvQStart && r.Date <= prvQEnd), 'Revenue');
    Renderer.setHist('histCurrQtrVal','histPrevQtrVal','histQtrChange','histQtrArrow', curQRev, prvQRev);

    // Year over Year
    const curYStart = new Date(now.getFullYear(), 0, 1);
    const curYEnd   = new Date(now.getFullYear(), 11, 31);
    const prvYStart = new Date(now.getFullYear()-1, 0, 1);
    const prvYEnd   = new Date(now.getFullYear()-1, 11, 31);
    const curYRev   = Utils.sumBy(allData.filter(r => r.Date >= curYStart && r.Date <= curYEnd), 'Revenue');
    const prvYRev   = Utils.sumBy(allData.filter(r => r.Date >= prvYStart && r.Date <= prvYEnd), 'Revenue');
    Renderer.setHist('histCurrYearVal','histPrevYearVal','histYearChange','histYearArrow', curYRev, prvYRev);
  },

  setHist(curId, prvId, chId, arrowId, cur, prv) {
    const curEl   = document.getElementById(curId);
    const prvEl   = document.getElementById(prvId);
    const chEl    = document.getElementById(chId);
    const arrowEl = document.getElementById(arrowId);

    if (curEl) curEl.textContent = Utils.fmt(cur);
    if (prvEl) prvEl.textContent = Utils.fmt(prv);

    if (chEl) {
      const diff = cur - prv;
      const pct  = prv === 0 ? 100 : Utils.pct(diff, prv);
      const cls  = diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat';
      const icon = diff > 0 ? '↑' : diff < 0 ? '↓' : '→';
      chEl.className = `hist-change ${cls}`;
      chEl.textContent = `${icon} ${Math.abs(pct).toFixed(1)}% (${diff >= 0 ? '+' : ''}${Utils.fmt(diff)})`;
    }
    if (arrowEl) {
      const diff = cur - prv;
      const col  = diff > 0 ? '#16A34A' : diff < 0 ? '#DC2626' : '#94A3B8';
      arrowEl.style.color = col;
      arrowEl.querySelector('i').className = `fas fa-arrow-${diff > 0 ? 'up' : diff < 0 ? 'down' : 'right'}`;
    }
  },

  updateTable() {
    const tbody  = document.getElementById('salesTableBody');
    const info   = document.getElementById('tableInfo');
    if (!tbody) return;

    let data = [...State.filteredData];
    const search = State.tableSearch.toLowerCase();

    // Search
    if (search) {
      data = data.filter(r =>
        (r.Client  || '').toLowerCase().includes(search) ||
        (r.Agent   || '').toLowerCase().includes(search) ||
        (r.Manager || '').toLowerCase().includes(search) ||
        (r.Number  || '').toLowerCase().includes(search) ||
        (r.HRMS    || '').toLowerCase().includes(search)
      );
    }

    // Sort
    data.sort((a, b) => {
      let vA = a[State.sortCol], vB = b[State.sortCol];
      if (State.sortCol === 'Revenue') { vA = parseFloat(vA) || 0; vB = parseFloat(vB) || 0; }
      else if (State.sortCol === 'Date') { vA = vA?.getTime() || 0; vB = vB?.getTime() || 0; }
      else { vA = String(vA || '').toLowerCase(); vB = String(vB || '').toLowerCase(); }
      const dir = State.sortDir === 'asc' ? 1 : -1;
      return vA < vB ? -dir : vA > vB ? dir : 0;
    });

    // Pagination
    const ps = State.pageSize === 'all' ? data.length : parseInt(State.pageSize);
    const total = data.length;
    const totalPages = Math.ceil(total / ps) || 1;
    State.currentPage = Utils.clamp(State.currentPage, 1, totalPages);
    const start = (State.currentPage - 1) * ps;
    const page  = data.slice(start, start + ps);

    if (info) info.textContent = `Showing ${Math.min(start+1, total)}-${Math.min(start+ps, total)} of ${total} records`;

    tbody.innerHTML = '';
    const mgrColors = {};
    State.config.MANAGERS.forEach((m, i) => mgrColors[m] = ['#2563EB','#16A34A','#F59E0B'][i]);

    if (page.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" class="table-loading"><i class="fas fa-inbox" style="font-size:24px;display:block;margin-bottom:8px;"></i>No records found.</td></tr>';
    } else {
      page.forEach(r => {
        const tr = document.createElement('tr');
        const mgrColor = mgrColors[r.Manager] || '#64748B';
        tr.innerHTML = `
          <td>${r.Date ? Utils.formatDate(r.Date) : '—'}</td>
          <td class="clickable-cell" data-type="client" data-val="${r.Client}">${r.Client || '—'}</td>
          <td class="clickable-cell" data-type="agent"  data-val="${r.Agent}">${r.Agent || '—'}</td>
          <td>
            <span class="badge-manager" style="background:${mgrColor}22;color:${mgrColor};">
              ${r.Manager || '—'}
            </span>
          </td>
          <td class="revenue-cell">${Utils.fmt(r.Revenue)}</td>
          <td>${r.Number || '—'}</td>
          <td>${r.HRMS || '—'}</td>
        `;
        tbody.appendChild(tr);
      });

      // Add click handlers
      tbody.querySelectorAll('.clickable-cell').forEach(cell => {
        cell.addEventListener('click', () => {
          const type = cell.dataset.type;
          const val  = cell.dataset.val;
          if (val && val !== '—') App.openDrillModal(type, val);
        });
      });
    }

    Renderer.updatePagination(totalPages);
    Renderer.updateSortIndicators();
  },

  updatePagination(totalPages) {
    const el = document.getElementById('pagination');
    if (!el) return;
    el.innerHTML = '';

    const addBtn = (label, page, disabled, active) => {
      const btn = document.createElement('button');
      btn.className = `page-btn ${disabled ? 'disabled' : ''} ${active ? 'active' : ''}`;
      btn.innerHTML = label;
      if (!disabled) btn.addEventListener('click', () => {
        State.currentPage = page;
        Renderer.updateTable();
      });
      el.appendChild(btn);
    };

    addBtn('<i class="fas fa-chevron-left"></i>', State.currentPage - 1, State.currentPage === 1, false);
    const range = 3;
    let start = Math.max(1, State.currentPage - range);
    let end   = Math.min(totalPages, State.currentPage + range);
    if (start > 1) { addBtn('1', 1, false, false); if (start > 2) { const dots = document.createElement('span'); dots.textContent = '...'; dots.style.cssText = 'padding:0 4px;color:var(--text3);font-size:12px;'; el.appendChild(dots); } }
    for (let i = start; i <= end; i++) addBtn(i, i, false, i === State.currentPage);
    if (end < totalPages) { if (end < totalPages - 1) { const dots = document.createElement('span'); dots.textContent = '...'; dots.style.cssText = 'padding:0 4px;color:var(--text3);font-size:12px;'; el.appendChild(dots); } addBtn(totalPages, totalPages, false, false); }
    addBtn('<i class="fas fa-chevron-right"></i>', State.currentPage + 1, State.currentPage === totalPages, false);
  },

  updateSortIndicators() {
    document.querySelectorAll('.data-table th.sortable').forEach(th => {
      th.classList.remove('sort-asc', 'sort-desc');
      if (th.dataset.col === State.sortCol) th.classList.add(State.sortDir === 'asc' ? 'sort-asc' : 'sort-desc');
    });
  },
};

/* =====================================================
   EXPORT ENGINE
   ===================================================== */
const ExportEngine = {
  getFileName(ext) {
    const now = new Date();
    const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    const preset = State.filters.preset.charAt(0).toUpperCase() + State.filters.preset.slice(1);
    return `TeamNaeem_Report_${preset}_${months[now.getMonth()]}${now.getFullYear()}.${ext}`;
  },

  async exportPDF() {
    Toast.info('Generating PDF', 'Please wait...');
    try {
      const { jsPDF } = window.jspdf;
      const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      const now  = new Date();
      const kpi  = KPIEngine.compute();
      const { start, end } = FilterEngine.getDateRange();

      // Title Page
      pdf.setFillColor(15, 23, 42);
      pdf.rect(0, 0, 297, 210, 'F');
      pdf.setTextColor(255, 255, 255);
      pdf.setFontSize(28); pdf.setFont('helvetica','bold');
      pdf.text('TEAM NAEEM LIVE REPORT', 148.5, 70, { align: 'center' });
      pdf.setFontSize(14); pdf.setFont('helvetica','normal');
      pdf.setTextColor(100, 116, 139);
      pdf.text('Executive Sales Intelligence Dashboard', 148.5, 85, { align: 'center' });
      pdf.setFontSize(11); pdf.setTextColor(148, 163, 184);
      pdf.text(`Period: ${Utils.formatDate(start)} — ${Utils.formatDate(end)}`, 148.5, 100, { align: 'center' });
      pdf.text(`Generated: ${now.toLocaleString()}`, 148.5, 110, { align: 'center' });

      // KPI Summary (page 2)
      pdf.addPage();
      pdf.setFillColor(248, 250, 252);
      pdf.rect(0, 0, 297, 210, 'F');
      pdf.setTextColor(15, 23, 42);
      pdf.setFontSize(16); pdf.setFont('helvetica','bold');
      pdf.text('KPI Summary', 20, 20);

      const kpis = [
        ['Total Revenue', Utils.fmt(kpi.totalRev)],
        ['Team Goal Progress', kpi.teamGoalPct.toFixed(1) + '%'],
        ['Today\'s Revenue', Utils.fmt(kpi.todayRev)],
        ['Daily Goal', Utils.fmt(kpi.dailyGoal)],
        ['Today Achievement', kpi.todayAchPct.toFixed(1) + '%'],
        ['Active Clients', kpi.clients.toString()],
        ['Total Transactions', kpi.transactions.toString()],
        ['MTD Pace', (kpi.paceRatio * 100).toFixed(1) + '%'],
        ['Expected Revenue', Utils.fmt(kpi.expectedRev)],
        ['Working Days', State.workingDays.toString()],
      ];

      pdf.setFontSize(11);
      kpis.forEach(([label, val], i) => {
        const col = i % 2 === 0 ? 20 : 155;
        const row = Math.floor(i / 2) * 18 + 35;
        pdf.setFillColor(241, 245, 249);
        pdf.roundedRect(col, row, 130, 14, 3, 3, 'F');
        pdf.setFont('helvetica','normal'); pdf.setTextColor(100, 116, 139);
        pdf.text(label, col + 6, row + 9);
        pdf.setFont('helvetica','bold'); pdf.setTextColor(15, 23, 42);
        pdf.text(val, col + 124, row + 9, { align: 'right' });
      });

      // Manager Summary
      pdf.addPage();
      pdf.setFillColor(248, 250, 252);
      pdf.rect(0, 0, 297, 210, 'F');
      pdf.setTextColor(15, 23, 42);
      pdf.setFontSize(16); pdf.setFont('helvetica','bold');
      pdf.text('Manager Performance', 20, 20);

      const grouped = Utils.groupBy(State.filteredData, 'Manager');
      State.config.MANAGERS.forEach((m, i) => {
        const mData = grouped[m] || [];
        const rev   = Utils.sumBy(mData, 'Revenue');
        const pct   = Utils.pct(rev, State.config.MONTHLY_GOAL_PER_MANAGER);
        const y = 35 + i * 50;
        pdf.setFillColor(255, 255, 255);
        pdf.roundedRect(20, y, 257, 42, 4, 4, 'F');
        pdf.setFont('helvetica','bold'); pdf.setFontSize(12); pdf.setTextColor(15, 23, 42);
        pdf.text(m, 28, y + 12);
        pdf.setFont('helvetica','normal'); pdf.setFontSize(10); pdf.setTextColor(100, 116, 139);
        pdf.text(`Revenue: ${Utils.fmt(rev)}   Goal: ${Utils.fmt(State.config.MONTHLY_GOAL_PER_MANAGER)}   Achievement: ${pct.toFixed(1)}%`, 28, y + 24);
        // Progress bar bg
        pdf.setFillColor(226, 232, 240); pdf.roundedRect(28, y + 30, 240, 5, 2, 2, 'F');
        const cols = [[37,99,235],[22,163,74],[245,158,11]];
        pdf.setFillColor(...cols[i % cols.length]);
        pdf.roundedRect(28, y + 30, Math.min(pct / 100, 1) * 240, 5, 2, 2, 'F');
      });

      // Dashboard Snapshot
      const mainEl = document.getElementById('mainContent');
      if (mainEl) {
        pdf.addPage();
        try {
          const canvas = await html2canvas(mainEl, { scale: 0.7, useCORS: true, backgroundColor: '#F8FAFC' });
          const imgData = canvas.toDataURL('image/jpeg', 0.85);
          const ratio = canvas.height / canvas.width;
          const w = 257; const h = Math.min(w * ratio, 185);
          pdf.addImage(imgData, 'JPEG', 20, 20, w, h);
        } catch(e) { console.warn('Snapshot failed', e); }
      }

      pdf.save(ExportEngine.getFileName('pdf'));
      Toast.success('PDF Exported', ExportEngine.getFileName('pdf'));
    } catch (err) {
      console.error(err);
      Toast.error('PDF Export Failed', err.message);
    }
  },

  exportExcel() {
    try {
      const wb = XLSX.utils.book_new();
      const data = State.filteredData;
      const kpi  = KPIEngine.compute();
      const { start, end } = FilterEngine.getDateRange();

      // Sheet 1 – Sales Data
      const rows = data.map(r => ({
        Date:    r.Date ? Utils.formatDate(r.Date) : '',
        Client:  r.Client,
        Agent:   r.Agent,
        Manager: r.Manager,
        Revenue: r.Revenue,
        Number:  r.Number,
        HRMS:    r.HRMS,
      }));
      const ws1 = XLSX.utils.json_to_sheet(rows);
      ws1['!cols'] = [{ wch: 15 }, { wch: 25 }, { wch: 20 }, { wch: 25 }, { wch: 15 }, { wch: 18 }, { wch: 15 }];
      XLSX.utils.book_append_sheet(wb, ws1, 'Sales Data');

      // Sheet 2 – Dashboard Summary
      const summary = [
        ['TEAM NAEEM LIVE REPORT — Dashboard Summary', ''],
        ['Generated', new Date().toLocaleString()],
        ['Period', `${Utils.formatDate(start)} — ${Utils.formatDate(end)}`],
        ['', ''],
        ['KPI', 'Value'],
        ['Total Revenue', kpi.totalRev],
        ['Team Goal', kpi.teamGoal],
        ['Team Goal Progress %', kpi.teamGoalPct.toFixed(1) + '%'],
        ['Today Revenue', kpi.todayRev],
        ['Daily Goal', kpi.dailyGoal],
        ['Today Achievement %', kpi.todayAchPct.toFixed(1) + '%'],
        ['Active Clients', kpi.clients],
        ['Total Transactions', kpi.transactions],
        ['Avg Revenue/Day', kpi.avgDay.toFixed(2)],
        ['MTD Pace %', (kpi.paceRatio * 100).toFixed(1) + '%'],
        ['Expected Revenue', kpi.expectedRev.toFixed(2)],
        ['Working Days (Month)', State.workingDays],
        ['Elapsed Working Days', kpi.elapsedWD],
        ['', ''],
        ['Manager Performance', ''],
        ['Manager', 'Revenue', 'Goal', 'Achievement %', 'Clients', 'Agents', 'Deals'],
      ];
      const grouped = Utils.groupBy(data, 'Manager');
      State.config.MANAGERS.forEach(m => {
        const mData = grouped[m] || [];
        const rev   = Utils.sumBy(mData, 'Revenue');
        summary.push([
          m, rev, State.config.MONTHLY_GOAL_PER_MANAGER,
          Utils.pct(rev, State.config.MONTHLY_GOAL_PER_MANAGER).toFixed(1) + '%',
          Utils.unique(mData.map(r => r.Client)).length,
          Utils.unique(mData.map(r => r.Agent)).length,
          mData.length,
        ]);
      });

      const ws2 = XLSX.utils.aoa_to_sheet(summary);
      ws2['!cols'] = [{ wch: 30 }, { wch: 20 }, { wch: 15 }, { wch: 18 }, { wch: 12 }, { wch: 12 }, { wch: 10 }];
      XLSX.utils.book_append_sheet(wb, ws2, 'Dashboard Summary');

      // Sheet 3 – Agent Data
      const agentGrouped = Utils.groupBy(data, 'Agent');
      const agentData = [['Rank','Agent','Manager','Revenue','Contribution %','Deals','Clients']];
      Object.entries(agentGrouped)
        .map(([k,v]) => ({ name: k, rev: Utils.sumBy(v,'Revenue'), mgr: v[0]?.Manager, deals: v.length, clients: Utils.unique(v.map(r=>r.Client)).length }))
        .sort((a,b) => b.rev - a.rev)
        .forEach((e, i) => {
          agentData.push([i+1, e.name, e.mgr, e.rev, Utils.pct(e.rev, kpi.totalRev).toFixed(1)+'%', e.deals, e.clients]);
        });
      const ws3 = XLSX.utils.aoa_to_sheet(agentData);
      ws3['!cols'] = [{ wch: 6 }, { wch: 25 }, { wch: 25 }, { wch: 15 }, { wch: 16 }, { wch: 8 }, { wch: 10 }];
      XLSX.utils.book_append_sheet(wb, ws3, 'Agent Performance');

      XLSX.writeFile(wb, ExportEngine.getFileName('xlsx'));
      Toast.success('Excel Exported', ExportEngine.getFileName('xlsx'));
    } catch(err) {
      console.error(err);
      Toast.error('Excel Export Failed', err.message);
    }
  },

  exportWord() {
    try {
      const kpi = KPIEngine.compute();
      const { start, end } = FilterEngine.getDateRange();
      const now = new Date();

      const grouped = Utils.groupBy(State.filteredData, 'Manager');
      let mgrRows = State.config.MANAGERS.map(m => {
        const mData = grouped[m] || [];
        const rev   = Utils.sumBy(mData, 'Revenue');
        return `<tr><td>${m}</td><td>${Utils.fmt(rev)}</td><td>${Utils.fmt(State.config.MONTHLY_GOAL_PER_MANAGER)}</td><td>${Utils.pct(rev, State.config.MONTHLY_GOAL_PER_MANAGER).toFixed(1)}%</td></tr>`;
      }).join('');

      const agentGrouped = Utils.groupBy(State.filteredData, 'Agent');
      const topAgents = Object.entries(agentGrouped)
        .map(([k,v]) => ({ name: k, rev: Utils.sumBy(v,'Revenue') }))
        .sort((a,b) => b.rev - a.rev).slice(0, 10);
      let agentRows = topAgents.map((e, i) => `<tr><td>${i+1}</td><td>${e.name}</td><td>${Utils.fmt(e.rev)}</td><td>${Utils.pct(e.rev, kpi.totalRev).toFixed(1)}%</td></tr>`).join('');

      const html = `
        <html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
        <head><meta charset='utf-8'><title>Team Naeem Report</title>
        <style>
          body { font-family: Calibri, sans-serif; font-size: 11pt; color: #0F172A; }
          h1 { color: #0F172A; font-size: 22pt; text-align: center; }
          h2 { color: #2563EB; font-size: 14pt; border-bottom: 2px solid #2563EB; padding-bottom: 4px; }
          h3 { color: #475569; font-size: 12pt; }
          .subtitle { text-align: center; color: #64748B; font-size: 12pt; }
          .meta { text-align: center; color: #94A3B8; font-size: 10pt; margin-bottom: 20px; }
          table { border-collapse: collapse; width: 100%; margin: 12px 0; }
          th { background: #0F172A; color: white; padding: 8px 12px; text-align: left; font-size: 10pt; }
          td { padding: 7px 12px; border-bottom: 1px solid #E2E8F0; font-size: 10pt; }
          tr:nth-child(even) td { background: #F8FAFC; }
          .kpi-grid { display: flex; flex-wrap: wrap; gap: 12px; margin: 16px 0; }
          .kpi-box { border: 1px solid #E2E8F0; padding: 12px 16px; border-radius: 8px; min-width: 160px; }
          .kpi-label { font-size: 9pt; color: #64748B; text-transform: uppercase; letter-spacing: 0.5px; }
          .kpi-value { font-size: 18pt; font-weight: bold; color: #0F172A; }
          .page-break { page-break-before: always; }
        </style></head><body>
        <h1>TEAM NAEEM LIVE REPORT</h1>
        <p class="subtitle">Executive Sales Intelligence Dashboard</p>
        <p class="meta">Period: ${Utils.formatDate(start)} — ${Utils.formatDate(end)} &nbsp;|&nbsp; Generated: ${now.toLocaleString()}</p>

        <h2>KPI Summary</h2>
        <div class="kpi-grid">
          <div class="kpi-box"><div class="kpi-label">Total Revenue</div><div class="kpi-value">${Utils.fmt(kpi.totalRev)}</div></div>
          <div class="kpi-box"><div class="kpi-label">Team Goal Progress</div><div class="kpi-value">${kpi.teamGoalPct.toFixed(1)}%</div></div>
          <div class="kpi-box"><div class="kpi-label">Today's Revenue</div><div class="kpi-value">${Utils.fmt(kpi.todayRev)}</div></div>
          <div class="kpi-box"><div class="kpi-label">Active Clients</div><div class="kpi-value">${kpi.clients}</div></div>
          <div class="kpi-box"><div class="kpi-label">MTD Pace</div><div class="kpi-value">${(kpi.paceRatio*100).toFixed(1)}%</div></div>
          <div class="kpi-box"><div class="kpi-label">Transactions</div><div class="kpi-value">${kpi.transactions}</div></div>
        </div>

        <h2>Manager Performance</h2>
        <table><thead><tr><th>Manager</th><th>Revenue</th><th>Goal</th><th>Achievement</th></tr></thead>
        <tbody>${mgrRows}</tbody></table>

        <div class="page-break"></div>
        <h2>Top 10 Agents</h2>
        <table><thead><tr><th>#</th><th>Agent</th><th>Revenue</th><th>Contribution %</th></tr></thead>
        <tbody>${agentRows}</tbody></table>

        <h2>Sales Transactions</h2>
        <table><thead><tr><th>Date</th><th>Client</th><th>Agent</th><th>Manager</th><th>Revenue</th><th>Number</th></tr></thead>
        <tbody>${State.filteredData.slice(0, 200).map(r => `<tr><td>${r.Date ? Utils.formatDate(r.Date) : ''}</td><td>${r.Client}</td><td>${r.Agent}</td><td>${r.Manager}</td><td>${Utils.fmt(r.Revenue)}</td><td>${r.Number}</td></tr>`).join('')}</tbody></table>
        ${State.filteredData.length > 200 ? `<p style="color:#64748B;font-size:9pt;">... and ${State.filteredData.length - 200} more records. Export Excel for full data.</p>` : ''}
        </body></html>
      `;

      const blob = new Blob(['\ufeff', html], { type: 'application/msword' });
      const url  = URL.createObjectURL(blob);
      const a    = document.createElement('a');
      a.href = url; a.download = ExportEngine.getFileName('doc');
      a.click(); URL.revokeObjectURL(url);
      Toast.success('Word Exported', ExportEngine.getFileName('doc'));
    } catch(err) {
      console.error(err);
      Toast.error('Word Export Failed', err.message);
    }
  },
};

/* =====================================================
   DATE PICKER SETUP
   ===================================================== */
const DatePickers = {
  startPicker: null,
  endPicker: null,

  init() {
    const opts = {
      dateFormat: 'Y-m-d',
      allowInput: false,
      disableMobile: true,
      onChange: (dates, str) => {
        State.filters.preset = 'custom';
        document.querySelectorAll('.preset-btn').forEach(b => b.classList.remove('active'));
        DatePickers.syncDates();
      },
    };
    DatePickers.startPicker = flatpickr('#startDate', { ...opts, onReady: (_, str, fp) => { DatePickers.startPicker = fp; } });
    DatePickers.endPicker   = flatpickr('#endDate',   { ...opts, onReady: (_, str, fp) => { DatePickers.endPicker = fp; } });
  },

  syncDates() {
    const s = DatePickers.startPicker?.selectedDates[0];
    const e = DatePickers.endPicker?.selectedDates[0];
    if (s) { State.filters.startDate = s; document.getElementById('startDate').value = Utils.formatDate(s); }
    if (e) { State.filters.endDate   = e; document.getElementById('endDate').value   = Utils.formatDate(e); }
  },

  setRange(start, end) {
    if (DatePickers.startPicker) DatePickers.startPicker.setDate(start, false);
    if (DatePickers.endPicker)   DatePickers.endPicker.setDate(end, false);
    document.getElementById('startDate').value = Utils.formatDate(start);
    document.getElementById('endDate').value   = Utils.formatDate(end);
    State.filters.startDate = start;
    State.filters.endDate   = end;
  },

  updateFromPreset() {
    const { start, end } = FilterEngine.getDateRange();
    DatePickers.setRange(start, end);
  },
};

/* =====================================================
   AUTO REFRESH
   ===================================================== */
const AutoRefresh = {
  start() {
    AutoRefresh.stop();
    State.countdownSeconds = State.config.REFRESH_INTERVAL;
    AutoRefresh.tick();
    State.countdownTimer = setInterval(AutoRefresh.tick, 1000);
    State.refreshTimer   = setInterval(App.loadAndRender, State.config.REFRESH_INTERVAL * 1000);
  },
  stop() {
    if (State.refreshTimer)   clearInterval(State.refreshTimer);
    if (State.countdownTimer) clearInterval(State.countdownTimer);
  },
  tick() {
    const el = document.getElementById('nextRefresh');
    if (el) el.textContent = State.countdownSeconds + 's';
    State.countdownSeconds--;
    if (State.countdownSeconds < 0) State.countdownSeconds = State.config.REFRESH_INTERVAL;
  },
  updateLastUpdated() {
    const el = document.getElementById('lastUpdated');
    if (el && State.lastUpdated) {
      el.textContent = State.lastUpdated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    }
  },
};

/* =====================================================
   CLOCK
   ===================================================== */
const Clock = {
  start() {
    Clock.update();
    setInterval(Clock.update, 1000);
  },
  update() {
    const now = new Date();
    const dateEl = document.getElementById('headerDate');
    const timeEl = document.getElementById('headerTime');
    if (dateEl) dateEl.textContent = now.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
    if (timeEl) timeEl.textContent = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  },
};

/* =====================================================
   DARK MODE
   ===================================================== */
const DarkMode = {
  init() {
    State.darkMode = localStorage.getItem('tnr_dark') === 'true';
    DarkMode.apply();
  },
  toggle() {
    State.darkMode = !State.darkMode;
    localStorage.setItem('tnr_dark', State.darkMode);
    DarkMode.apply();
    // Rebuild charts with correct colors
    setTimeout(ChartEngine.updateAll, 100);
  },
  apply() {
    document.documentElement.setAttribute('data-theme', State.darkMode ? 'dark' : 'light');
    const btn = document.getElementById('darkModeBtn');
    if (btn) btn.querySelector('i').className = `fas fa-${State.darkMode ? 'sun' : 'moon'}`;
  },
};

/* =====================================================
   MAIN APPLICATION
   ===================================================== */
const App = {
  async init() {
    Settings.load();
    DarkMode.init();
    Clock.start();
    DatePickers.init();
    App.bindEvents();

    // Set default filter to monthly
    State.filters.preset = 'monthly';
    DatePickers.updateFromPreset();

    // Load data
    const ok = await DataLoader.load();
    LoadingManager.setProgress(90);

    if (ok && State.rawData.length > 0) {
      FilterEngine.populateDropdowns();
      App.render();
      Toast.success('Dashboard Ready', `Loaded ${State.rawData.length} records`);
    } else if (State.rawData.length === 0) {
      Toast.warning('No Data', 'Sheet appears empty. Check URL and sharing settings.');
      // Still render with empty state
      App.render();
    }

    LoadingManager.hide();
    AutoRefresh.start();
  },

  render() {
    FilterEngine.apply();
    const kpi = KPIEngine.compute();
    Renderer.updateKPIs(kpi);
    Renderer.updateManagerCards();
    Renderer.updateLeaderboard();
    Renderer.updateHistorical();
    Renderer.updateTable();
    ChartEngine.updateAll();
    AutoRefresh.updateLastUpdated();
  },

  async loadAndRender() {
    const btn = document.getElementById('refreshBtn');
    if (btn) { btn.querySelector('i').classList.add('fa-spin'); }
    AutoRefresh.stop();
    State.countdownSeconds = State.config.REFRESH_INTERVAL;

    const ok = await DataLoader.load();
    if (ok) {
      FilterEngine.populateDropdowns();
      App.render();
      Toast.info('Data Refreshed', `Updated ${State.lastUpdated?.toLocaleTimeString() || ''}`);
    }

    if (btn) { setTimeout(() => btn.querySelector('i').classList.remove('fa-spin'), 800); }
    AutoRefresh.start();
  },

  bindEvents() {
    // Refresh button
    document.getElementById('refreshBtn')?.addEventListener('click', App.loadAndRender);

    // Dark mode
    document.getElementById('darkModeBtn')?.addEventListener('click', DarkMode.toggle);

    // Settings
    document.getElementById('settingsBtn')?.addEventListener('click', () => {
      Settings.populateModal();
      document.getElementById('settingsModal').classList.add('open');
    });

    // Export dropdown
    const exportBtn  = document.getElementById('exportDropdownBtn');
    const exportMenu = document.getElementById('exportMenu');
    exportBtn?.addEventListener('click', (e) => { e.stopPropagation(); exportMenu.classList.toggle('open'); });
    document.addEventListener('click', () => exportMenu?.classList.remove('open'));

    // Preset buttons
    document.querySelectorAll('.preset-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.preset-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        State.filters.preset = btn.dataset.preset;
        DatePickers.updateFromPreset();
        State.currentPage = 1;
        App.render();
      });
    });

    // Apply / Reset filters
    document.getElementById('applyFiltersBtn')?.addEventListener('click', () => {
      DatePickers.syncDates();
      State.currentPage = 1;
      App.render();
    });
    document.getElementById('resetFiltersBtn')?.addEventListener('click', () => {
      State.filters = { preset: 'monthly', startDate: null, endDate: null, manager: '', agent: '', client: '' };
      document.getElementById('managerFilter').value = '';
      document.getElementById('agentFilter').value   = '';
      document.getElementById('clientFilter').value  = '';
      document.querySelectorAll('.preset-btn').forEach(b => b.classList.remove('active'));
      document.querySelector('.preset-btn[data-preset="monthly"]')?.classList.add('active');
      DatePickers.updateFromPreset();
      State.currentPage = 1;
      App.render();
    });

    // Filter dropdowns
    document.getElementById('managerFilter')?.addEventListener('change', e => { State.filters.manager = e.target.value; });
    document.getElementById('agentFilter')?.addEventListener('change',   e => { State.filters.agent   = e.target.value; });
    document.getElementById('clientFilter')?.addEventListener('change',  e => { State.filters.client  = e.target.value; });

    // Trend toggle
    document.querySelectorAll('#trendToggle .chart-toggle-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#trendToggle .chart-toggle-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        State.trendView = btn.dataset.view;
        ChartEngine.buildRevenueTrend();
      });
    });

    // Table sort
    document.querySelectorAll('.data-table th.sortable').forEach(th => {
      th.addEventListener('click', () => {
        const col = th.dataset.col;
        if (State.sortCol === col) State.sortDir = State.sortDir === 'asc' ? 'desc' : 'asc';
        else { State.sortCol = col; State.sortDir = 'asc'; }
        State.currentPage = 1;
        Renderer.updateTable();
      });
    });

    // Table search
    let searchTimeout;
    document.getElementById('tableSearch')?.addEventListener('input', e => {
      clearTimeout(searchTimeout);
      searchTimeout = setTimeout(() => {
        State.tableSearch = e.target.value;
        State.currentPage = 1;
        Renderer.updateTable();
      }, 300);
    });

    // Page size
    document.getElementById('pageSizeSelect')?.addEventListener('change', e => {
      State.pageSize = e.target.value === 'all' ? 'all' : parseInt(e.target.value);
      State.currentPage = 1;
      Renderer.updateTable();
    });
  },

  openDrillModal(type, value) {
    const allData = State.filteredData;
    let subset;

    switch (type) {
      case 'manager': subset = allData.filter(r => r.Manager === value); break;
      case 'agent':   subset = allData.filter(r => r.Agent   === value); break;
      case 'client':  subset = allData.filter(r => r.Client  === value); break;
      default: subset = allData;
    }

    if (!subset.length) { Toast.warning('No Data', `No records found for ${value}`); return; }

    State.drillData = { type, value, subset };

    const totalRev  = Utils.sumBy(subset, 'Revenue');
    const totalTeam = Utils.sumBy(allData, 'Revenue');
    const clients   = Utils.unique(subset.map(r => r.Client)).length;
    const agents    = Utils.unique(subset.map(r => r.Agent)).length;

    // Modal title
    const typeLabels = { manager: 'Manager', agent: 'Agent', client: 'Client' };
    const icons = { manager: 'fa-user-tie', agent: 'fa-user', client: 'fa-building' };
    document.getElementById('drillModalTitle').textContent = `${typeLabels[type]}: ${value}`;
    document.getElementById('drillModalIcon').className = `fas ${icons[type] || 'fa-chart-bar'} modal-icon`;

    // KPI Row
    const kpiRow = document.getElementById('modalKpiRow');
    if (kpiRow) {
      kpiRow.innerHTML = `
        <div class="modal-kpi"><div class="modal-kpi-label">Total Revenue</div><div class="modal-kpi-val">${Utils.fmt(totalRev)}</div></div>
        <div class="modal-kpi"><div class="modal-kpi-label">Team Contribution</div><div class="modal-kpi-val">${Utils.pct(totalRev, totalTeam).toFixed(1)}%</div></div>
        <div class="modal-kpi"><div class="modal-kpi-label">Transactions</div><div class="modal-kpi-val">${subset.length}</div></div>
        <div class="modal-kpi"><div class="modal-kpi-label">${type === 'client' ? 'Agents' : 'Clients'}</div><div class="modal-kpi-val">${type === 'client' ? agents : clients}</div></div>
      `;
    }

    // Chart
    setTimeout(() => { ChartEngine.buildModalTrend(subset, value); }, 50);

    // Table
    const thead = document.getElementById('modalTableHead');
    const tbody = document.getElementById('modalTableBody');
    if (thead) thead.innerHTML = '<tr><th>Date</th><th>Client</th><th>Agent</th><th>Manager</th><th>Revenue</th><th>Number</th></tr>';
    if (tbody) {
      const rows = subset.slice(0, 100);
      tbody.innerHTML = rows.map(r => `
        <tr>
          <td>${r.Date ? Utils.formatDate(r.Date) : '—'}</td>
          <td>${r.Client || '—'}</td>
          <td>${r.Agent || '—'}</td>
          <td>${r.Manager || '—'}</td>
          <td class="revenue-cell">${Utils.fmt(r.Revenue)}</td>
          <td>${r.Number || '—'}</td>
        </tr>
      `).join('');
      if (subset.length > 100) tbody.innerHTML += `<tr><td colspan="6" style="text-align:center;color:var(--text3);font-size:12px;">... ${subset.length - 100} more records</td></tr>`;
    }

    document.getElementById('drillModal').classList.add('open');
    document.body.style.overflow = 'hidden';
  },

  closeDrillModal(e, force) {
    if (force || (e && e.target === document.getElementById('drillModal'))) {
      document.getElementById('drillModal').classList.remove('open');
      document.body.style.overflow = '';
      State.drillData = null;
      if (State.modalChart) { try { State.modalChart.destroy(); } catch(err) {} State.modalChart = null; }
    }
  },

  closeSettingsModal(e, force) {
    if (force || (e && e.target === document.getElementById('settingsModal'))) {
      document.getElementById('settingsModal').classList.remove('open');
      document.body.style.overflow = '';
    }
  },

  saveSettings() {
    Settings.apply();
    App.closeSettingsModal(null, true);
    Toast.info('Settings Saved', 'Reloading data...');
    AutoRefresh.stop();
    setTimeout(App.loadAndRender, 500);
  },

  addManagerInput() {
    const list = document.getElementById('settingsManagersList');
    const row = document.createElement('div');
    row.className = 'manager-input-row';
    row.innerHTML = `
      <input type="text" class="settings-input manager-input" placeholder="Manager Name" />
      <button class="btn-icon-sm" onclick="App.removeManagerInput(this)"><i class="fas fa-times"></i></button>
    `;
    list.appendChild(row);
  },

  removeManagerInput(btn) {
    btn.closest('.manager-input-row').remove();
  },

  toggleChartType(chartKey) {
    if (chartKey === 'revenueTrend') {
      State.revTrendType = State.revTrendType === 'line' ? 'bar' : 'line';
      ChartEngine.buildRevenueTrend();
    }
  },

  downloadChart(canvasId) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const a   = document.createElement('a');
    a.href    = url;
    a.download = `chart_${canvasId}_${Date.now()}.png`;
    a.click();
    Toast.success('Chart Downloaded', `${canvasId}.png`);
  },

  exportPDF:   () => ExportEngine.exportPDF(),
  exportExcel: () => ExportEngine.exportExcel(),
  exportWord:  () => ExportEngine.exportWord(),

  exportModalData() {
    if (!State.drillData) return;
    const { type, value, subset } = State.drillData;
    const wb  = XLSX.utils.book_new();
    const rows = subset.map(r => ({
      Date: r.Date ? Utils.formatDate(r.Date) : '',
      Client: r.Client, Agent: r.Agent, Manager: r.Manager,
      Revenue: r.Revenue, Number: r.Number, HRMS: r.HRMS,
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    XLSX.utils.book_append_sheet(wb, ws, `${type}_${value}`.slice(0, 31));
    XLSX.writeFile(wb, `TeamNaeem_${type}_${value}_${Date.now()}.xlsx`);
    Toast.success('Exported', `${subset.length} records exported`);
  },
};

/* =====================================================
   BOOTSTRAP
   ===================================================== */
document.addEventListener('DOMContentLoaded', () => {
  App.init().catch(err => {
    console.error('App init error:', err);
    LoadingManager.hide();
    Toast.error('Initialization Error', err.message);
  });
});
