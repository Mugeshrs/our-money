/* Our Money — family expense, savings, split & debt tracker.
 * No dependencies, no third-party services. Data lives on each device (localStorage)
 * and is synced through a JSON file in YOUR private GitHub repository. */
'use strict';
(() => {
  const VERSION = '1.0.0';
  const K_DB = 'ourmoney.db.v1';
  const K_PREFS = 'ourmoney.prefs.v1';
  const COLLS = ['tx', 'goals', 'debts', 'plans'];
  const PEOPLE = ['p1', 'p2'];

  const TYPE_LABEL = { expense: 'Expense', income: 'Income', saving: 'Saving', debtpay: 'Pay debt', settle: 'Settle up' };
  const DEF_EXP = ['Groceries', 'Food & dining', 'Rent / house', 'Utilities & bills', 'Mobile & internet', 'Transport & fuel',
    'Shopping', 'Health & medical', 'Education', 'Kids', 'Entertainment', 'Travel', 'Gifts & family', 'Household help',
    'Insurance', 'Personal care', 'Other'];
  const DEF_INC = ['Salary', 'Bonus', 'Interest', 'Refund', 'Other income'];
  const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SAR', 'QAR', 'SGD', 'AUD', 'CAD', 'NZD', 'MYR', 'LKR', 'NPR', 'BDT', 'PKR', 'JPY', 'CHF', 'ZAR'];
  const EMOJI = [['grocer', '🛒'], ['food', '🍽️'], ['dining', '🍽️'], ['rent', '🏠'], ['house', '🏠'], ['utilit', '💡'], ['bill', '💡'],
    ['mobile', '📱'], ['internet', '📱'], ['transport', '🚗'], ['fuel', '⛽'], ['shop', '🛍️'], ['health', '💊'], ['medic', '💊'],
    ['educat', '📚'], ['school', '📚'], ['kid', '🧸'], ['entertain', '🎬'], ['travel', '✈️'], ['gift', '🎁'], ['family', '🎁'],
    ['household', '🧹'], ['help', '🧹'], ['insur', '🛡️'], ['personal', '💇'], ['salary', '💼'], ['bonus', '🎉'], ['interest', '🏦'],
    ['refund', '↩️'], ['emi', '🏦'], ['loan', '🏦'], ['card', '💳']];
  const catEmoji = (c = '') => { const l = c.toLowerCase(); for (const [k, e] of EMOJI) if (l.includes(k)) return e; return '🔖'; };

  /* ---------- utils ---------- */
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const r2 = (n) => Math.round((+n || 0) * 100) / 100;
  const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
  const pad = (n) => String(n).padStart(2, '0');
  const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const todayISO = () => toISO(new Date());
  const thisMonth = () => todayISO().slice(0, 7);
  const addMonths = (ym, n) => { let [y, m] = ym.split('-').map(Number); m += n; y += Math.floor((m - 1) / 12); m = ((m - 1) % 12 + 12) % 12 + 1; return `${y}-${pad(m)}`; };
  const daysInMonth = (ym) => { const [y, m] = ym.split('-').map(Number); return new Date(y, m, 0).getDate(); };
  const monthLabel = (ym, short) => { const [y, m] = ym.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleString(undefined, { month: short ? 'short' : 'long', year: 'numeric' }); };
  const dateLabel = (iso) => {
    if (iso === todayISO()) return 'Today';
    const y = new Date(); y.setDate(y.getDate() - 1);
    if (iso === toISO(y)) return 'Yesterday';
    const [Y, M, D] = iso.split('-').map(Number);
    return new Date(Y, M - 1, D).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: Y === new Date().getFullYear() ? undefined : 'numeric' });
  };
  const ordinal = (n) => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
  const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : 0);
  const loadJSON = (k, f) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? f; } catch { return f; } };

  const guessCurrency = () => {
    const region = (navigator.language || '').split('-')[1] || '';
    return ({ IN: 'INR', US: 'USD', GB: 'GBP', AE: 'AED', SA: 'SAR', QA: 'QAR', SG: 'SGD', AU: 'AUD', CA: 'CAD', NZ: 'NZD', MY: 'MYR', LK: 'LKR', NP: 'NPR', BD: 'BDT', PK: 'PKR', JP: 'JPY', CH: 'CHF', ZA: 'ZAR', DE: 'EUR', FR: 'EUR', IT: 'EUR', ES: 'EUR', NL: 'EUR', IE: 'EUR' })[region] || 'INR';
  };

  /* ---------- data ---------- */
  function freshDb() {
    return {
      version: 1,
      settings: {
        setupDone: false, currency: guessCurrency(), people: { p1: '', p2: '' }, salary: { p1: 0, p2: 0 },
        defaultShare: 50, expenseCats: DEF_EXP.slice(), incomeCats: DEF_INC.slice(), budgets: {}, budgetAdj: {}, leftoverUsed: {}, alertAt: 80, salaryDay: 0, updatedAt: 0,
      },
      tx: [], goals: [], debts: [], plans: [],
    };
  }
  function normalize(d) {
    d = d && typeof d === 'object' ? d : {};
    const f = freshDb();
    const s = Object.assign({}, f.settings, d.settings || {});
    s.people = Object.assign({}, f.settings.people, s.people);
    s.salary = Object.assign({}, f.settings.salary, s.salary);
    s.budgets = s.budgets && typeof s.budgets === 'object' ? s.budgets : {};
    s.alertAt = clamp(Math.round(+s.alertAt || 80), 50, 100);
    s.salaryDay = clamp(Math.round(+s.salaryDay || 0), 0, 31);
    for (const k of ['budgetAdj', 'leftoverUsed', 'logins']) s[k] = s[k] && typeof s[k] === 'object' ? s[k] : {};
    if (!Array.isArray(s.expenseCats) || !s.expenseCats.length) s.expenseCats = DEF_EXP.slice();
    if (!Array.isArray(s.incomeCats) || !s.incomeCats.length) s.incomeCats = DEF_INC.slice();
    const out = { version: 1, settings: s };
    for (const c of COLLS) out[c] = Array.isArray(d[c]) ? d[c].filter((r) => r && r.id) : [];
    return out;
  }
  function merge(a, b) {
    const out = { version: 1, settings: (a.settings.updatedAt || 0) >= (b.settings.updatedAt || 0) ? a.settings : b.settings };
    for (const c of COLLS) {
      const m = new Map();
      for (const r of [...a[c], ...b[c]]) { const e = m.get(r.id); if (!e || (r.updatedAt || 0) > (e.updatedAt || 0)) m.set(r.id, r); }
      out[c] = [...m.values()].sort((x, y) => (x.id < y.id ? -1 : 1));
    }
    return out;
  }
  function sameData(a, b) {
    if ((a.settings.updatedAt || 0) !== (b.settings.updatedAt || 0)) return false;
    for (const c of COLLS) {
      if (a[c].length !== b[c].length) return false;
      const m = new Map(b[c].map((r) => [r.id, r.updatedAt]));
      for (const r of a[c]) if (m.get(r.id) !== r.updatedAt) return false;
    }
    return true;
  }

  let db = normalize(loadJSON(K_DB, null));
  const prefs = Object.assign({ me: 'p1', lastSync: 0, dirty: false }, loadJSON(K_PREFS, {}));
  prefs.sync = Object.assign({ owner: '', repo: '', branch: 'main', path: 'data.json', token: '' }, prefs.sync || {});
  const ui = { tab: 'home', month: thisMonth(), histType: 'all', histQuery: '' };

  const persist = () => { try { localStorage.setItem(K_DB, JSON.stringify(db)); } catch (e) { toast('Could not save on this device: ' + e.message); } };
  const savePrefs = () => localStorage.setItem(K_PREFS, JSON.stringify(prefs));
  const live = (c) => db[c].filter((r) => !r.deleted);
  const byId = (c, id) => (id ? db[c].find((r) => r.id === id && !r.deleted) : undefined);
  function put(c, rec) {
    rec.updatedAt = Math.max(Date.now(), (rec.updatedAt || 0) + 1);
    const i = db[c].findIndex((r) => r.id === rec.id);
    if (i >= 0) db[c][i] = rec; else db[c].push(rec);
  }
  function del(c, id) {
    const i = db[c].findIndex((r) => r.id === id);
    if (i >= 0) db[c][i] = { id, deleted: true, updatedAt: Math.max(Date.now(), (db[c][i].updatedAt || 0) + 1) };
  }
  function setSettings(patch) {
    db.settings = Object.assign({}, db.settings, patch);
    db.settings.updatedAt = Math.max(Date.now(), (db.settings.updatedAt || 0) + 1);
  }
  function commit() { persist(); prefs.dirty = true; savePrefs(); render(); queueSync(); checkBudgets(); checkDues(); }

  const S = () => db.settings;
  const P = (p) => (p === 'joint' ? 'Joint' : (S().people[p] || (p === 'p1' ? 'Partner 1' : 'Partner 2')));
  const other = (p) => (p === 'p1' ? 'p2' : 'p1');
  const initial = (p) => (P(p).trim()[0] || '?').toUpperCase();

  /* ---------- money ---------- */
  const fmts = {};
  function fmt(dec) {
    const key = S().currency + dec;
    if (!fmts[key]) {
      try { fmts[key] = new Intl.NumberFormat(undefined, { style: 'currency', currency: S().currency, minimumFractionDigits: dec, maximumFractionDigits: dec }); }
      catch { fmts[key] = new Intl.NumberFormat(undefined, { minimumFractionDigits: dec, maximumFractionDigits: dec }); }
    }
    return fmts[key];
  }
  function money(n, sign = false) {
    const v = r2(n);
    const s = fmt(Number.isInteger(v) ? 0 : 2).format(Math.abs(v));
    return (v < 0 ? '−' : sign && v > 0 ? '+' : '') + s;
  }
  function curSymbol() {
    try { return fmt(0).formatToParts(0).find((p) => p.type === 'currency')?.value || ''; } catch { return ''; }
  }

  /* ---------- calculations ---------- */
  const shareOf = (t) => (Number.isFinite(+t.share) ? clamp(+t.share, 0, 100) : S().defaultShare);
  const monthOf = (t) => t.forMonth || (t.date || '').slice(0, 7);
  const txIn = (m) => live('tx').filter((t) => t.date && monthOf(t) === m);
  // Month a salary dated `date` belongs to, given the "credited early" setting.
  function salaryMonthFor(date) {
    const d = S().salaryDay, m = date.slice(0, 7);
    if (!d) return m;
    const due = Math.min(d, daysInMonth(m));
    return +date.slice(8, 10) >= due - 5 ? addMonths(m, 1) : m; // a few days early still counts
  }
  // Date a salary for month m is normally credited.
  function salaryDateFor(m) {
    const d = S().salaryDay;
    if (!d) return m === thisMonth() ? todayISO() : `${m}-01`;
    const prev = addMonths(m, -1), iso = `${prev}-${pad(Math.min(d, daysInMonth(prev)))}`;
    return iso > todayISO() ? todayISO() : iso;
  }
  const sortTx = (a, b) => (a.date === b.date ? (b.createdAt || 0) - (a.createdAt || 0) : a.date < b.date ? 1 : -1);

  function monthStats(m) {
    const s = { income: 0, expense: 0, saving: 0, debt: 0, byCat: {}, person: {} };
    for (const p of PEOPLE) s.person[p] = { income: 0, share: 0, paid: 0, saved: 0, debt: 0 };
    for (const t of txIn(m)) {
      const a = +t.amount || 0, pp = s.person[t.by];
      if (t.type === 'income') { s.income += a; if (pp) pp.income += a; }
      else if (t.type === 'expense') {
        s.expense += a; s.byCat[t.category || 'Other'] = (s.byCat[t.category || 'Other'] || 0) + a;
        const sh = shareOf(t); s.person.p1.share += a * sh / 100; s.person.p2.share += a * (100 - sh) / 100;
        if (pp) pp.paid += a;
      } else if (t.type === 'saving') { const v = t.withdraw ? -a : a; s.saving += v; if (pp) pp.saved += v; }
      else if (t.type === 'debtpay') { const c = debtPayCounted(t); s.debt += c; s.cardBill = (s.cardBill || 0) + (a - c); if (pp) pp.debt += c; }
    }
    s.left = s.income - s.expense - s.saving - s.debt;
    return s;
  }
  // A credit-card bill payment mostly covers purchases already counted as expenses when they were made,
  // so only the part that pays off what was owed when the card was added counts as "debt paid".
  function debtPayCounted(t) {
    const d = byId('debts', t.debtId);
    if (!d || d.kind !== 'card' || t.interest) return +t.amount || 0;
    let opening = +d.amount || 0;
    const pays = live('tx').filter((x) => x.type === 'debtpay' && x.debtId === d.id).sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt || 0) - (b.createdAt || 0));
    for (const x of pays) { const c = Math.min(opening, +x.amount || 0); opening -= c; if (x.id === t.id) return c; }
    return 0;
  }
  // Positive => p2 owes p1. Negative => p1 owes p2.
  function splitBalance() {
    let n = 0;
    for (const t of live('tx')) {
      const a = +t.amount || 0;
      if (t.type === 'expense') {
        const sh = shareOf(t);
        if (t.by === 'p1') n += a * (100 - sh) / 100;
        else if (t.by === 'p2') n -= a * sh / 100;
      } else if (t.type === 'settle') {
        if (t.by === 'p1') n += a; else if (t.by === 'p2') n -= a;
      }
    }
    return r2(n);
  }
  function goalStats(goalId) {
    const s = { saved: 0, p1: 0, p2: 0, joint: 0 };
    for (const t of live('tx')) {
      if (t.type !== 'saving' || (t.goalId || '') !== goalId) continue;
      const v = t.withdraw ? -t.amount : +t.amount;
      s.saved += v; s[t.by] = (s[t.by] || 0) + v;
    }
    return s;
  }
  // Interest payments (t.interest) don't reduce what's owed; principal payments do.
  function debtStats(d) {
    let paid = 0, interest = 0; const by = { p1: 0, p2: 0, joint: 0 };
    for (const t of live('tx')) {
      if (t.type !== 'debtpay' || t.debtId !== d.id) continue;
      if (t.interest) { interest += +t.amount; continue; }
      paid += +t.amount; by[t.by] = (by[t.by] || 0) + +t.amount;
    }
    let charged = 0;
    if (d.kind === 'card') for (const t of live('tx')) if (t.type === 'expense' && t.method === 'card:' + d.id) charged += +t.amount;
    return { paid: r2(paid), interest: r2(interest), charged: r2(charged), remaining: r2(Math.max(0, (+d.amount || 0) + charged - paid)), by };
  }
  // Payment methods for an expense: cash, UPI, bank, or one of your credit cards (card:<debtId>).
  const cards = () => live('debts').filter((d) => d.kind === 'card' && !d.closed);
  // Cards of the person paying (and joint cards).
  function methodItems(by) {
    const mine = cards().filter((c) => !by || by === 'joint' || !c.owner || c.owner === 'joint' || c.owner === by);
    return [['cash', '💵 Cash'], ['upi', '📱 UPI'], ...mine.map((c) => [`card:${c.id}`, `💳 ${c.owner && c.owner !== 'joint' && by === 'joint' ? P(c.owner) + '’s ' : ''}${c.name}`]), ...(mine.length ? [] : [['credit', '💳 Credit card']]), ['bank', '🏦 Bank']];
  }
  function methodLabel(m) {
    if (!m) return '';
    if (m.startsWith('card:')) { const c = byId('debts', m.slice(5)); return `💳 ${c ? c.name : 'Credit card'}`; }
    return { cash: '💵 Cash', upi: '📱 UPI', credit: '💳 Credit card', debit: '🏧 Debit card', bank: '🏦 Bank' }[m] || m;
  }
  // Credit card bill: due on d.dueDay each month. Paid if a payment was recorded in the 25 days before it.
  function cardDue(d) {
    if (d.kind !== 'card' || d.closed || !d.dueDay) return null;
    const pays = live('tx').filter((t) => t.type === 'debtpay' && t.debtId === d.id).map((t) => t.date);
    const dueIn = (m) => `${m}-${pad(Math.min(d.dueDay, daysInMonth(m)))}`;
    const paidFor = (due) => pays.some((x) => daysUntil(x) >= daysUntil(due) - 25); // paid in the 25 days before (or any time after)
    const thisDue = dueIn(thisMonth()), owed = debtStats(d).remaining;
    if (todayISO() > thisDue && thisDue >= (d.createdOn || '') && !paidFor(thisDue) && owed > 0) return { nd: thisDue, owed, overdue: true };
    const nd = todayISO() <= thisDue && !paidFor(thisDue) ? thisDue : dueIn(addMonths(thisMonth(), 1));
    return { nd, owed, overdue: false };
  }
  const isInterestOnly = (d) => d && d.repay === 'interest';
  const monthsBetween = (a, b) => { const [ay, am] = a.split('-').map(Number), [by, bm] = b.split('-').map(Number); return (by - ay) * 12 + (bm - am); };
  function addMonthsDate(iso, n) { const m = addMonths(iso.slice(0, 7), n), d = Math.min(+iso.slice(8, 10), daysInMonth(m)); return `${m}-${pad(d)}`; }
  const daysUntil = (iso) => Math.round((new Date(iso + 'T00:00:00') - new Date(todayISO() + 'T00:00:00')) / 86400000);
  // Interest for one period on the principal still owed (simple interest, as gold loans charge).
  function interestDue(d) {
    const rate = +d.rate || 0, every = +d.every || 1, princ = debtStats(d).remaining;
    return Math.round(princ * rate / 100 * (d.rateUnit === 'month' ? every : every / 12));
  }
  function dueDates(d, upto = 600) { const out = []; for (let k = 1; k <= upto; k++) out.push(addMonthsDate(d.startDate, k * (+d.every || 1))); return out; }
  // First due date whose interest hasn't been paid yet.
  function nextDue(d) {
    if (!isInterestOnly(d) || !d.startDate || d.closed) return '';
    const paid = new Set(live('tx').filter((t) => t.type === 'debtpay' && t.debtId === d.id && t.interest && t.period).map((t) => t.period));
    for (const due of dueDates(d, 400)) if (!paid.has(due)) return due;
    return '';
  }
  const dateLabelLong = (iso) => new Date(iso + 'T00:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  const planAmount = (p) => { const d = p.interest || p.card ? byId('debts', p.debtId) : null; return d ? (p.card ? debtStats(d).remaining : interestDue(d)) : +p.amount || 0; };
  function plansFor(m) {
    return live('plans')
      .filter((p) => (p.recurring ? (p.startMonth || '0000-00') <= m && (!p.endMonth || m <= p.endMonth) && (!(p.every > 1) || monthsBetween(p.startMonth, m) % p.every === 0) : p.month === m))
      .filter((p) => { if (!p.card || planDoneTx(p, m)) return true; const d = byId('debts', p.debtId); return d && !d.closed && debtStats(d).remaining > 0; }) // nothing to pay on the card → no to-do
      .sort((a, b) => (a.dueDay || 99) - (b.dueDay || 99) || String(a.title).localeCompare(b.title));
  }
  const planDoneTx = (p, m) => {
    const id = p.done && p.done[m]; const t = id ? byId('tx', id) : undefined;
    if (t || !(p.interest || p.card)) return t;
    if (p.card) return live('tx').find((x) => x.type === 'debtpay' && x.debtId === p.debtId && monthOf(x) === m); // bill paid from the card's button
    return live('tx').find((x) => x.type === 'debtpay' && x.interest && x.debtId === p.debtId && (x.period || '').startsWith(m)); // paid from the loan card
  };

  /* ---------- rendering helpers ---------- */
  const ICON = {
    left: '<svg viewBox="0 0 24 24"><path d="m15 18-6-6 6-6"/></svg>',
    right: '<svg viewBox="0 0 24 24"><path d="m9 18 6-6-6-6"/></svg>',
    check: '<svg viewBox="0 0 24 24"><path d="M5 12l5 5L20 7"/></svg>',
    plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  };
  function monthBar() {
    const m = ui.month;
    return `<div class="monthbar">
      <button class="round-btn" data-act="month" data-d="-1" aria-label="Previous month">${ICON.left}</button>
      <h1>${esc(monthLabel(m))}</h1>
      ${m !== thisMonth() ? '<button class="today" data-act="month" data-d="0">Today</button>' : ''}
      <button class="round-btn" data-act="month" data-d="1" aria-label="Next month">${ICON.right}</button>
    </div>`;
  }
  function txInfo(t) {
    switch (t.type) {
      case 'income': return { ico: catEmoji(t.category), title: t.category || 'Income', cls: 'pos', amt: money(t.amount, true) };
      case 'saving': { const g = byId('goals', t.goalId); return { ico: t.withdraw ? '📤' : '🐷', title: `${t.withdraw ? 'Withdrew from' : 'Saved to'} ${g ? g.name : 'General savings'}`, cls: 'acc', amt: (t.withdraw ? '+' : '') + money(t.amount) }; }
      case 'debtpay': { const d = byId('debts', t.debtId); return { ico: t.interest ? '💸' : d && d.kind === 'card' ? '💳' : '🏦', title: t.interest ? `Interest · ${d ? d.name : 'loan'}` : d && d.kind === 'card' ? `${d.name} bill paid` : `Paid ${d ? d.name : 'debt'}`, cls: 'warn', amt: money(-t.amount) }; }
      case 'settle': return { ico: '🤝', title: `${P(t.by)} paid ${P(t.to || other(t.by))}`, cls: 'muted', amt: money(t.amount) };
      default: return { ico: catEmoji(t.category), title: t.category || 'Expense', cls: '', amt: money(-t.amount) };
    }
  }
  function splitText(t) {
    if (t.type !== 'expense') return '';
    const sh = shareOf(t);
    if (sh === 100) return `only ${P('p1')}`;
    if (sh === 0) return `only ${P('p2')}`;
    return sh === 50 ? 'split 50/50' : `split ${sh}/${100 - sh}`;
  }
  function txRow(t, showDate) {
    const i = txInfo(t);
    const bits = [];
    if (showDate) bits.push(dateLabel(t.date));
    if (t.type !== 'settle') bits.push(`<span class="tag ${t.by}">${esc(P(t.by))}</span>`);
    const sp = splitText(t); if (sp) bits.push(esc(sp));
    if (t.method) bits.push(esc(methodLabel(t.method)));
    if (t.type === 'debtpay' && debtPayCounted(t) < +t.amount) bits.push('purchases already counted');
    if (t.forMonth && t.forMonth !== t.date.slice(0, 7)) bits.push(`<b>for ${esc(monthLabel(t.forMonth, true).split(' ')[0])}</b>`);
    if (t.note) bits.push(esc(t.note));
    return `<button class="row" data-act="editTx" data-id="${t.id}">
      <div class="ico">${i.ico}</div>
      <div class="main"><div class="title">${esc(i.title)}</div><div class="meta">${bits.join(' · ')}</div></div>
      <div class="amt ${i.cls}">${i.amt}</div>
    </button>`;
  }
  const bar = (value, max, cls = '') => `<div class="track"><i class="${cls}" style="width:${clamp(max > 0 ? (value / max) * 100 : 0, 0, 100).toFixed(1)}%"></i></div>`;
  const avatar = (p, sm) => `<span class="avatar ${p} ${sm ? 'sm' : ''}">${esc(initial(p))}</span>`;
  const options = (list, sel) => list.map((v) => `<option value="${esc(v)}" ${v === sel ? 'selected' : ''}>${esc(v)}</option>`).join('');
  const pills = (name, items, sel, attrs = '') => `<div class="pills">${items.map(([v, l]) => `<label><input type="radio" name="${name}" value="${v}" ${v === sel ? 'checked' : ''} ${attrs}><span>${esc(l)}</span></label>`).join('')}</div>`;
  const whoItems = (joint = true) => [['p1', P('p1')], ['p2', P('p2')], ...(joint ? [['joint', 'Joint a/c']] : [])];

  /* ---------- views ---------- */
  function homeView() {
    const m = ui.month, s = monthStats(m), isNow = m === thisMonth();
    const parts = [['Spent', s.expense, 'var(--neg)'], ['Saved', Math.max(0, s.saving), 'var(--accent-ink)'], ['Debt', s.debt, 'var(--warn)'], ['Left', Math.max(0, s.left), 'color-mix(in srgb, var(--accent-ink) 35%, transparent)']];
    const total = Math.max(s.income, s.expense + Math.max(0, s.saving) + s.debt);
    return `${monthBar()}<div class="stack">
      ${salaryPrompts(m)}
      ${isNow ? leftoverCard() + dueSoonCard() + budgetWatchCard() : ''}
      ${aiKey() && isNow ? `<form class="ask-bar" data-form="aiAsk"><span>✨</span><input type="text" name="q" placeholder="Ask Claude or plan something…" autocomplete="off"><button class="btn sm primary">Ask</button></form>` : ''}
      <section class="card hero">
        <div class="label">${s.income ? 'Left this month' : 'Spent this month'}</div>
        <div class="big">${money(s.income ? s.left : s.expense)}</div>
        <div class="sub">${s.income ? `${pct(s.expense, s.income)}% of income spent · ${pct(Math.max(0, s.saving), s.income)}% saved` : 'Add this month’s salary/income to see what’s left'}</div>
        <div class="flow">
          <div><span>Income</span><b>${money(s.income)}</b></div>
          <div><span>Spent</span><b>${money(s.expense)}</b></div>
          <div><span>Saved</span><b>${money(s.saving)}</b></div>
          <div><span>Debt paid</span><b>${money(s.debt)}</b></div>
        </div>
        ${total > 0 ? `<div class="stackbar">${parts.map(([, v, c]) => `<i style="width:${(v / total) * 100}%;background:${c}"></i>`).join('')}</div>
        <div class="legend">${parts.map(([l, , c]) => `<span style="--c:${c}">${l}</span>`).join('')}</div>` : ''}
      </section>
      <div class="grid2">${balanceCard()}${paceCard(m, s, isNow)}</div>
      <div class="grid2">${categoryCard(s)}${peopleCard(s)}</div>
      ${trendCard(m)}
      <div class="grid2">${upcomingCard(m)}${recentCard(m)}</div>
    </div>`;
  }
  function salaryPrompts(m) {
    if (m > thisMonth()) return '';
    const months = [m];
    if (m === thisMonth() && S().salaryDay) {
      const next = addMonths(m, 1);
      if (salaryDateFor(next) <= todayISO() && salaryMonthFor(todayISO()) === next) months.push(next);
    }
    const out = [];
    const all = live('tx'), first = all.length ? all.reduce((a, t) => (monthOf(t) < a ? monthOf(t) : a), '9999-99') : thisMonth();
    const firstDate = all.length ? all.reduce((a, t) => (t.date < a ? t.date : a), '9999-99-99') : todayISO();
    for (const mm of months) for (const p of PEOPLE) {
      if (mm < first || salaryDateFor(mm) < firstDate) continue; // no reminders for salaries paid before you started
      const amt = +S().salary[p] || 0;
      if (!amt) continue;
      const got = txIn(mm).some((t) => t.type === 'income' && t.by === p && /salary/i.test(t.category || ''));
      if (!got) out.push(`<div class="prompt">${avatar(p, true)}<div class="txt"><b>${esc(P(p))}’s salary</b> for ${esc(monthLabel(mm, true))} isn’t added yet · ${money(amt)}</div>
        <button class="btn sm primary" data-act="addSalary" data-p="${p}" data-m="${mm}">Add</button></div>`);
    }
    return out.join('');
  }
  function balanceCard() {
    const b = splitBalance();
    let body;
    if (Math.abs(b) < 0.01) {
      body = `<div class="who"><b>All settled 🎉</b><span class="muted small">Nobody owes anything on shared expenses</span></div>`;
    } else {
      const debtor = b > 0 ? 'p2' : 'p1', creditor = other(debtor);
      const line = debtor === prefs.me ? `You owe ${esc(P(creditor))}` : creditor === prefs.me ? `${esc(P(debtor))} owes you` : `${esc(P(debtor))} owes ${esc(P(creditor))}`;
      body = `<div class="who"><span class="muted small">${line}</span><b>${money(Math.abs(b))}</b></div>
        <button class="btn sm" data-act="settle">Settle up</button>`;
    }
    return `<section class="card"><div class="card-head"><h3>Shared expense balance</h3></div>
      <div class="balance"><div class="avatars">${avatar('p1')}${avatar('p2')}</div>${body}</div></section>`;
  }
  function paceCard(m, s, isNow) {
    const budget = Object.values(budgetsFor(m)).reduce((a, b) => a + (+b || 0), 0);
    const days = daysInMonth(m), day = isNow ? new Date().getDate() : days;
    const perDay = day ? s.expense / day : 0;
    const projected = isNow ? perDay * days : s.expense;
    let status = '';
    if (budget > 0) {
      const diff = budget - projected;
      status = diff >= 0
        ? `<span class="pos">${isNow ? 'On track' : 'Under budget'} · ${money(diff)} spare</span>`
        : `<span class="neg">${isNow ? 'Heading over' : 'Over budget'} by ${money(-diff)}</span>`;
    }
    return `<section class="card"><div class="card-head"><h3>${isNow ? 'Spending pace' : 'Month summary'}</h3><button class="link" data-act="tab" data-tab="plan">Budgets</button></div>
      <div class="kpis">
        <div class="kpi"><span>Per day</span><b>${money(Math.round(perDay))}</b></div>
        <div class="kpi"><span>${isNow ? 'Projected' : 'Total spent'}</span><b>${money(Math.round(projected))}</b></div>
        <div class="kpi"><span>Budget</span><b>${budget ? money(budget) : '—'}</b></div>
      </div>
      ${budget ? `<div style="margin-top:12px">${bar(s.expense, budget, s.expense > budget ? 'over' : '')}<div class="small" style="margin-top:6px">${status}</div></div>` : `<p class="small muted" style="margin:10px 0 0">Set monthly budgets in <b>Plan</b> to track your pace.</p>`}
    </section>`;
  }
  function categoryCard(s) {
    const rows = Object.entries(s.byCat).sort((a, b) => b[1] - a[1]);
    if (!rows.length) return `<section class="card"><div class="card-head"><h3>Where it went</h3></div><div class="empty">No expenses yet this month.</div></section>`;
    const top = rows.slice(0, 7), rest = rows.slice(7).reduce((a, [, v]) => a + v, 0);
    const items = top.map(([c, v], i) => ({ label: c, value: v, color: catColor(i) }));
    if (rest > 0) items.push({ label: 'Other', value: rest, color: 'var(--muted)' });
    return `<section class="card"><div class="card-head"><h3>Where it went</h3><span class="muted small">${rows.length} categor${rows.length === 1 ? 'y' : 'ies'}</span></div>
      <div class="pie-wrap">${donut(items, shortMoney(s.expense), 'spent')}
        <div class="pie-legend">${items.map((x) => {
          const b = +budgetsFor(ui.month)[x.label] || 0, over = b && x.value > b;
          return `<button class="pl-row" data-act="catHistory" data-cat="${esc(x.label)}"><i style="background:${x.color}"></i><span class="pl-name">${x.label === 'Other' ? '' : catEmoji(x.label) + ' '}${esc(x.label)}</span><span class="pl-pct">${pct(x.value, s.expense)}%</span><span class="pl-amt ${over ? 'neg' : ''}">${money(x.value)}${b ? `<small>of ${shortMoney(b)}</small>` : ''}</span></button>`;
        }).join('')}</div></div>
    </section>`;
  }
  function peopleCard(s) {
    const r = (label, k) => `<tr><td>${label}</td>${PEOPLE.map((p) => `<td>${money(s.person[p][k])}</td>`).join('')}</tr>`;
    const paidTot = s.person.p1.paid + s.person.p2.paid;
    const whoPaid = paidTot > 0 ? `<div class="who-paid">${donut(PEOPLE.map((p) => ({ label: P(p), value: s.person[p].paid, color: `var(--${p})` })), pct(s.person.p1.paid, paidTot) + '%', P('p1').slice(0, 10))}
        <div class="small"><b>Who paid for expenses</b>${PEOPLE.map((p) => `<div class="wp-row"><span class="tag ${p}">${esc(P(p))}</span> ${money(s.person[p].paid)} <span class="muted">(${pct(s.person[p].paid, paidTot)}%)</span></div>`).join('')}<div class="muted" style="margin-top:4px">Fair share: ${PEOPLE.map((p) => `${esc(P(p))} ${money(s.person[p].share)}`).join(' · ')}</div></div></div>` : '';
    return `<section class="card"><div class="card-head"><h3>Who did what</h3></div>${whoPaid}
      <table class="ptable"><thead><tr><th></th>${PEOPLE.map((p) => `<th><span class="tag ${p}">${esc(P(p))}</span></th>`).join('')}</tr></thead><tbody>
        ${r('Income', 'income')}${r('Paid for expenses', 'paid')}${r('Share of expenses', 'share')}${r('Saved', 'saved')}${r('Debt paid', 'debt')}
      </tbody></table>
      <p class="small muted" style="margin:10px 0 0">Joint-account entries count for both of you and don’t create a balance.</p>
    </section>`;
  }
  function upcomingCard(m) {
    const list = plansFor(m);
    const todo = list.filter((p) => !planDoneTx(p, m));
    return `<section class="card"><div class="card-head"><h3>To do this month</h3><button class="link" data-act="tab" data-tab="plan">${list.length ? `${list.length - todo.length}/${list.length} done` : 'Plan'}</button></div>
      ${todo.length ? `<div class="list">${todo.slice(0, 5).map((p) => planRow(p, m)).join('')}</div>` : `<div class="empty">${list.length ? 'Everything planned is done ✅' : 'Add bills, EMIs and savings you want to do every month in Plan.'}</div>`}
    </section>`;
  }
  function recentCard(m) {
    const list = txIn(m).sort(sortTx).slice(0, 6);
    return `<section class="card"><div class="card-head"><h3>Recent</h3><button class="link" data-act="tab" data-tab="history">See all</button></div>
      ${list.length ? `<div class="list">${list.map((t) => txRow(t, true)).join('')}</div>` : `<div class="empty">Nothing recorded for ${esc(monthLabel(m))}. Tap <b>+</b> to add your first entry.</div>`}
    </section>`;
  }

  function historyView() {
    const chips = [['all', 'All'], ['expense', 'Expenses'], ['income', 'Income'], ['saving', 'Savings'], ['debtpay', 'Debt'], ['settle', 'Settle-ups']];
    return `${monthBar()}<div class="stack">
      <input class="search" type="search" id="histSearch" placeholder="Search notes & categories (all months)" value="${esc(ui.histQuery)}">
      <div class="chips">${chips.map(([k, l]) => `<button class="chip ${ui.histType === k ? 'on' : ''}" data-act="histType" data-k="${k}">${l}</button>`).join('')}</div>
      <section class="card" id="histList">${historyList()}</section>
      <div class="btns"><button class="btn" data-act="exportCsv">Export CSV</button></div>
    </div>`;
  }
  function historyList() {
    const q = ui.histQuery.trim().toLowerCase();
    let list = q ? live('tx') : txIn(ui.month);
    if (ui.histType !== 'all') list = list.filter((t) => t.type === ui.histType);
    if (q) list = list.filter((t) => [t.note, t.category, txInfo(t).title, P(t.by), String(t.amount)].join(' ').toLowerCase().includes(q));
    list.sort(sortTx);
    if (!list.length) return '<div class="empty">No entries found.</div>';
    const total = list.reduce((a, t) => a + (t.type === 'expense' ? +t.amount : 0), 0);
    let html = `<div class="small muted">${list.length} entries${total ? ` · ${money(total)} expenses` : ''}</div><div class="list">`;
    let day = '';
    for (const t of list) {
      if (t.date !== day) {
        day = t.date;
        const dayTotal = list.filter((x) => x.date === day && x.type === 'expense').reduce((a, x) => a + +x.amount, 0);
        html += `<div class="day-head"><span>${esc(dateLabel(day))}</span><span>${dayTotal ? money(dayTotal) : ''}</span></div>`;
      }
      html += txRow(t, false);
    }
    return html + '</div>';
  }

  function planRow(p, m) {
    const t = planDoneTx(p, m);
    const what = p.kind === 'saving' ? (byId('goals', p.goalId)?.name || 'Savings') : p.kind === 'debtpay' ? (byId('debts', p.debtId)?.name || 'Debt') : p.category || TYPE_LABEL[p.kind];
    const meta = [p.dueDay ? `due ${ordinal(p.dueDay)}` : '', what, p.recurring ? (p.every > 1 ? `every ${p.every} months` : 'monthly') : 'this month only', t ? `paid ${money(t.amount)}` : ''].filter(Boolean).map(esc).join(' · ');
    return `<div class="row ${t ? 'done' : ''}">
      <button class="check ${t ? 'on' : ''}" data-act="${t ? 'planUndo' : 'planDo'}" data-id="${p.id}" aria-label="${t ? 'Mark not done' : 'Mark done'}">${ICON.check}</button>
      <div class="main" role="button" tabindex="0" style="cursor:pointer" data-act="editPlan" data-id="${p.id}">
        <div class="title">${esc(p.title)}</div><div class="meta">${meta}</div></div>
      <div class="amt ${p.kind === 'income' ? 'pos' : ''}">${money(t ? t.amount : planAmount(p))}</div>
    </div>`;
  }
  function planView() {
    const m = ui.month, s = monthStats(m), st = S(), list = plansFor(m);
    const salaries = (+st.salary.p1 || 0) + (+st.salary.p2 || 0);
    const sum = (k) => list.filter((p) => p.kind === k).reduce((a, p) => a + planAmount(p), 0);
    const expIncome = salaries + sum('income');
    const bm = budgetsFor(m), adj = st.budgetAdj[m] || {};
    const budgetTotal = Object.values(bm).reduce((a, b) => a + (+b || 0), 0);
    const plannedSave = sum('saving'), plannedDebt = sum('debtpay');
    const free = expIncome - budgetTotal - plannedSave - plannedDebt;
    const cats = [...new Set([...Object.keys(bm), ...Object.keys(s.byCat)])]
      .sort((a, b) => (+bm[b] || 0) - (+bm[a] || 0) || (s.byCat[b] || 0) - (s.byCat[a] || 0));
    const done = list.filter((p) => planDoneTx(p, m)).length;
    return `${monthBar()}<div class="stack">
      <section class="card"><div class="card-head"><h3>Monthly plan</h3></div>
        <table class="ptable"><tbody>
          <tr><td>Expected income (salaries${sum('income') ? ' + other' : ''})</td><td class="pos">${money(expIncome)}</td></tr>
          <tr><td>Spending budgets</td><td>${money(-budgetTotal)}</td></tr>
          <tr><td>Planned savings</td><td>${money(-plannedSave)}</td></tr>
          <tr><td>Planned debt payments / EMIs</td><td>${money(-plannedDebt)}</td></tr>
          <tr><td><b style="color:var(--text)">Unplanned money</b></td><td><b class="${free < 0 ? 'neg' : 'pos'}">${money(free)}</b></td></tr>
        </tbody></table>
        <p class="small muted" style="margin:10px 0 0">${free < 0 ? 'Your plan spends more than you earn — trim a budget or a saving goal.' : 'Tip: move unplanned money into a saving goal or to close a debt faster.'} Actual so far: income ${money(s.income)}, spent ${money(s.expense)}.</p>
      </section>
      <section class="card"><div class="card-head"><h3>Bills, EMIs &amp; savings checklist</h3><span class="muted small">${done}/${list.length} done</span></div>
        ${list.length ? `<div class="list">${list.map((p) => planRow(p, m)).join('')}</div>` : '<div class="empty">Add things you pay or save every month — rent, EMIs, SIPs, school fees. Tick them off as you do them; each tick records the entry.</div>'}
        <div class="btns" style="margin-top:12px"><button class="btn" data-act="newPlan">${ICON.plus} Add planned item</button></div>
      </section>
      <section class="card"><div class="card-head"><h3>Budgets vs actual</h3><button class="link" data-act="editBudgets">Edit budgets</button></div>
        ${alertsHint()}
        ${cats.length ? `<div class="bars">${cats.map((c) => {
          const b = +bm[c] || 0, v = s.byCat[c] || 0, moved = +adj[c] || 0;
          return `<div class="bar-row"><div class="top"><span>${catEmoji(c)} ${esc(c)}</span><span class="num">${money(v)} <span class="muted small">/ ${b ? money(b) : 'no budget'}</span></span></div>${bar(v, b || v, b && v > b ? 'over' : b && v >= b * st.alertAt / 100 ? 'warn' : '')}
            ${b || moved ? `<div class="small ${v > b ? 'neg' : 'muted'}" style="margin-top:4px">${v > b ? `${money(v - b)} over` : `${money(b - v)} left`}${moved ? ` · <span class="${moved > 0 ? 'pos' : ''}">${moved > 0 ? '+' : '−'}${money(Math.abs(moved))} moved ${moved > 0 ? 'in' : 'out'} this month</span>` : ''}</div>` : ''}</div>`;
        }).join('')}</div>` : '<div class="empty">No budgets yet. Set a monthly limit per category, e.g. Petrol or Groceries, and you’ll be warned before you overspend.</div>'}
        <div class="btns" style="margin-top:12px"><button class="btn" data-act="editBudgets">Set budgets</button>${m === thisMonth() && budgetLeftover(m).total > 0 ? `<button class="btn" data-act="moveBudget">↔ Move spare budget</button>` : ''}${aiKey() ? `<button class="btn" data-act="aiSuggest" data-q="${esc(AI_Q.suggest)}">✨ Suggest budgets</button>` : ''}</div>
      </section>
    </div>`;
  }

  function walletView() {
    const goals = live('goals');
    const debts = live('debts');
    const general = goalStats('');
    const savedTotal = goals.reduce((a, g) => a + goalStats(g.id).saved, 0) + general.saved;
    const active = debts.filter((d) => !d.closed), closed = debts.filter((d) => d.closed);
    const debtLeft = active.reduce((a, d) => a + debtStats(d).remaining, 0);
    return `<div class="page-title"><h1>Goals &amp; Debts</h1></div><div class="stack">
      <section class="card"><div class="kpis">
        <div class="kpi"><span>Total saved</span><b class="acc">${money(savedTotal)}</b></div>
        <div class="kpi"><span>Debt remaining</span><b class="${debtLeft ? 'neg' : ''}">${money(debtLeft)}</b></div>
        <div class="kpi"><span>Net position</span><b>${money(savedTotal - debtLeft)}</b></div>
      </div></section>

      <div class="section-title">Savings goals</div>
      <div class="items">
        ${goals.map(goalCard).join('')}
        ${general.saved || !goals.length ? goalCard({ id: '', name: 'General savings', general: true }) : ''}
      </div>
      <div class="btns"><button class="btn" data-act="newGoal">${ICON.plus} New saving goal</button></div>

      <div class="section-title">Debts to close</div>
      <div class="items">${active.length ? active.map(debtCard).join('') : '<div class="card empty">No active debts. Add loans, credit cards or money borrowed to track them until they’re closed.</div>'}</div>
      <div class="btns"><button class="btn" data-act="newDebt">${ICON.plus} Add debt / loan</button></div>
      ${closed.length ? `<div class="section-title">Closed 🎉</div><div class="items">${closed.map(debtCard).join('')}</div>` : ''}
    </div>`;
  }
  function goalCard(g) {
    const s = goalStats(g.id), target = +g.target || 0;
    let need = '';
    if (target > s.saved && g.targetDate) {
      const [ty, tm] = g.targetDate.split('-').map(Number), [ny, nm] = thisMonth().split('-').map(Number);
      const months = Math.max(1, (ty - ny) * 12 + (tm - nm));
      need = `Save ${money(Math.ceil((target - s.saved) / months))}/month to reach it by ${monthLabel(g.targetDate.slice(0, 7), true)}`;
    } else if (target && s.saved >= target) need = 'Goal reached 🎉';
    const tot = Math.max(0, s.p1) + Math.max(0, s.p2) + Math.max(0, s.joint);
    return `<section class="card item">
      <div class="card-head" style="margin:0"><h3>🐷 ${esc(g.name)}</h3>${g.general ? '' : `<button class="link" data-act="editGoal" data-id="${g.id}">Edit</button>`}</div>
      <div class="figs"><b class="acc">${money(s.saved)}</b><span class="muted small">${target ? `of ${money(target)} · ${pct(s.saved, target)}%` : 'no target'}</span></div>
      ${target ? bar(s.saved, target) : ''}
      ${tot ? `<div style="margin-top:10px" class="split-track">${PEOPLE.concat('joint').map((p) => `<i style="width:${(Math.max(0, s[p]) / tot) * 100}%;background:${p === 'joint' ? 'var(--muted)' : `var(--${p})`}"></i>`).join('')}</div>
        <div class="small muted" style="margin-top:6px">${PEOPLE.map((p) => `${esc(P(p))} ${money(s[p])}`).join(' · ')}${s.joint ? ` · Joint ${money(s.joint)}` : ''}</div>` : ''}
      ${need ? `<div class="small" style="margin-top:6px">${need}</div>` : ''}
      <div class="actions"><button class="btn sm primary" data-act="saveTo" data-id="${g.id}">Add money</button><button class="btn sm" data-act="withdraw" data-id="${g.id}">Withdraw</button></div>
    </section>`;
  }
  function debtCard(d) {
    const s = debtStats(d), amt = +d.amount || 0;
    const kind = { loan: 'Loan', gold: 'Gold loan', card: 'Credit card', personal: 'Borrowed from someone', other: 'Other' }[d.kind] || 'Debt';
    const actions = d.closed ? `<button class="btn sm" data-act="reopenDebt" data-id="${d.id}">Reopen</button>`
      : isInterestOnly(d)
        ? `<button class="btn sm primary" data-act="payDebt" data-id="${d.id}">Pay interest</button><button class="btn sm" data-act="payPrincipal" data-id="${d.id}">Pay principal</button><button class="btn sm" data-act="closeDebt" data-id="${d.id}">Close</button>`
        : d.kind === 'card'
          ? `<button class="btn sm primary" data-act="payDebt" data-id="${d.id}">Pay bill</button><button class="btn sm" data-act="closeDebt" data-id="${d.id}">Close card</button>`
          : `<button class="btn sm primary" data-act="payDebt" data-id="${d.id}">Record payment</button><button class="btn sm" data-act="closeDebt" data-id="${d.id}">Close debt</button>`;
    let body;
    if (isInterestOnly(d)) {
      const nd = nextDue(d), due = interestDue(d), days = nd ? daysUntil(nd) : 0, every = +d.every || 1;
      const rateTxt = d.rate ? `${d.rate}% a ${d.rateUnit === 'month' ? 'month' : 'year'}` : 'no rate set';
      const when = !nd ? '' : days < 0 ? `<span class="neg"><b>Overdue by ${-days} day${days === -1 ? '' : 's'}</b></span>` : days === 0 ? '<b class="warn">Due today</b>' : `in ${days} day${days === 1 ? '' : 's'}`;
      body = `<div class="small muted">${esc(kind)} · Interest only · every ${every === 1 ? 'month' : `${every} months`} · ${esc(rateTxt)} · ${esc(P(d.owner || 'joint'))}</div>
      <div class="figs"><b class="${s.remaining ? 'neg' : 'pos'}">${money(s.remaining)}</b><span class="muted small">principal ${s.paid ? `left of ${money(amt)}` : 'owed'}</span></div>
      ${s.paid ? bar(s.paid, amt) : ''}
      ${nd && !d.closed ? `<div class="due-box ${days < 0 ? 'over' : days <= 7 ? 'soon' : ''}"><div><span class="muted small">Next interest</span><b>${money(due)}</b></div><div style="text-align:right"><span class="muted small">Due ${esc(dateLabelLong(nd))}</span><div class="small">${when}</div></div></div>` : ''}
      <div class="small muted" style="margin-top:6px">${due && every > 1 ? `Set aside ${money(Math.ceil(due / every))} a month · ` : ''}Interest paid so far ${money(s.interest)}${d.endDate ? ` · loan ends ${esc(dateLabelLong(d.endDate))}` : ''}${d.closed ? ` · closed ${esc(d.closedOn || '')}` : ''}</div>`;
    } else if (d.kind === 'card') {
      const cd = cardDue(d), days = cd ? daysUntil(cd.nd) : 0;
      const monthSpend = txIn(thisMonth()).filter((t) => t.type === 'expense' && t.method === 'card:' + d.id).reduce((a, t) => a + +t.amount, 0);
      body = `<div class="small muted">Credit card · ${esc(P(d.owner || 'joint'))}${d.dueDay ? ` · bill due on the ${ordinal(d.dueDay)}` : ''}${d.limit ? ` · limit ${money(d.limit)}` : ''}</div>
      <div class="figs"><b class="${s.remaining ? 'neg' : 'pos'}">${money(s.remaining)}</b><span class="muted small">to pay${d.limit ? ` · ${pct(s.remaining, d.limit)}% of limit used` : ''}</span></div>
      ${d.limit ? bar(s.remaining, d.limit, s.remaining > d.limit * 0.8 ? 'over' : '') : ''}
      ${cd && s.remaining > 0 ? `<div class="due-box ${cd.overdue ? 'over' : days <= 3 ? 'soon' : ''}"><div><span class="muted small">Bill to pay</span><b>${money(s.remaining)}</b></div><div style="text-align:right"><span class="muted small">Due ${esc(dateLabelLong(cd.nd))}</span><div class="small">${cd.overdue ? `<b class="neg">Overdue by ${-days} day${days === -1 ? '' : 's'}</b>` : days === 0 ? '<b class="warn">Due today</b>' : `in ${days} day${days === 1 ? '' : 's'}`}</div></div></div>` : ''}
      <div class="small muted" style="margin-top:6px">Spent on this card in ${esc(monthLabel(thisMonth(), true).split(' ')[0])}: ${money(monthSpend)} · paid so far ${money(s.paid)}</div>`;
    } else {
      const months = d.emi > 0 && s.remaining > 0 ? Math.ceil(s.remaining / d.emi) : 0;
      body = `<div class="small muted">${esc(kind)} · ${esc(P(d.owner || 'joint'))}${d.rate ? ` · ${esc(d.rate)}% interest` : ''}${d.dueDay ? ` · due ${ordinal(d.dueDay)}` : ''}</div>
      <div class="figs"><b class="${s.remaining ? 'neg' : 'pos'}">${money(s.remaining)}</b><span class="muted small">left of ${money(amt)} · ${pct(s.paid, amt)}% paid</span></div>
      ${bar(s.paid, amt)}
      <div class="small muted" style="margin-top:6px">${d.emi ? `EMI ${money(d.emi)}` : ''}${months ? ` · about ${months} month${months > 1 ? 's' : ''} to close` : ''}${d.closed ? ` · closed ${esc(d.closedOn || '')}` : ''}</div>`;
    }
    return `<section class="card item ${d.closed ? 'closed' : ''}">
      <div class="card-head" style="margin:0"><h3>${d.kind === 'gold' ? '💰' : d.kind === 'card' ? '💳' : '🏦'} ${esc(d.name)}</h3><button class="link" data-act="editDebt" data-id="${d.id}">Edit</button></div>
      ${body}
      ${d.note ? `<div class="small" style="margin-top:4px">${esc(d.note)}</div>` : ''}
      <div class="actions">${actions}</div>
    </section>`;
  }

  function settingsView() {
    const st = S(), sy = prefs.sync;
    const configured = syncConfigured();
    return `<div class="page-title"><h1>Settings</h1><button class="btn sm" data-act="tab" data-tab="home">Done</button></div>
    <div class="stack">
      <div class="section-title">Us</div>
      <form class="card form" data-form="profile">
        <div class="cols2">
          <label class="field"><span>Partner 1 name</span><input type="text" name="p1" value="${esc(st.people.p1)}" required maxlength="30"></label>
          <label class="field"><span>Partner 2 name</span><input type="text" name="p2" value="${esc(st.people.p2)}" required maxlength="30"></label>
        </div>
        <div class="field"><span class="field-label">Who uses this device? <span class="hint">(used as the default “paid by”)</span></span>${pills('me', whoItems(false), prefs.me)}</div>
        <div class="cols2">
          <label class="field"><span>${esc(P('p1'))}’s monthly salary</span><input type="number" name="sal1" min="0" step="1" inputmode="decimal" value="${esc(st.salary.p1 || '')}"></label>
          <label class="field"><span>${esc(P('p2'))}’s monthly salary</span><input type="number" name="sal2" min="0" step="1" inputmode="decimal" value="${esc(st.salary.p2 || '')}"></label>
        </div>
        <label class="field"><span>When is salary credited?</span><select name="salaryDay">
          <option value="0" ${!st.salaryDay ? 'selected' : ''}>During the same month</option>
          ${[20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31].map((d) => `<option value="${d}" ${st.salaryDay === d ? 'selected' : ''}>On the ${d}${d === 21 || d === 31 ? 'st' : d === 22 ? 'nd' : d === 23 ? 'rd' : 'th'} of the month before (e.g. ${d} Nov → December’s salary)</option>`).join('')}
        </select></label>
        <div class="cols2">
          <label class="field"><span>Currency</span><select name="currency">${options([...new Set([st.currency, ...CURRENCIES])], st.currency)}</select></label>
          <label class="field"><span>Default split: ${esc(P('p1'))}’s %</span><input type="number" name="share" min="0" max="100" step="1" value="${esc(st.defaultShare)}"></label>
        </div>
        <button class="btn primary">Save</button>
      </form>

      <div class="section-title">Categories</div>
      <form class="card form" data-form="cats">
        <label class="field"><span>Expense categories <span class="hint">(one per line)</span></span><textarea name="exp" rows="8">${esc(st.expenseCats.join('\n'))}</textarea></label>
        <label class="field"><span>Income categories</span><textarea name="inc" rows="4">${esc(st.incomeCats.join('\n'))}</textarea></label>
        <button class="btn primary">Save categories</button>
      </form>

      <div class="section-title">Sync between our phones (your private GitHub repo)</div>
      <form class="card form" data-form="sync">
        <div class="note">Your data is stored as <code>data.json</code> in a <b>private</b> repository on your own GitHub account — nothing goes anywhere else. Use a <b>fine-grained token</b> limited to that one repo with <b>Contents: Read and write</b>. See README for step-by-step setup.</div>
        <div class="cols2">
          <label class="field"><span>GitHub username</span><input type="text" name="owner" value="${esc(sy.owner)}" autocapitalize="off" spellcheck="false" placeholder="your-username"></label>
          <label class="field"><span>Private data repo</span><input type="text" name="repo" value="${esc(sy.repo)}" autocapitalize="off" spellcheck="false" placeholder="our-money-data"></label>
        </div>
        <div class="cols2">
          <label class="field"><span>Branch</span><input type="text" name="branch" value="${esc(sy.branch)}" autocapitalize="off" spellcheck="false"></label>
          <label class="field"><span>File</span><input type="text" name="path" value="${esc(sy.path)}" autocapitalize="off" spellcheck="false"></label>
        </div>
        <label class="field"><span>Access token</span><input type="password" name="token" value="${esc(sy.token)}" autocomplete="off" spellcheck="false" placeholder="github_pat_…"></label>
        <div class="small muted">Status: <b id="syncStatusText">${esc(syncStatusText())}</b></div>
        <div class="btns"><button class="btn primary">Save &amp; sync</button>${configured ? '<button type="button" class="btn danger" data-act="disconnect">Disconnect</button>' : ''}</div>
      </form>
      <section class="card form">
        <h3 style="font-size:15px">Set up your partner’s phone</h3>
        <p class="small muted" style="margin:0">Copy this setup code and send it to your partner privately. They open the app, choose “I’m joining”, and paste it. It contains your token — treat it like a password.</p>
        <div class="btns"><button class="btn" data-act="copySetup" ${configured ? '' : 'disabled'}>Copy setup code for ${esc(P(other(prefs.me)))}</button></div>
        <form class="form" data-form="joincode"><label class="field"><span>Or paste a setup code here</span><input type="text" name="code" autocomplete="off" spellcheck="false" placeholder="OM1…"></label><button class="btn">Use setup code</button></form>
      </section>

      ${loginSettingsCard()}

      <div class="section-title">Budget alerts</div>
      <section class="card form">
        <p class="small muted" style="margin:0">You’re warned when a category reaches <b>${esc(st.alertAt)}%</b> of its budget and again when it goes over, whichever of you spent it. Set the budgets and the % in <b>Plan → Edit budgets</b>.</p>
        ${notifyControl()}
      </section>

      <div class="section-title">Claude assistant</div>
      <form class="card form" data-form="aiKey">
        <div class="note">Uses <b>${AI_MODEL}</b> through your own Anthropic API key. The key is stored <b>only on this device</b> (it is included in the partner setup code so you don’t have to type it twice). When you ask something, a summary of your figures is sent to the Claude API — never your GitHub token.</div>
        <label class="field"><span>Anthropic API key</span><input type="password" name="key" value="${esc(prefs.aiKey || '')}" autocomplete="off" spellcheck="false" placeholder="sk-ant-…"></label>
        <button class="btn primary">Save key</button>
      </form>

      <div class="section-title">Backup</div>
      <section class="card form">
        <div class="btns"><button class="btn" data-act="exportJson">Download backup (JSON)</button><button class="btn" data-act="exportCsv">Export CSV</button></div>
        <label class="btn" style="width:100%">Restore / merge from backup file<input type="file" accept="application/json,.json" id="importFile" hidden></label>
        <button class="btn danger" data-act="wipe">Erase data on this device</button>
        <p class="small muted" style="margin:0">Our Money v${VERSION} · data on this device: ${live('tx').length} entries.</p>
      </section>
    </div>`;
  }

  function onboardingView() {
    return `<div class="welcome stack">
      <div><h1>Welcome 👋</h1><p>Track every expense together, see what’s left of the salary each month, split shared costs, grow savings and close debts.</p></div>
      ${loginCard()}
      <details class="card more-ways"><summary><b>New here, or no login yet?</b> <span class="muted small">Start fresh, connect with a token, or use a setup code</span></summary>
      <div class="stack" style="margin-top:12px">
      <form class="card form" data-form="onboard">
        <h3>Start fresh</h3>
        <div class="cols2">
          <label class="field"><span>Your name</span><input type="text" name="p1" required maxlength="30"></label>
          <label class="field"><span>Partner’s name</span><input type="text" name="p2" required maxlength="30"></label>
        </div>
        <div class="cols2">
          <label class="field"><span>Your monthly salary</span><input type="number" name="sal1" min="0" inputmode="decimal" placeholder="optional"></label>
          <label class="field"><span>Partner’s salary</span><input type="number" name="sal2" min="0" inputmode="decimal" placeholder="optional"></label>
        </div>
        <label class="field"><span>Currency</span><select name="currency">${options(CURRENCIES, S().currency)}</select></label>
        <button class="btn primary block">Get started</button>
      </form>
      <form class="card form" data-form="connect">
        <h3>Already using it? Connect this phone</h3>
        <p class="small muted" style="margin:0">Set up on another phone or computer already? Enter the same GitHub details to bring all your data here.</p>
        <div class="cols2">
          <label class="field"><span>GitHub username</span><input type="text" name="owner" required autocapitalize="off" spellcheck="false" placeholder="your-username"></label>
          <label class="field"><span>Private data repo</span><input type="text" name="repo" required autocapitalize="off" spellcheck="false" value="our-money-data"></label>
        </div>
        <label class="field"><span>Access token</span><input type="password" name="token" required autocomplete="off" spellcheck="false" placeholder="github_pat_…"></label>
        <div class="field"><span class="field-label">Who uses this phone?</span>${pills('who', [['p1', 'Me (I set it up)'], ['p2', 'My partner']], 'p1')}</div>
        <button class="btn primary block">Connect &amp; sync</button>
      </form>
      <form class="card form" data-form="joincode">
        <h3>Got a setup code?</h3>
        <p class="small muted" style="margin:0">Paste the code from Settings → “Copy setup code” on the phone that’s already set up.</p>
        <label class="field"><span>Setup code</span><input type="text" name="code" required autocomplete="off" spellcheck="false" placeholder="OM1…"></label>
        <div class="field"><span class="field-label">This phone is for</span>${pills('who', [['partner', 'The partner (code was made for me)'], ['same', 'The same person who made the code']], 'partner')}</div>
        <button class="btn block">Join &amp; sync</button>
      </form>
      </div></details>
      <div class="note">Everything stays on this device until you connect your own private GitHub repo for syncing.</div>
    </div>`;
  }

  /* ---------- username & password login ----------
     The sync details (token, repo, Claude key) are encrypted in the browser with a key derived from the
     password (PBKDF2-SHA256, 600k rounds, AES-256-GCM) and stored as <hash-of-username>.json in your own
     public repo "our-money-login". Only someone with the password can read it. */
  const LOGIN_REPO = 'our-money-login';
  const siteOwner = () => (location.hostname.endsWith('.github.io') ? location.hostname.split('.')[0] : '');
  const bytesToB64 = (u8) => { let b = ''; for (let i = 0; i < u8.length; i += 0x8000) b += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(b); };
  const b64ToBytes = (b) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
  async function loginFile(owner, user) {
    const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`ourmoney:${owner.toLowerCase()}:${user.trim().toLowerCase()}`));
    return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, '0')).join('').slice(0, 40) + '.json';
  }
  async function loginKey(pass, salt, iter) {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function sealLogin(pass, payload) {
    const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12)), iter = 600000;
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await loginKey(pass, salt, iter), new TextEncoder().encode(JSON.stringify(payload)));
    return { v: 1, kdf: 'PBKDF2-SHA256', iter, salt: bytesToB64(salt), iv: bytesToB64(iv), ct: bytesToB64(new Uint8Array(ct)) };
  }
  async function openLogin(vault, pass) {
    const key = await loginKey(pass, b64ToBytes(vault.salt), vault.iter);
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64ToBytes(vault.iv) }, key, b64ToBytes(vault.ct));
    return JSON.parse(new TextDecoder().decode(pt));
  }
  const loginUrl = (owner, file) => `https://api.github.com/repos/${encodeURIComponent(owner)}/${LOGIN_REPO}/contents/${file}`;
  async function saveLogin(who, user, pass) {
    const s = prefs.sync, file = await loginFile(s.owner, user);
    const payload = { o: s.owner, r: s.repo, b: s.branch, p: s.path, t: s.token, me: who, k: prefs.aiKey || '' };
    const vault = await sealLogin(pass, payload);
    const headers = { Accept: 'application/vnd.github+json', Authorization: `Bearer ${s.token}`, 'X-GitHub-Api-Version': '2022-11-28' };
    const cur = await fetch(loginUrl(s.owner, file), { headers, cache: 'no-store' });
    const sha = cur.ok ? (await cur.json()).sha : undefined;
    if (!cur.ok && cur.status !== 404) throw new Error(cur.status === 401 ? 'the sync token is not valid' : `can’t open ${s.owner}/${LOGIN_REPO} (${cur.status})`);
    const r = await fetch(loginUrl(s.owner, file), { method: 'PUT', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ message: 'Update login', content: b64enc(JSON.stringify(vault)), ...(sha ? { sha } : {}) }) });
    if (r.status === 404 || r.status === 403) throw new Error(`the token can’t write to ${s.owner}/${LOGIN_REPO}. Create that public repo and add it to the token with Contents: Read and write.`);
    if (!r.ok) throw new Error(`GitHub error ${r.status}`);
  }
  async function doLogin(owner, user, pass) {
    const r = await fetch(loginUrl(owner, await loginFile(owner, user)), { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' });
    if (r.status === 404) throw new Error('Wrong username or password');
    if (r.status === 403 || r.status === 429) throw new Error('GitHub is busy, try again in a few minutes');
    if (!r.ok) throw new Error(`Could not reach GitHub (${r.status})`);
    let c;
    try { c = await openLogin(JSON.parse(b64dec((await r.json()).content)), pass); } catch { throw new Error('Wrong username or password'); }
    Object.assign(prefs.sync, { owner: c.o, repo: c.r, branch: c.b || 'main', path: c.p || 'data.json', token: c.t });
    prefs.me = c.me || 'p1'; if (c.k) prefs.aiKey = c.k;
    prefs.loginUser = user.trim();
    savePrefs();
  }
  function loginCard() {
    const owner = siteOwner();
    return `<form class="card form" data-form="login">
        <h3>Log in</h3>
        ${owner ? '' : `<label class="field"><span>GitHub account <span class="hint">(owner of ${LOGIN_REPO})</span></span><input type="text" name="owner" required autocapitalize="off" spellcheck="false"></label>`}
        <label class="field"><span>Username</span><input type="text" name="user" required autocomplete="username" autocapitalize="off" spellcheck="false"></label>
        <label class="field"><span>Password</span><input type="password" name="pass" required autocomplete="current-password"></label>
        <button class="btn primary block">Log in</button>
        <p class="small muted" style="margin:0">This phone remembers you until you log out (Settings).</p>
      </form>`;
  }
  function loginSettingsCard() {
    if (!syncConfigured()) return '';
    const logins = S().logins || {};
    return `<div class="section-title">Username &amp; password login</div>
      <form class="card form" data-form="setLogin">
        <p class="small muted" style="margin:0">Make a login for each of you, so a new phone needs only a username and password (no token). Current: ${PEOPLE.map((p) => `${esc(P(p))}: <b>${logins[p] ? esc(logins[p]) : 'none'}</b>`).join(' · ')}</p>
        <div class="field"><span class="field-label">Login for</span>${pills('who', whoItems(false), prefs.me)}</div>
        <label class="field"><span>Username</span><input type="text" name="user" required minlength="3" maxlength="40" autocomplete="username" autocapitalize="off" spellcheck="false"></label>
        <div class="cols2">
          <label class="field"><span>Password <span class="hint">(min 10 characters)</span></span><input type="password" name="pass" required minlength="10" autocomplete="new-password"></label>
          <label class="field"><span>Confirm password</span><input type="password" name="pass2" required minlength="10" autocomplete="new-password"></label>
        </div>
        <div class="note">Your sync token is locked with this password and saved, encrypted, in your public repo <code>${esc(prefs.sync.owner)}/${LOGIN_REPO}</code>. Use a strong password that you don’t use anywhere else. If you change the token or Claude key later, save the logins again.</div>
        <button class="btn primary">Save login</button>
      </form>
      <section class="card form"><div class="btns"><span class="small muted" style="flex:1">${prefs.loginUser ? `Logged in as <b>${esc(prefs.loginUser)}</b> on this phone.` : 'This phone is connected.'}</span><button type="button" class="btn danger" data-act="logout">Log out of this phone</button></div></section>`;
  }

  /* ---------- charts (inline SVG, no libraries) ---------- */
  const PALETTE = 8;
  const catColor = (i) => `var(--c${(i % PALETTE) + 1})`;
  // Donut: items = [{ label, value, color }]
  function donut(items, top, bottom) {
    const total = items.reduce((a, x) => a + x.value, 0), R = 42, C = 2 * Math.PI * R;
    let off = 0;
    const gap = items.length > 1 ? 1.2 : 0;
    const segs = total > 0 ? items.map((x) => {
      const len = (x.value / total) * C, seg = `<circle r="${R}" cx="60" cy="60" fill="none" stroke="${x.color}" stroke-width="16" stroke-dasharray="${Math.max(len - gap, 0.01).toFixed(2)} ${C.toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}"><title>${esc(x.label)}: ${money(x.value)}</title></circle>`;
      off += len; return seg;
    }).join('') : '';
    return `<svg class="donut" viewBox="0 0 120 120" role="img" aria-label="${esc(top)} ${esc(bottom)}">
      <circle r="${R}" cx="60" cy="60" fill="none" stroke="var(--surface-2)" stroke-width="16"/>
      <g transform="rotate(-90 60 60)">${segs}</g>
      <text x="60" y="57" text-anchor="middle" class="d-top">${esc(top)}</text>
      <text x="60" y="73" text-anchor="middle" class="d-bot">${esc(bottom)}</text></svg>`;
  }
  const shortMoney = (n) => {
    const a = Math.abs(n), sym = money(0).replace(/[\d.,\s]/g, '');
    const f = (v, u) => `${sym}${(+v.toFixed(v < 10 ? 1 : 0)).toLocaleString()}${u}`;
    if (S().currency === 'INR') return a >= 1e7 ? f(a / 1e7, 'Cr') : a >= 1e5 ? f(a / 1e5, 'L') : a >= 1e3 ? f(a / 1e3, 'k') : f(a, '');
    return a >= 1e6 ? f(a / 1e6, 'M') : a >= 1e3 ? f(a / 1e3, 'k') : f(a, '');
  };
  function trendCard(m) {
    const all = live('tx');
    if (!all.length) return '';
    const firstM = all.reduce((a, t) => (monthOf(t) < a ? monthOf(t) : a), '9999-99');
    let from = addMonths(m, -5); if (firstM > from) from = firstM;
    if (from > m) return '';
    const months = []; for (let x = m; x >= from; x = addMonths(x, -1)) months.push(x); // newest first
    const data = months.map((x) => { const s = monthStats(x); return { m: x, inc: s.income, exp: s.expense, sav: Math.max(0, s.saving) + s.debt }; });
    const salaries = (+S().salary.p1 || 0) + (+S().salary.p2 || 0);
    const max = Math.max(1, salaries, ...data.flatMap((d) => [d.inc, d.exp, d.sav]));
    const series = [['inc', 'var(--pos)', 'Income'], ['exp', 'var(--neg)', 'Spent'], ['sav', 'var(--accent)', 'Saved & debts']];
    const n = months.length, cur = data[0], prev = n > 1 ? data[1] : null;
    const delta = prev && prev.exp && m <= thisMonth() ? Math.round(((cur.exp - prev.exp) / prev.exp) * 100) : null;
    return `<section class="card"><div class="card-head"><h3>${n > 1 ? `Last ${n} months` : 'This month'}</h3>${delta !== null ? `<span class="small ${delta > 0 ? 'neg' : 'pos'}">Spending ${delta > 0 ? '▲' : '▼'} ${Math.abs(delta)}% vs ${monthLabel(prev.m, true).split(' ')[0]}</span>` : ''}</div>
      <div class="legend dark" style="margin:0 0 10px">${series.map(([, c, l]) => `<span style="--c:${c}">${l}</span>`).join('')}</div>
      <div class="hmonths">${data.map((d) => `<button class="hmonth ${d.m === m ? 'cur' : ''}" data-act="goMonth" data-m="${d.m}">
        <span class="hm-label">${esc(monthLabel(d.m, true).split(' ')[0])}</span>
        <span class="hm-bars">${series.map(([k, c, l]) => `<span class="hm-row" title="${esc(l)}"><span class="hm-track"><i style="width:${Math.max(d[k] ? 1.5 : 0, (d[k] / max) * 100).toFixed(1)}%;background:${c}"></i></span><span class="hm-val">${d[k] ? money(d[k]) : '—'}</span></span>`).join('')}</span>
      </button>`).join('')}</div>
    </section>`;
  }



  /* ---------- unspent budget: move to savings or to another budget ---------- */
  // Base monthly budgets plus this month's moves (settings.budgetAdj[month][category]).
  function budgetsFor(m) {
    const st = S(), out = {}, adj = st.budgetAdj[m] || {};
    for (const [c, b] of Object.entries(st.budgets)) if (+b > 0) out[c] = +b;
    for (const [c, d] of Object.entries(adj)) { const v = r2((out[c] || 0) + (+d || 0)); if (v > 0) out[c] = v; else if (out[c] !== undefined || +d) out[c] = Math.max(0, v); }
    return out;
  }
  function budgetLeftover(m) {
    const s = monthStats(m), cats = [];
    for (const [c, b] of Object.entries(budgetsFor(m))) { const spare = r2(b - (s.byCat[c] || 0)); if (spare > 0) cats.push({ cat: c, spare, budget: b }); }
    cats.sort((a, b) => b.spare - a.spare);
    return { cats, total: r2(cats.reduce((a, x) => a + x.spare, 0)) };
  }
  // Last month's unspent budget that hasn't been saved, moved or dismissed yet.
  function pendingLeftover() {
    const m = addMonths(thisMonth(), -1);
    if (!txIn(m).some((t) => t.type === 'expense')) return null; // no tracking that month
    const lo = budgetLeftover(m), left = r2(lo.total - (+S().leftoverUsed[m] || 0));
    return left > 0 ? { m, left, cats: lo.cats } : null;
  }
  function leftoverCard() {
    const p = pendingLeftover();
    if (!p) return '';
    const mon = monthLabel(p.m).split(' ')[0];
    return `<section class="card leftover"><div class="card-head"><h3>🎉 ${money(p.left)} unspent from ${esc(mon)}</h3></div>
      <p class="small muted" style="margin:0 0 10px">You stayed under budget in ${p.cats.slice(0, 4).map((x) => `${catEmoji(x.cat)} ${esc(x.cat)} (${money(x.spare)})`).join(', ')}${p.cats.length > 4 ? '…' : ''}. What should happen to it?</p>
      <div class="btns"><button class="btn primary" data-act="useLeftover" data-dest="save">💰 Move to savings</button><button class="btn" data-act="useLeftover" data-dest="budget">↪ Add to a budget</button><button class="btn ghost" data-act="keepLeftover">Keep as is</button></div>
    </section>`;
  }
  function lastDayOf(m) { const [y, mo] = m.split('-').map(Number); return `${m}-${pad(new Date(y, mo, 0).getDate())}`; }
  // One sheet for both: last month's leftover (from = '@leftover') or this month's spare in a category.
  function openMoveBudget(v = {}) {
    const m = thisMonth(), p = pendingLeftover(), lo = budgetLeftover(m);
    const froms = [...(p ? [['@leftover', `Unspent from ${monthLabel(p.m).split(' ')[0]} (${money(p.left)})`, p.left]] : []), ...lo.cats.map((x) => [x.cat, `${catEmoji(x.cat)} ${x.cat}: ${money(x.spare)} spare this month`, x.spare])];
    if (!froms.length) return toast('No spare budget to move right now');
    v = { from: froms[0][0], dest: 'save', by: prefs.me, ...v };
    const f = froms.find((x) => x[0] === v.from) || froms[0];
    v.from = f[0];
    if (v.amount === undefined || v._fromChanged) v.amount = f[2];
    const toCats = S().expenseCats.filter((c) => c !== v.from);
    const over = budgetStatus(m).filter((b) => b.level > 0 && b.cat !== v.from).map((b) => b.cat);
    const toSel = v.to || over[0] || toCats[0];
    openSheet('Move spare budget', `<form class="form" data-form="moveBudget" data-from="${esc(v.from)}">
      <label class="field"><span>From</span><select name="from" data-rerender>${froms.map(([k, l]) => `<option value="${esc(k)}" ${k === v.from ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
      <label class="field amount-field"><span>Amount</span><input type="number" name="amount" min="1" max="${f[2]}" step="1" inputmode="decimal" value="${esc(v.amount)}" required></label>
      <div class="field"><span class="field-label">Move it to</span>${pills('dest', [['save', '💰 Savings'], ['budget', '↪ Another budget']], v.dest, 'data-rerender')}</div>
      ${v.dest === 'save'
        ? `<label class="field"><span>Savings goal</span><select name="goalId"><option value="">General savings</option>${live('goals').map((g) => `<option value="${g.id}" ${g.id === v.goalId ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select></label>
           <div class="field"><span class="field-label">Whose savings</span>${pills('by', whoItems(), v.by)}</div>`
        : `<label class="field"><span>Add to this month’s budget for</span><select name="to">${toCats.map((c) => `<option value="${esc(c)}" ${c === toSel ? 'selected' : ''}>${catEmoji(c)} ${esc(c)}${over.includes(c) ? ' — over / nearly over' : ''}</option>`).join('')}</select></label>
           <p class="small muted" style="margin:0">Only changes ${esc(monthLabel(m))}. Your normal monthly budgets stay the same.</p>`}
      <button class="btn primary">${v.dest === 'save' ? 'Move to savings' : 'Move to budget'}</button>
    </form>`, '[name=amount]');
  }
  function addAdj(m, cat, delta) {
    const all = { ...S().budgetAdj }, mm = { ...(all[m] || {}) };
    mm[cat] = r2((+mm[cat] || 0) + delta); if (!mm[cat]) delete mm[cat];
    all[m] = mm;
    for (const k of Object.keys(all)) if (k < addMonths(thisMonth(), -12)) delete all[k]; // keep a year
    return all;
  }

  /* ---------- budget alerts ---------- */
  const AI_Q = {
    suggest: 'Suggest a monthly budget for each category based on how we actually spend.',
    tips: (b) => `Our ${b.cat} budget is ${b.pct}% used: ${money(b.spent)} of ${money(b.budget)}, with ${daysTxt()} left this month. How can we cut back?`,
    review: 'Check our budgets this month. Which ones are at risk and what should we do?',
  };
  function daysLeft() {
    const d = new Date(), last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    return last - d.getDate() + 1;
  }
  const daysTxt = () => { const d = daysLeft(); return d === 1 ? '1 day' : `${d} days`; };
  function budgetStatus(m = thisMonth()) {
    const st = S(), s = monthStats(m);
    return Object.entries(budgetsFor(m)).filter(([, b]) => +b > 0).map(([cat, b]) => {
      const spent = s.byCat[cat] || 0, budget = +b, pct = Math.round((spent / budget) * 100);
      return { cat, budget, spent, pct, level: spent > budget ? 2 : pct >= st.alertAt ? 1 : 0 };
    }).sort((a, b) => b.pct - a.pct);
  }
  const notifySupported = () => 'Notification' in window;
  const notifyOn = () => notifySupported() && !!prefs.notify && Notification.permission === 'granted';
  function notifyControl() {
    if (!notifySupported()) return '<div class="note">This browser can’t show notifications. On iPhone, add the app to the Home Screen first (Share → Add to Home Screen) and open it from there. You’ll still see warnings inside the app.</div>';
    if (Notification.permission === 'denied') return '<div class="note">Notifications are blocked for this app. Allow them in your browser or phone settings for this site. You’ll still see warnings inside the app.</div>';
    return notifyOn()
      ? '<div class="btns" style="align-items:center"><span class="small"><b>🔔 Phone notifications are on</b></span><button type="button" class="btn sm" data-act="disableNotify">Turn off</button></div>'
      : '<div class="btns"><button type="button" class="btn" data-act="enableNotify">🔔 Turn on phone notifications</button></div>';
  }
  function alertsHint() {
    return Object.keys(S().budgets).length && notifySupported() && !notifyOn() && Notification.permission !== 'denied'
      ? '<div class="prompt" style="margin-bottom:12px"><div class="txt">🔔 Get a phone notification when a budget is nearly used up</div><button class="btn sm primary" data-act="enableNotify">Turn on</button></div>' : '';
  }
  async function enableNotify() {
    if (!notifySupported()) return toast('Notifications aren’t supported in this browser');
    const p = await Notification.requestPermission();
    prefs.notify = p === 'granted'; savePrefs(); render();
    if ($('#sheetBody [data-form=budgets]')) openBudgets();
    if (!prefs.notify) return toast('Notifications not allowed. You’ll still see warnings in the app.');
    toast('🔔 Notifications on');
    showNotification('Budget alerts are on', `You’ll be warned at ${S().alertAt}% of a budget and when it goes over.`, 'om-test');
  }
  async function showNotification(title, body, tag) {
    if (!notifyOn()) return;
    const opts = { body, tag, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', renotify: true };
    try {
      const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null;
      if (reg) { await reg.showNotification(title, opts); return; }
      new Notification(title, opts);
    } catch (e) { try { new Notification(title, opts); } catch { /* ignore */ } }
  }
  // Warn once per category per level (nearly used, then over) each month, whoever added the spending.
  function checkBudgets() {
    if (!S().setupDone) return;
    const m = thisMonth(), status = budgetStatus(m);
    const seen = prefs.alerted && prefs.alerted.month === m ? prefs.alerted.cats : {};
    const next = {}, fresh = [];
    for (const b of status) {
      next[b.cat] = b.level;
      if (b.level > (seen[b.cat] || 0)) fresh.push(b);
    }
    prefs.alerted = { month: m, cats: next }; savePrefs();
    if (!fresh.length) return;
    const b = fresh.sort((x, y) => y.level - x.level || y.pct - x.pct)[0];
    const title = b.level === 2 ? `⚠️ ${b.cat} budget exceeded` : `🔔 ${b.cat}: ${b.pct}% of budget used`;
    const body = b.level === 2
      ? `${money(b.spent)} spent of ${money(b.budget)}, ${money(b.spent - b.budget)} over this month.`
      : `${money(b.budget - b.spent)} left for ${daysTxt()} (${money((b.budget - b.spent) / daysLeft())} a day).`;
    toastHold = 0;
    toast(`${title} · ${body}${fresh.length > 1 ? ` (+${fresh.length - 1} more)` : ''}`,
      aiKey() ? { label: '✨ Tips', fn: () => askAI(AI_Q.tips(b)) } : { label: 'View', fn: () => { ui.tab = 'plan'; ui.month = m; render(); } });
    toastHold = Date.now() + 1500;
    showNotification(title, body, 'om-budget-' + b.cat);
  }
  function checkDues() {
    if (!S().setupDone) return;
    const seen = prefs.dueAlerted || {}, next = {};
    let fired = null;
    for (const d of live('debts').filter((x) => isInterestOnly(x) && !x.closed)) {
      const nd = nextDue(d); if (!nd) continue;
      const days = daysUntil(nd), level = days < 0 ? 2 : days <= 7 ? 1 : 0, key = `${d.id}:${nd}`;
      next[key] = Math.max(level, seen[key] || 0);
      if (level > (seen[key] || 0) && !fired) fired = { d, nd, days, amt: interestDue(d) };
    }
    for (const d of cards()) {
      const cd = cardDue(d); if (!cd || cd.owed <= 0) continue;
      const days = daysUntil(cd.nd), level = cd.overdue ? 2 : days <= 3 ? 1 : 0, key = `${d.id}:${cd.nd}`;
      next[key] = Math.max(level, seen[key] || 0);
      if (level > (seen[key] || 0) && !fired) fired = { d, nd: cd.nd, days: cd.overdue ? Math.min(days, -1) : days, amt: cd.owed, card: true };
    }
    prefs.dueAlerted = next; savePrefs();
    if (!fired) return;
    const { d, nd, days, amt } = fired, what = fired.card ? 'bill' : 'interest';
    const title = days < 0 ? `⚠️ ${d.name} ${what} overdue` : `🔔 ${d.name} ${what} due ${days === 0 ? 'today' : `in ${days} day${days === 1 ? '' : 's'}`}`;
    const body = `${money(amt)} due on ${dateLabelLong(nd)}.`;
    if (Date.now() >= toastHold) { toast(`${title} · ${body}`, { label: 'Pay', fn: () => ACTS.payDebt({ dataset: { id: d.id } }) }); toastHold = Date.now() + 1500; }
    showNotification(title, body, 'om-due-' + d.id);
  }
  function dueSoonCard() {
    const rows = [
      ...live('debts').filter((d) => isInterestOnly(d) && !d.closed).map((d) => ({ d, nd: nextDue(d), amt: interestDue(d), ico: '💰', what: 'interest' })),
      ...cards().map((d) => { const cd = cardDue(d); return cd && cd.owed > 0 ? { d, nd: cd.nd, amt: cd.owed, ico: '💳', what: 'bill' } : null; }).filter(Boolean),
    ].filter((x) => x.nd && daysUntil(x.nd) <= (x.what === 'bill' ? 10 : 30)).sort((a, b) => a.nd.localeCompare(b.nd));
    if (!rows.length) return '';
    return `<section class="card watch"><div class="card-head"><h3>📅 Payments due</h3></div><div class="list">${rows.map(({ d, nd, amt, ico, what }) => {
      const days = daysUntil(nd);
      return `<div class="row"><div class="ico">${ico}</div><div class="main"><div class="title">${esc(d.name)} ${what}</div><div class="meta ${days < 0 ? 'neg' : ''}">${days < 0 ? `Overdue ${-days} day${days === -1 ? '' : 's'}` : days === 0 ? 'Due today' : `Due ${esc(dateLabelLong(nd))} · in ${days} day${days === 1 ? '' : 's'}`}</div></div><div class="amt">${money(amt)}</div><button class="btn sm primary" data-act="payDebt" data-id="${d.id}">Pay</button></div>`;
    }).join('')}</div></section>`;
  }
  function budgetWatchCard() {
    const risky = budgetStatus().filter((b) => b.level > 0);
    if (!risky.length) return '';
    return `<section class="card watch"><div class="card-head"><h3>⚠️ Budget watch</h3><span class="muted small">${daysTxt()} left</span></div>
      <div class="bars">${risky.map((b) => `<div class="bar-row"><div class="top"><span>${catEmoji(b.cat)} ${esc(b.cat)}</span><span class="num">${money(b.spent)} <span class="muted small">/ ${money(b.budget)}</span></span></div>${bar(b.spent, b.budget, b.level === 2 ? 'over' : 'warn')}
        <div class="small ${b.level === 2 ? 'neg' : 'muted'}" style="margin-top:4px;display:flex;justify-content:space-between;gap:8px"><span>${b.level === 2 ? `${money(b.spent - b.budget)} over budget` : `${b.pct}% used · ${money((b.budget - b.spent) / daysLeft())} a day left`}</span>${aiKey() ? `<button class="link" data-act="aiSuggest" data-q="${esc(AI_Q.tips(b))}">✨ Tips</button>` : ''}</div></div>`).join('')}</div>
    </section>`;
  }

  /* ---------- Claude assistant (Claude Haiku 5.5, your own API key) ---------- */
  const AI_MODEL = 'claude-haiku-5-5';
  const ai = { msgs: [], chat: [], busy: false };
  const AI_SYSTEM = `You are the money assistant inside "Our Money", a household finance app shared by a couple on their own phones.
The app tracks: expenses (with who paid and how it is split between the two partners), income (monthly salaries), savings goals, debts/loans being paid off, monthly category budgets, and a monthly plan checklist (bills, EMIs, savings, expected income; items can repeat monthly between a start and end month).

Each user message starts with <app_data> holding a fresh JSON snapshot of their finances (today's date, currency, partner names as p1/p2, salaries, budgets, last 3 months of actuals, goals, debts, plan items, recent entries). Use it to ground every number. "asking_user" says which partner is typing.

How to help:
- Answer questions about their spending, savings and debts briefly and concretely, with amounts in their currency.
- When they want to add, plan or budget something, propose the changes with the propose_* tools. Proposals appear as cards with an Apply button; nothing changes until the user taps Apply. Never say something was added or saved; say you have proposed it.
- For a future cost (e.g. a child starting school next year, a wedding, a car): propose a savings goal with a target amount and target month, a recurring monthly saving plan item linked to that goal (goal_name), and, if the cost repeats, recurring expense plan items or a budget starting in the month it begins. Spread the saving over the months available and check it fits: expected income minus budgets, planned savings and EMIs. If it doesn't fit, say so and suggest what to trim.
- If a key number is missing (like the expected fee), make a sensible, clearly stated assumption for their currency and location, and invite them to adjust it, rather than stopping to ask. Ask a question only if you cannot reasonably proceed.
- Use existing category, goal and debt names when they fit. New categories are created automatically when applied.
- Budget alerts: "budget_status" in <app_data> shows this month's spending against each category budget, and "days_left_in_month" the days left. When a budget is close to or over its limit, say how much is left per day for the rest of the month, give 2-3 specific, practical ways to cut back on that category (suited to their currency and location), and point out which other budgets still have room. Only propose a higher budget if the limit looks unrealistic compared with the last 3 months.
- When asked to suggest budgets, base each one on the last 3 months of actual spending, keep the total within expected income after EMIs and planned savings, and propose them with propose_budget.
- Keep replies short and plain: a few sentences or a short list. No tables. Months are "YYYY-MM", dates are "YYYY-MM-DD".`;
  const strictTool = (name, description, props, required = Object.keys(props)) => ({
    name, description, strict: true,
    input_schema: { type: 'object', properties: props, required, additionalProperties: false },
  });
  const AI_TOOLS = [
    strictTool('propose_plan_item', 'Propose an item for the monthly plan checklist: a bill/expense, a saving towards a goal, a debt EMI, or expected income. Use recurring=true for things that happen every month.', {
      title: { type: 'string', description: 'Short title, e.g. "School fees" or "Save for school admission"' },
      kind: { type: 'string', enum: ['expense', 'saving', 'debtpay', 'income'] },
      amount: { type: 'number', description: 'Amount per month (or one-off amount)' },
      recurring: { type: 'boolean' },
      start_month: { type: 'string', description: 'YYYY-MM. For recurring: first month. For one-off: the month it happens.' },
      end_month: { type: 'string', description: 'YYYY-MM last month for recurring items, or "" for no end' },
      due_day: { type: 'integer', description: 'Day of month 1-31, or 0 if none' },
      category: { type: 'string', description: 'Expense or income category for kind expense/income, otherwise ""' },
      goal_name: { type: 'string', description: 'For kind saving: the goal to save into (existing or proposed), otherwise ""' },
      debt_name: { type: 'string', description: 'For kind debtpay: existing debt name, otherwise ""' },
      paid_by: { type: 'string', enum: ['p1', 'p2', 'joint'] },
    }),
    strictTool('propose_goal', 'Propose a new savings goal, or update the target of an existing goal with the same name.', {
      name: { type: 'string' },
      target: { type: 'number' },
      target_month: { type: 'string', description: 'YYYY-MM to reach the target by, or ""' },
    }),
    strictTool('propose_budget', 'Propose a monthly spending budget for one expense category (new or existing).', {
      category: { type: 'string' },
      monthly_amount: { type: 'number' },
    }),
    strictTool('propose_transaction', 'Propose recording an actual expense, income or saving that already happened.', {
      type: { type: 'string', enum: ['expense', 'income', 'saving'] },
      amount: { type: 'number' },
      date: { type: 'string', description: 'YYYY-MM-DD' },
      category: { type: 'string', description: 'Category for expense/income; "" for saving' },
      goal_name: { type: 'string', description: 'For saving: goal name or "" for general savings' },
      paid_by: { type: 'string', enum: ['p1', 'p2', 'joint'] },
      p1_share_percent: { type: 'integer', description: 'For expenses: % of the cost that is p1\'s share (50 = split equally, 100 = only p1, 0 = only p2)' },
      note: { type: 'string' },
    }),
    strictTool('propose_debt', 'Propose tracking a new debt or loan to pay off.', {
      name: { type: 'string' },
      kind: { type: 'string', enum: ['loan', 'card', 'personal', 'other'] },
      amount_owed: { type: 'number' },
      emi: { type: 'number', description: 'Monthly payment or 0' },
      due_day: { type: 'integer', description: '1-31 or 0' },
    }),
  ];
  const aiKey = () => (prefs.aiKey || '').trim();
  const findByName = (c, name) => live(c).find((r) => r.name && r.name.trim().toLowerCase() === String(name || '').trim().toLowerCase());
  const isYm = (s) => /^\d{4}-\d{2}$/.test(s || '');

  function aiSnapshot() {
    const st = S(), m = thisMonth();
    const months = [addMonths(m, -2), addMonths(m, -1), m].map((x) => {
      const s = monthStats(x);
      return { month: x, income: r2(s.income), spent: r2(s.expense), saved: r2(s.saving), debt_paid: r2(s.debt), spent_by_category: Object.fromEntries(Object.entries(s.byCat).map(([k, v]) => [k, r2(v)])) };
    });
    const bal = splitBalance();
    return {
      today: todayISO(), currency: st.currency, partners: { p1: P('p1'), p2: P('p2') }, asking_user: prefs.me,
      monthly_salary: st.salary, salary_credited: st.salaryDay ? `day ${st.salaryDay} of the previous month (counts for the next month)` : 'during the month', default_split_p1_percent: st.defaultShare,
      expense_categories: st.expenseCats, income_categories: st.incomeCats, monthly_budgets: st.budgets,
      last_3_months: months,
      budget_status: budgetStatus().map((b) => ({ category: b.cat, budget: b.budget, spent_this_month: r2(b.spent), percent_used: b.pct, left: r2(b.budget - b.spent) })),
      days_left_in_month: daysLeft(),
      budget_moves_this_month: S().budgetAdj[thisMonth()] || {},
      shared_balance: Math.abs(bal) < 0.01 ? 'settled' : `${P(bal > 0 ? 'p2' : 'p1')} owes ${P(bal > 0 ? 'p1' : 'p2')} ${Math.abs(bal)}`,
      goals: live('goals').map((g) => ({ name: g.name, target: g.target, target_month: g.targetDate || '', saved: r2(goalStats(g.id).saved) })),
      general_savings: r2(goalStats('').saved),
      debts: live('debts').filter((d) => !d.closed).map((d) => (isInterestOnly(d)
        ? { name: d.name, kind: d.kind, repayment: `interest only every ${d.every} months, principal later`, principal_owed: debtStats(d).remaining, rate: `${d.rate}% per ${d.rateUnit || 'year'}`, next_interest: interestDue(d), next_due: nextDue(d), interest_paid_so_far: debtStats(d).interest, loan_ends: d.endDate || '' }
        : d.kind === 'card' ? { name: d.name, kind: 'credit card', bill_to_pay: debtStats(d).remaining, due_day: d.dueDay, limit: d.limit || '', next_due: cardDue(d)?.nd || '' }
        : { name: d.name, kind: d.kind, remaining: debtStats(d).remaining, emi: d.emi, due_day: d.dueDay })),
      plan_items: live('plans').map((p) => ({ title: p.title, kind: p.kind, amount: p.amount, recurring: !!p.recurring, start_month: p.startMonth || p.month, end_month: p.endMonth || '', due_day: p.dueDay, goal: byId('goals', p.goalId)?.name || '', debt: byId('debts', p.debtId)?.name || '', category: p.category || '' })),
      recent_entries: live('tx').sort(sortTx).slice(0, 15).map((t) => ({ date: t.date, type: t.type, amount: t.amount, what: txInfo(t).title, by: t.by, paid_with: methodLabel(t.method), note: t.note || '' })),
    };
  }
  async function callClaude(messages) {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': aiKey(), 'anthropic-version': '2026-10-21', 'anthropic-dangerous-direct-browser-access': 'true' },
      body: JSON.stringify({ model: AI_MODEL, max_tokens: 8000, output_config: { effort: 'medium' }, system: AI_SYSTEM, tools: AI_TOOLS, messages }),
    });
    if (!r.ok) {
      let msg = ''; try { msg = (await r.json()).error?.message || ''; } catch { /* ignore */ }
      if (r.status === 401) throw new Error('The Claude API key is not valid. Check it in Settings.');
      if (r.status === 429) throw new Error('Rate limited by the Claude API. Try again in a moment.');
      throw new Error(`Claude API error ${r.status}: ${msg}`);
    }
    return r.json();
  }
  function aiPushUser(blocks) {
    const last = ai.msgs[ai.msgs.length - 1];
    if (last && last.role === 'user') last.content.push(...blocks); else ai.msgs.push({ role: 'user', content: blocks });
  }
  async function askAI(q) {
    q = String(q || '').trim();
    if (!q || ai.busy) return;
    if (!aiKey()) { ui.tab = 'settings'; render(); return toast('Add your Claude API key in Settings first'); }
    ui.tab = 'ai';
    ai.chat.push({ role: 'user', text: q });
    aiPushUser([{ type: 'text', text: `<app_data>\n${JSON.stringify(aiSnapshot())}\n</app_data>\n\n${q}` }]);
    ai.busy = true; render(); scrollChat();
    try {
      for (let i = 0; i < 5; i++) {
        const res = await callClaude(ai.msgs);
        ai.msgs.push({ role: 'assistant', content: res.content }); // keep blocks (incl. thinking) unchanged
        if (res.stop_reason === 'refusal') { ai.chat.push({ role: 'assistant', text: 'Sorry, I can’t help with that one.' }); break; }
        const text = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
        const uses = res.content.filter((b) => b.type === 'tool_use');
        if (text || uses.length) ai.chat.push({ role: 'assistant', text, proposals: uses.map((u) => ({ id: u.id, name: u.name, input: u.input, state: 'pending' })) });
        if (res.stop_reason !== 'tool_use' || !uses.length) break;
        aiPushUser(uses.map((u) => ({ type: 'tool_result', tool_use_id: u.id, content: 'Shown to the user as a proposal card with an Apply button. Not applied yet.' })));
      }
    } catch (e) {
      ai.chat.push({ role: 'assistant', text: e.message, error: true });
    } finally {
      ai.busy = false; render(); scrollChat();
    }
  }
  const scrollChat = () => requestAnimationFrame(() => { if (ui.tab === 'ai') window.scrollTo(0, document.body.scrollHeight); });

  function ensureCategory(cat, income) {
    cat = String(cat || '').trim(); if (!cat) return income ? 'Other income' : 'Other';
    const key = income ? 'incomeCats' : 'expenseCats', list = S()[key];
    const found = list.find((c) => c.toLowerCase() === cat.toLowerCase());
    if (found) return found;
    setSettings({ [key]: [...list, cat] });
    return cat;
  }
  function goalIdFor(name) {
    if (!String(name || '').trim()) return '';
    let g = findByName('goals', name);
    if (!g) { g = { id: uid(), name: name.trim(), target: 0, targetDate: '' }; put('goals', g); }
    return g.id;
  }
  function describeProposal(p) {
    const i = p.input, who = (x) => P(x);
    switch (p.name) {
      case 'propose_plan_item': {
        const when = i.recurring ? `every month from ${isYm(i.start_month) ? monthLabel(i.start_month, true) : 'now'}${isYm(i.end_month) ? ` to ${monthLabel(i.end_month, true)}` : ''}` : `in ${isYm(i.start_month) ? monthLabel(i.start_month, true) : 'this month'}`;
        const what = i.kind === 'saving' ? ` → ${i.goal_name || 'General savings'}` : i.kind === 'debtpay' ? ` → ${i.debt_name}` : i.category ? ` · ${i.category}` : '';
        return ['📅', `Plan: ${i.title}`, `${money(i.amount)} ${when}${what}${i.due_day ? ` · due ${ordinal(i.due_day)}` : ''} · ${who(i.paid_by)}`];
      }
      case 'propose_goal': return ['🐷', `${findByName('goals', i.name) ? 'Update' : 'New'} goal: ${i.name}`, `Target ${money(i.target)}${isYm(i.target_month) ? ` by ${monthLabel(i.target_month, true)}` : ''}`];
      case 'propose_budget': return ['📊', `Budget: ${i.category}`, `${money(i.monthly_amount)} per month${S().budgets[i.category] ? ` (now ${money(S().budgets[i.category])})` : ''}`];
      case 'propose_transaction': return [i.type === 'income' ? '💼' : i.type === 'saving' ? '🐷' : '🧾', `Record ${i.type}: ${money(i.amount)}`, `${i.date} · ${i.type === 'saving' ? i.goal_name || 'General savings' : i.category} · ${who(i.paid_by)}${i.type === 'expense' ? ` · ${i.p1_share_percent}/${100 - i.p1_share_percent} split` : ''}${i.note ? ` · ${i.note}` : ''}`];
      case 'propose_debt': return ['🏦', `Track debt: ${i.name}`, `${money(i.amount_owed)} owed${i.emi ? ` · EMI ${money(i.emi)}` : ''}${i.due_day ? ` · due ${ordinal(i.due_day)}` : ''}`];
      default: return ['❔', p.name, ''];
    }
  }
  function applyProposal(p) {
    const i = p.input;
    switch (p.name) {
      case 'propose_plan_item': {
        const plan = { id: uid(), kind: i.kind, title: i.title, amount: r2(i.amount), dueDay: clamp(+i.due_day || 0, 0, 31), by: i.paid_by || prefs.me, recurring: !!i.recurring, done: {}, category: '', goalId: '', debtId: '' };
        if (i.kind === 'expense' || i.kind === 'income') plan.category = ensureCategory(i.category, i.kind === 'income');
        if (i.kind === 'saving') plan.goalId = goalIdFor(i.goal_name);
        if (i.kind === 'debtpay') { const d = findByName('debts', i.debt_name); if (!d) throw new Error(`No debt named “${i.debt_name}”`); plan.debtId = d.id; }
        const start = isYm(i.start_month) ? i.start_month : thisMonth();
        if (plan.recurring) { plan.startMonth = start; if (isYm(i.end_month) && i.end_month >= start) plan.endMonth = i.end_month; } else plan.month = start;
        put('plans', plan); break;
      }
      case 'propose_goal': {
        const ex = findByName('goals', i.name) || {};
        put('goals', { ...ex, id: ex.id || uid(), name: i.name.trim(), target: r2(i.target), targetDate: isYm(i.target_month) ? i.target_month : ex.targetDate || '' });
        break;
      }
      case 'propose_budget': {
        const cat = ensureCategory(i.category, false);
        setSettings({ budgets: { ...S().budgets, [cat]: r2(i.monthly_amount) } }); break;
      }
      case 'propose_transaction': {
        const t = { id: uid(), createdAt: Date.now(), type: i.type, amount: r2(i.amount), date: /^\d{4}-\d{2}-\d{2}$/.test(i.date) ? i.date : todayISO(), by: i.paid_by || prefs.me };
        if (i.note) t.note = i.note;
        if (i.type === 'expense') { t.category = ensureCategory(i.category, false); t.share = clamp(+i.p1_share_percent, 0, 100); }
        else if (i.type === 'income') t.category = ensureCategory(i.category, true);
        else t.goalId = goalIdFor(i.goal_name);
        if (!(t.amount > 0)) throw new Error('Amount must be more than 0');
        put('tx', t); break;
      }
      case 'propose_debt':
        put('debts', { id: uid(), name: i.name.trim(), kind: i.kind, amount: r2(i.amount_owed), emi: r2(i.emi), rate: 0, dueDay: clamp(+i.due_day || 0, 0, 31), owner: 'joint', note: '', createdOn: todayISO() });
        break;
      default: throw new Error('Unknown proposal');
    }
  }
  const aiFmt = (s) => esc(s)
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/^#{1,4}\s*(.+)$/gm, '<b>$1</b>')
    .replace(/^\s*[-*•]\s+(.+)(\n|$)/gm, '<span class="li">$1</span>')
    .replace(/\n/g, '<br>');
  function aiView() {
    const suggestions = [AI_Q.review, AI_Q.suggest, 'Next year our kid starts school — help us plan a budget', 'How did we spend this month compared to last month?', 'How can we close our debts faster?', 'Add 450 groceries I paid today, split equally'];
    const msgs = ai.chat.map((m, mi) => {
      if (m.role === 'user') return `<div class="bubble me">${esc(m.text)}</div>`;
      const pending = (m.proposals || []).filter((p) => p.state === 'pending').length;
      return `<div class="bubble bot ${m.error ? 'err' : ''}">${m.text ? `<div>${aiFmt(m.text)}</div>` : ''}
        ${(m.proposals || []).map((p, pi) => {
          const [ico, title, sub] = describeProposal(p);
          return `<div class="proposal ${p.state}"><div class="ico">${ico}</div><div class="main"><div class="title">${esc(title)}</div><div class="meta">${esc(sub)}</div>${p.error ? `<div class="small neg">${esc(p.error)}</div>` : ''}</div>
            ${p.state === 'pending' ? `<div class="pa"><button class="btn sm primary" data-act="aiApply" data-m="${mi}" data-p="${pi}">Apply</button><button class="btn sm" data-act="aiSkip" data-m="${mi}" data-p="${pi}">Skip</button></div>` : `<span class="small muted">${p.state === 'applied' ? '✓ Added' : 'Skipped'}</span>`}</div>`;
        }).join('')}
        ${pending > 1 ? `<div class="btns" style="margin-top:8px"><button class="btn sm primary" data-act="aiApplyAll" data-m="${mi}">Apply all ${pending}</button></div>` : ''}</div>`;
    }).join('');
    return `<div class="page-title"><h1>✨ Ask Claude</h1>${ai.chat.length ? '<button class="btn sm" data-act="aiNew">New chat</button>' : ''}</div>
      <div class="stack">
        ${aiKey() ? '' : '<div class="note">Add your Claude API key in <button class="link" data-act="tab" data-tab="settings">Settings</button> to use the assistant.</div>'}
        ${ai.chat.length ? '' : `<div class="card"><p style="margin:0 0 10px">Ask anything about your money, or tell me what you want to plan. I’ll suggest goals, budgets and plan items — you choose what to apply.</p>
          <div class="sugg">${suggestions.map((s) => `<button class="chip" data-act="aiSuggest" data-q="${esc(s)}">${esc(s)}</button>`).join('')}</div></div>`}
        <div class="chat">${msgs}${ai.busy ? '<div class="bubble bot typing"><i></i><i></i><i></i></div>' : ''}</div>
        <form class="chat-input" data-form="aiAsk"><textarea name="q" rows="2" placeholder="e.g. Next June our son joins school, fees about 60,000 a year" ${ai.busy ? 'disabled' : ''}></textarea><button class="btn primary" ${ai.busy ? 'disabled' : ''}>Send</button></form>
        <p class="small muted" style="margin:0">Uses ${AI_MODEL} with your own API key. A summary of your figures is sent to the Claude API when you ask.</p>
      </div>`;
  }

  const VIEWS = { home: homeView, history: historyView, plan: planView, wallet: walletView, settings: settingsView, ai: aiView };
  function render() {
    const onboarding = !S().setupDone;
    document.body.classList.toggle('onboarding', onboarding);
    const view = $('#view');
    const y = window.scrollY;
    view.innerHTML = onboarding ? onboardingView() : (VIEWS[ui.tab] || homeView)();
    $$('#tabbar [data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === ui.tab));
    window.scrollTo(0, y);
    enhancePasswords(view);
    renderSyncPill();
  }

  /* ---------- sheet & toast ---------- */
  let sheetOnClose = null;
  function openSheet(title, html, focusSel) {
    $('#sheetTitle').textContent = title;
    $('#sheetBody').innerHTML = html;
    enhancePasswords($('#sheetBody'));
    const w = $('#sheet'); const wasHidden = w.hidden; w.hidden = false;
    document.body.style.overflow = 'hidden';
    if (focusSel && wasHidden) setTimeout(() => $(focusSel, w)?.focus(), 60);
  }
  function closeSheet() {
    $('#sheet').hidden = true; $('#sheetBody').innerHTML = ''; document.body.style.overflow = '';
    if (sheetOnClose) { const f = sheetOnClose; sheetOnClose = null; f(); }
  }
  let toastTimer, toastHold = 0;
  function toast(msg, action) {
    if (!action && Date.now() < toastHold) return; // keep a budget alert visible
    const el = $('#toast');
    el.innerHTML = `<span>${esc(msg)}</span>${action ? `<button>${esc(action.label)}</button>` : ''}`;
    if (action) el.querySelector('button').onclick = () => { el.classList.remove('show'); action.fn(); };
    el.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), action ? 6000 : 2600);
  }

  /* ---------- one-tap payments ---------- */
  // Amount already known → record it now and offer Undo; otherwise open the form to ask.
  function quickPay(v, label) {
    const amount = r2(v.amount);
    if (!(amount > 0)) return openTx({ ...v, amount: '' });
    const id = uid();
    const vals = { splitMode: 'eq', share: S().defaultShare, date: todayISO(), ...v, id, createdAt: String(Date.now()), amount: String(amount) };
    if (v.type === 'expense' && !vals.method) vals.method = prefs.lastMethod || 'upi';
    FORMS.tx(vals);
    toastHold = 0;
    toast(`✔ ${label} · ${money(amount)}`, { label: 'Undo', fn: () => {
      del('tx', id);
      if (v.planId) { const pl = byId('plans', v.planId); if (pl && pl.done) { const done = { ...pl.done }; delete done[v.planMonth]; put('plans', { ...pl, done }); } }
      commit(); toast('Undone');
    } });
  }

  /* ---------- forms ---------- */
  function txToVals(t) {
    const sh = shareOf(t);
    return { ...t, part: t.type === 'debtpay' ? (t.interest ? 'interest' : 'principal') : undefined, splitMode: sh === 50 && S().defaultShare === 50 ? 'eq' : sh === S().defaultShare ? 'eq' : sh === 100 ? 'p1' : sh === 0 ? 'p2' : 'custom', share: sh, withdraw: t.withdraw ? 'on' : '' };
  }
  function openTx(v = {}) {
    const st = S();
    v = { type: 'expense', date: todayISO(), by: prefs.me, splitMode: 'eq', share: st.defaultShare, ...v };
    const t = v.type, edit = !!v.id;
    if (t === 'settle' && v.by === 'joint') v.by = prefs.me;
    const goals = live('goals'), debts = live('debts').filter((d) => !d.closed || d.id === v.debtId);
    let fields = '';
    if (t === 'expense' || t === 'income') {
      const cats = t === 'expense' ? st.expenseCats : st.incomeCats;
      const sel = v.category && (cats.includes(v.category) || edit) ? v.category : cats[0];
      fields += `<label class="field"><span>Category</span><select name="category">${options(cats.includes(sel) ? cats : [sel, ...cats], sel)}</select></label>`;
      if (t === 'income') {
        const dm = (v.date || todayISO()).slice(0, 7);
        const fm = v.forMonth || (!edit && /salary/i.test(sel) ? salaryMonthFor(v.date || todayISO()) : dm);
        fields += `<label class="field"><span>Counts for month <span class="hint">(e.g. salary credited on 30 Nov is for December)</span></span><select name="forMonth">${[addMonths(dm, -1), dm, addMonths(dm, 1)].map((x) => `<option value="${x}" ${x === fm ? 'selected' : ''}>${esc(monthLabel(x))}${x === dm ? ' (same as date)' : ''}</option>`).join('')}</select></label>`;
      }
    }
    if (t === 'saving') {
      fields += `<label class="field"><span>Goal</span><select name="goalId"><option value="">General savings</option>${goals.map((g) => `<option value="${g.id}" ${g.id === v.goalId ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select></label>
        <label class="switch"><input type="checkbox" name="withdraw" ${v.withdraw === 'on' || v.withdraw === true ? 'checked' : ''}> This is a withdrawal (taking money out)</label>`;
    }
    if (t === 'debtpay') {
      fields += debts.length
        ? `<label class="field"><span>Debt</span><select name="debtId" data-rerender>${debts.map((d) => `<option value="${d.id}" ${d.id === v.debtId ? 'selected' : ''}>${esc(d.name)} · ${money(debtStats(d).remaining)} left</option>`).join('')}</select></label>${(() => {
            const d = byId('debts', v.debtId) || debts[0];
            if (!isInterestOnly(d)) return '';
            const part = v.part || (v.interest === false ? 'principal' : 'interest'), nd = v.period || nextDue(d);
            return `<div class="field"><span class="field-label">This payment is</span>${pills('part', [['interest', 'Interest'], ['principal', 'Principal (reduces the loan)']], part, 'data-rerender')}</div>
              ${part === 'interest' && nd ? `<input type="hidden" name="period" value="${esc(nd)}"><div class="small muted">For the interest due ${esc(dateLabelLong(nd))} (${money(interestDue(d))}).</div>` : ''}`;
          })()}`
        : `<div class="note">No debts yet. <button type="button" class="link" data-act="newDebt">Add a debt first</button></div>`;
    }
    const byLabel = { expense: 'Paid by', income: 'Received by', saving: 'From', debtpay: 'Paid by', settle: 'Who paid back' }[t];
    // Expenses: credit cards are payers too ("💳 Mugesh’s HDFC card") — picking one sets who paid and adds it to the card bill.
    const payerItems = t === 'expense' ? [...whoItems(true), ...cards().map((c) => [`card:${c.id}`, `💳 ${c.owner && c.owner !== 'joint' ? P(c.owner) + '’s ' : ''}${c.name}`])] : whoItems(t !== 'settle');
    if (t === 'expense' && v.method && v.method.startsWith('card:') && !String(v.by).startsWith('card:') && byId('debts', v.method.slice(5))) v.by = v.method;
    fields += `<div class="field"><span class="field-label">${byLabel}</span>${pills('by', payerItems, v.by, t === 'settle' || t === 'expense' ? 'data-rerender' : '')}</div>`;
    if (t === 'expense') {
      const onCard = String(v.by).startsWith('card:') ? byId('debts', v.by.slice(5)) : null;
      if (onCard) fields += `<div class="note">💳 Added to <b>${esc(onCard.name)}</b>’s bill${onCard.owner && onCard.owner !== 'joint' ? ` (paid by ${esc(P(onCard.owner))})` : ''}. You’ll be reminded before the due date.</div>`;
      else {
        const mi = methodItems(v.by), mv = mi.some(([k]) => k === v.method) ? v.method : (mi.some(([k]) => k === prefs.lastMethod) ? prefs.lastMethod : 'upi');
        fields += `<div class="field"><span class="field-label">Paid with</span>${pills('method', mi, mv)}</div>`;
      }
    }
    if (t === 'settle') fields += `<div class="note">${esc(P(v.by))} pays <b>${esc(P(other(v.by)))}</b> back for shared expenses.</div>`;
    if (t === 'expense') {
      const def = st.defaultShare;
      fields += `<div class="field"><span class="field-label">Split</span>${pills('splitMode', [['eq', def === 50 ? 'Shared 50/50' : `Shared ${def}/${100 - def}`], ['p1', `Only ${P('p1')}`], ['p2', `Only ${P('p2')}`], ['custom', 'Custom']], v.splitMode, 'data-rerender')}</div>
        ${v.splitMode === 'custom' ? `<label class="field"><span>${esc(P('p1'))}’s share (%) — ${esc(P('p2'))} gets the rest</span><input type="number" name="share" min="0" max="100" step="1" value="${esc(v.share)}"></label>` : ''}`;
    }
    const html = `<form class="form" data-form="tx" autocomplete="off">
      <input type="hidden" name="id" value="${esc(v.id || '')}"><input type="hidden" name="createdAt" value="${esc(v.createdAt || '')}">
      <input type="hidden" name="planId" value="${esc(v.planId || '')}"><input type="hidden" name="planMonth" value="${esc(v.planMonth || '')}">
      <div class="seg">${Object.entries(TYPE_LABEL).map(([k, l]) => `<label><input type="radio" name="type" value="${k}" ${k === t ? 'checked' : ''} data-rerender><span>${l}</span></label>`).join('')}</div>
      <label class="amount-field"><span class="cur">${esc(curSymbol())}</span><input name="amount" type="number" inputmode="decimal" step="0.01" min="0.01" required value="${esc(v.amount || '')}" placeholder="0" aria-label="Amount"></label>
      <label class="field"><span>Date</span><input type="date" name="date" value="${esc(v.date)}" required></label>
      ${fields}
      <label class="field"><span>Note</span><input type="text" name="note" value="${esc(v.note || '')}" maxlength="120" placeholder="What was it for?"></label>
      <div class="btns">
        ${edit ? `<button type="button" class="btn danger" data-act="deleteTx" data-id="${esc(v.id)}">Delete</button>` : '<button class="btn" name="again" value="1">Save &amp; add another</button>'}
        <button class="btn primary">Save</button>
      </div>
    </form>`;
    openSheet(edit ? 'Edit entry' : 'New entry', html, edit ? null : '[name=amount]');
  }

  function openGoal(g = {}) {
    openSheet(g.id ? 'Edit saving goal' : 'New saving goal', `<form class="form" data-form="goal">
      <input type="hidden" name="id" value="${esc(g.id || '')}">
      <label class="field"><span>Name</span><input type="text" name="name" required maxlength="40" value="${esc(g.name || '')}" placeholder="Emergency fund, Car, Vacation…"></label>
      <div class="cols2">
        <label class="field"><span>Target amount</span><input type="number" name="target" min="0" step="1" inputmode="decimal" value="${esc(g.target || '')}"></label>
        <label class="field"><span>Target date</span><input type="month" name="targetDate" value="${esc((g.targetDate || '').slice(0, 7))}"></label>
      </div>
      <div class="btns">${g.id ? `<button type="button" class="btn danger" data-act="deleteGoal" data-id="${g.id}">Delete</button>` : ''}<button class="btn primary">Save</button></div>
    </form>`, '[name=name]');
  }
  function openDebt(d = {}) {
    const isCard = d.kind === 'card';
    const io = !isCard && (d.repay === 'interest' || (!d.id && d.repay === undefined && d.kind === 'gold'));
    const addPlanOn = d._r ? d.addPlan === 'on' : true;
    openSheet(d.id ? 'Edit debt' : 'Add debt / loan', `<form class="form" data-form="debt">
      <input type="hidden" name="id" value="${esc(d.id || '')}"><input type="hidden" name="_r" value="1"><input type="hidden" name="_kind" value="${esc(d.kind || 'loan')}">
      <label class="field"><span>Name</span><input type="text" name="name" required maxlength="40" value="${esc(d.name || '')}" placeholder="Gold loan, Home loan, HDFC card, Borrowed from Dad…"></label>
      <div class="cols2">
        <label class="field"><span>Type</span><select name="kind" data-rerender>${[['loan', 'Loan'], ['gold', 'Gold loan'], ['card', 'Credit card'], ['personal', 'Borrowed from someone'], ['other', 'Other']].map(([k, l]) => `<option value="${k}" ${k === d.kind ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="field"><span>${io ? 'Principal (loan amount)' : isCard ? 'Amount to pay now' : 'Amount owed (start)'}</span><input type="number" name="amount" min="0" step="0.01" inputmode="decimal" required value="${esc(d.amount || '')}"></label>
      </div>
      ${isCard ? `
      <div class="cols2">
        <label class="field"><span>Next bill due date <span class="hint">(repeats monthly)</span></span><input type="date" name="dueDate" required value="${esc(d.dueDate || (d.dueDay ? (() => { const m = todayISO().slice(8, 10) <= pad(d.dueDay) ? thisMonth() : addMonths(thisMonth(), 1); return `${m}-${pad(Math.min(d.dueDay, daysInMonth(m)))}`; })() : ''))}"></label>
        <label class="field"><span>Credit limit <span class="hint">(optional)</span></span><input type="number" name="limit" min="0" step="1" inputmode="decimal" value="${esc(d.limit || '')}"></label>
      </div>
      <input type="hidden" name="repay" value="emi">` : `
      <div class="field"><span class="field-label">How do you repay?</span>${pills('repay', [['emi', 'Monthly EMI'], ['interest', 'Interest only, principal later']], io ? 'interest' : 'emi', 'data-rerender')}</div>`}
      ${isCard ? '' : io ? `
      <div class="cols2">
        <label class="field"><span>Interest rate %</span><input type="number" name="rate" min="0" step="0.01" inputmode="decimal" required value="${esc(d.rate || '')}" placeholder="e.g. 9"></label>
        <label class="field"><span>Rate is</span><select name="rateUnit"><option value="year" ${d.rateUnit !== 'month' ? 'selected' : ''}>per year</option><option value="month" ${d.rateUnit === 'month' ? 'selected' : ''}>per month</option></select></label>
      </div>
      <div class="field"><span class="field-label">Pay interest every</span>${pills('every', [['1', '1 month'], ['3', '3 months'], ['6', '6 months'], ['12', '12 months']], String(d.every || 3))}</div>
      <div class="cols2">
        <label class="field"><span>Loan taken on <span class="hint">(or last interest paid)</span></span><input type="date" name="startDate" required value="${esc(d.startDate || todayISO())}"></label>
        <label class="field"><span>Loan ends / renew by <span class="hint">(optional)</span></span><input type="date" name="endDate" value="${esc(d.endDate || '')}"></label>
      </div>` : `
      <div class="cols2">
        <label class="field"><span>EMI / monthly payment</span><input type="number" name="emi" min="0" step="0.01" inputmode="decimal" value="${esc(d.emi || '')}"></label>
        <label class="field"><span>Interest % (info)</span><input type="number" name="rate" min="0" step="0.01" inputmode="decimal" value="${esc(d.rate || '')}"></label>
      </div>
      <label class="field"><span>Due day of month</span><input type="number" name="dueDay" min="1" max="31" step="1" value="${esc(d.dueDay || '')}"></label>`}
      <div class="cols2">
        <label class="field"><span>${isCard ? 'Whose card' : 'Whose debt'}</span><select name="owner">${whoItems().map(([k, l]) => `<option value="${k}" ${k === (d.owner || 'joint') ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
        <label class="field"><span>Note</span><input type="text" name="note" maxlength="120" value="${esc(d.note || '')}" placeholder="${io ? 'Bank, pledge no., grams…' : ''}"></label>
      </div>
      ${d.id ? '' : `<label class="switch"><input type="checkbox" name="addPlan" ${addPlanOn ? 'checked' : ''}> ${io ? 'Remind me in Plan when interest is due' : isCard ? 'Add the card bill to the monthly plan checklist' : 'Add the EMI to the monthly plan checklist'}</label>`}
      <div class="note">${isCard
        ? 'When the card’s owner pays for something with it (choose it under <b>Paid with</b>), it’s added to the bill. <b>Pay bill</b> brings it down. You get a reminder 3 days before the due day, and if it’s missed.'
        : io
        ? 'Interest is worked out on the principal still owed. <b>Pay interest</b> keeps the loan the same; <b>Pay principal</b> reduces it. You’ll get a reminder 7 days before each due date.'
        : 'Enter what you owe <b>today</b>. Record each payment with “Record payment” — the remaining amount goes down until you close it. If interest is added, edit the amount.'}</div>
      <div class="btns">${d.id ? `<button type="button" class="btn danger" data-act="deleteDebt" data-id="${d.id}">Delete</button>` : ''}<button class="btn primary">Save</button></div>
    </form>`, d._r ? null : '[name=name]');
  }
  function openPlan(v = {}) {
    const st = S();
    v = { kind: 'expense', recurring: v.id ? v.recurring : true, by: prefs.me, ...v };
    const k = v.kind;
    let extra = '';
    if (k === 'expense' || k === 'income') { const cats = k === 'expense' ? st.expenseCats : st.incomeCats; extra = `<label class="field"><span>Category</span><select name="category">${options(cats, v.category || cats[0])}</select></label>`; }
    if (k === 'saving') extra = `<label class="field"><span>Goal</span><select name="goalId"><option value="">General savings</option>${live('goals').map((g) => `<option value="${g.id}" ${g.id === v.goalId ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select></label>`;
    if (k === 'debtpay') { const ds = live('debts').filter((d) => !d.closed); extra = ds.length ? `<label class="field"><span>Debt</span><select name="debtId">${ds.map((d) => `<option value="${d.id}" ${d.id === v.debtId ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select></label>` : '<div class="note">Add a debt in Goals &amp; Debts first.</div>'; }
    const rec = v.recurring === true || v.recurring === 'on';
    openSheet(v.id ? 'Edit planned item' : 'Planned item', `<form class="form" data-form="plan">
      <input type="hidden" name="id" value="${esc(v.id || '')}">
      <div class="seg">${[['expense', 'Bill / expense'], ['saving', 'Saving'], ['debtpay', 'EMI / debt'], ['income', 'Income']].map(([key, l]) => `<label><input type="radio" name="kind" value="${key}" ${key === k ? 'checked' : ''} data-rerender><span>${l}</span></label>`).join('')}</div>
      <label class="field"><span>Title</span><input type="text" name="title" required maxlength="40" value="${esc(v.title || '')}" placeholder="Rent, Electricity, SIP, Car EMI…"></label>
      <div class="cols2">
        <label class="field"><span>Amount</span><input type="number" name="amount" min="0" step="0.01" inputmode="decimal" required value="${esc(v.amount || '')}"></label>
        <label class="field"><span>Due day</span><input type="number" name="dueDay" min="1" max="31" step="1" value="${esc(v.dueDay || '')}"></label>
      </div>
      ${extra}
      <div class="field"><span class="field-label">Usually paid by</span>${pills('by', whoItems(), v.by)}</div>
      <label class="switch"><input type="checkbox" name="recurring" ${rec ? 'checked' : ''}> Repeats every month</label>
      <div class="btns">${v.id ? `<button type="button" class="btn danger" data-act="deletePlan" data-id="${v.id}">${rec ? 'Stop / delete' : 'Delete'}</button>` : ''}<button class="btn primary">Save</button></div>
    </form>`, v.id ? null : '[name=title]');
  }
  function openBudgets() {
    const st = S();
    openSheet('Monthly budgets', `<form class="form" data-form="budgets">
      <p class="small muted" style="margin:0">Set how much you want to spend each month per category. Leave blank for no limit.</p>
      ${st.expenseCats.map((c, i) => `<label class="field" style="grid-template-columns:1fr 140px;align-items:center"><span>${catEmoji(c)} ${esc(c)}</span><input type="number" name="b${i}" min="0" step="1" inputmode="decimal" value="${esc(st.budgets[c] || '')}"></label>`).join('')}
      <label class="field" style="grid-template-columns:1fr 140px;align-items:center"><span>🔔 Warn me at <span class="hint">(% of a budget)</span></span><input type="number" name="alertAt" min="50" max="100" step="5" value="${esc(st.alertAt)}"></label>
      <p class="small muted" style="margin:0">You get a warning when a category reaches this % and again when it goes over.</p>
      ${notifyControl()}
      <button class="btn primary">Save budgets</button>
    </form>`);
  }

  const RERENDER = {
    debt: (v) => { const kindChanged = v._kind !== undefined && v._kind !== v.kind; const repay = kindChanged && v.kind === 'gold' ? 'interest' : kindChanged && v._kind === 'gold' ? 'emi' : v.repay; openDebt({ ...(byId('debts', v.id) || {}), ...v, repay, every: +v.every || undefined }); },
    moveBudget: (v) => { const prev = $('#sheetBody [data-form=moveBudget]')?.dataset.from; openMoveBudget({ ...v, _fromChanged: prev !== undefined && prev !== v.from }); },
    tx: (v) => openTx(v),
    plan: (v) => openPlan({ ...v, recurring: v.recurring === 'on' }),
  };

  const FORMS = {
    tx(v, submitter) {
      const amount = r2(v.amount);
      if (!(amount > 0)) return toast('Enter an amount');
      if (String(v.by).startsWith('card:')) { const c = byId('debts', v.by.slice(5)); v.method = v.by; v.by = c && c.owner && c.owner !== 'joint' ? c.owner : (c && c.owner === 'joint' ? 'joint' : prefs.me); }
      const t = { id: v.id || uid(), createdAt: +v.createdAt || Date.now(), type: v.type, amount, date: v.date || todayISO(), by: v.by || prefs.me };
      if (v.note && v.note.trim()) t.note = v.note.trim();
      if (t.type === 'expense') {
        t.category = v.category;
        if (v.method) { t.method = v.method; if (!v.method.startsWith('card:')) { prefs.lastMethod = v.method; savePrefs(); } }
        t.share = v.splitMode === 'p1' ? 100 : v.splitMode === 'p2' ? 0 : v.splitMode === 'custom' ? clamp(Math.round(+v.share || 0), 0, 100) : S().defaultShare;
      } else if (t.type === 'income') { t.category = v.category; if (v.forMonth && v.forMonth !== t.date.slice(0, 7)) t.forMonth = v.forMonth; }
      else if (t.type === 'saving') { t.goalId = v.goalId || ''; if (v.withdraw === 'on') t.withdraw = true; }
      else if (t.type === 'debtpay') {
        if (!v.debtId) return toast('Add a debt first'); t.debtId = v.debtId;
        if (isInterestOnly(byId('debts', v.debtId)) && v.part !== 'principal') { t.interest = true; t.period = v.period || nextDue(byId('debts', v.debtId)); }
      }
      else if (t.type === 'settle') { if (t.by === 'joint') t.by = prefs.me; t.to = other(t.by); }
      put('tx', t);
      if (v.planId) { const p = byId('plans', v.planId); if (p) { p.done = { ...(p.done || {}), [v.planMonth]: t.id }; put('plans', p); } }
      commit();
      if (t.type === 'debtpay') {
        const d = byId('debts', t.debtId);
        if (d && !d.closed && debtStats(d).remaining <= 0) toast(`🎉 ${d.name} is fully paid!`, { label: 'Close it', fn: () => closeDebt(d.id, true) });
        else toast('Saved');
      } else toast(v.id ? 'Updated' : 'Saved');
      if (submitter?.name === 'again') openTx({ type: t.type, date: t.date, by: t.by, category: t.category, splitMode: v.splitMode, share: v.share, goalId: t.goalId });
      else closeSheet();
    },
    goal(v) {
      const old = byId('goals', v.id) || {};
      put('goals', { ...old, id: v.id || uid(), name: v.name.trim(), target: r2(v.target) || 0, targetDate: v.targetDate || '' });
      commit(); closeSheet(); toast('Goal saved');
    },
    debt(v) {
      const old = byId('debts', v.id) || {};
      const d = { ...old, id: v.id || uid(), name: v.name.trim(), kind: v.kind, amount: r2(v.amount), emi: r2(v.emi) || 0, rate: v.rate ? +v.rate : 0, dueDay: v.dueDay ? clamp(+v.dueDay, 1, 31) : 0, owner: v.owner || 'joint', note: (v.note || '').trim() };
      if (v.repay === 'interest') {
        Object.assign(d, { repay: 'interest', rateUnit: v.rateUnit === 'month' ? 'month' : 'year', every: clamp(+v.every || 3, 1, 12), startDate: v.startDate || todayISO(), endDate: v.endDate || '', emi: 0 });
        d.dueDay = +d.startDate.slice(8, 10);
      } else { d.repay = 'emi'; delete d.rateUnit; delete d.every; delete d.startDate; delete d.endDate; }
      if (d.kind === 'card') { d.limit = r2(v.limit) || 0; d.emi = 0; if (v.dueDate) d.dueDay = +v.dueDate.slice(8, 10); delete d.dueDate; } else delete d.limit;
      if (!old.id) d.createdOn = todayISO();
      put('debts', d);
      if (!v.id && v.addPlan === 'on' && d.repay === 'interest') {
        const first = nextDue(d) || addMonthsDate(d.startDate, d.every);
        put('plans', { id: uid(), kind: 'debtpay', title: `${d.name} interest`, amount: interestDue(d), interest: true, debtId: d.id, dueDay: +first.slice(8, 10), by: d.owner, recurring: true, every: d.every, startMonth: first.slice(0, 7), done: {} });
      }
      // Editing an interest-only loan keeps its reminder in step (start month, how often, due day).
      if (v.id && d.repay === 'interest') for (const pl of live('plans').filter((x) => x.debtId === d.id && x.interest)) {
        const first = addMonthsDate(d.startDate, d.every);
        put('plans', { ...pl, every: d.every, startMonth: first.slice(0, 7), dueDay: +first.slice(8, 10), title: `${d.name} interest` });
      }
      if (!v.id && v.addPlan === 'on' && d.kind === 'card' && d.dueDay) put('plans', { id: uid(), kind: 'debtpay', title: `${d.name} bill`, amount: 0, card: true, debtId: d.id, dueDay: d.dueDay, by: d.owner, recurring: true, startMonth: thisMonth(), done: {} });
      if (!v.id && v.addPlan === 'on' && d.repay !== 'interest' && d.kind !== 'card' && d.emi > 0) put('plans', { id: uid(), kind: 'debtpay', title: `${d.name} EMI`, amount: d.emi, debtId: d.id, dueDay: d.dueDay || 0, by: d.owner, recurring: true, startMonth: thisMonth(), done: {} });
      commit(); closeSheet(); toast('Debt saved');
    },
    plan(v) {
      const old = byId('plans', v.id) || {};
      const rec = v.recurring === 'on';
      const p = { ...old, id: v.id || uid(), kind: v.kind, title: v.title.trim(), amount: r2(v.amount), dueDay: v.dueDay ? clamp(+v.dueDay, 1, 31) : 0, by: v.by || prefs.me, recurring: rec, done: old.done || {} };
      p.category = v.category || ''; p.goalId = v.goalId || ''; p.debtId = v.debtId || '';
      if (p.kind === 'debtpay' && !p.debtId) return toast('Add a debt first');
      if (rec) { p.startMonth = old.startMonth && old.startMonth <= ui.month ? old.startMonth : ui.month; delete p.month; delete p.endMonth; }
      else p.month = old.month || ui.month;
      put('plans', p); commit(); closeSheet(); toast('Plan saved');
    },
    moveBudget(v) {
      const m = thisMonth(), amount = r2(v.amount);
      const p = pendingLeftover(), lo = budgetLeftover(m);
      const max = v.from === '@leftover' ? (p ? p.left : 0) : (lo.cats.find((x) => x.cat === v.from)?.spare || 0);
      if (!(amount > 0)) return toast('Enter an amount');
      if (amount > max + 0.001) return toast(`You can move up to ${money(max)}`);
      const patch = {};
      if (v.from === '@leftover') patch.leftoverUsed = { ...S().leftoverUsed, [p.m]: r2((+S().leftoverUsed[p.m] || 0) + amount) };
      else patch.budgetAdj = addAdj(m, v.from, -amount);
      if (v.dest === 'save') {
        const fromLabel = v.from === '@leftover' ? `${monthLabel(p.m).split(' ')[0]} budget` : `${v.from} budget`;
        put('tx', { id: uid(), createdAt: Date.now(), type: 'saving', amount, by: v.by || prefs.me, goalId: v.goalId || '', date: v.from === '@leftover' ? lastDayOf(p.m) : todayISO(), note: `Unspent ${fromLabel}` });
      } else {
        if (!v.to) return toast('Pick a category');
        patch.budgetAdj = addAdj(m, v.to, amount);
        if (v.from !== '@leftover') { const a = patch.budgetAdj; patch.budgetAdj = { ...a, [m]: { ...a[m], [v.from]: r2((+(S().budgetAdj[m] || {})[v.from] || 0) - amount) } }; }
      }
      setSettings(patch); commit(); closeSheet();
      toast(v.dest === 'save' ? `💰 ${money(amount)} moved to ${v.goalId ? byId('goals', v.goalId)?.name || 'savings' : 'General savings'}` : `↪ ${money(amount)} added to ${v.to} for this month`);
    },
    budgets(v) {
      const b = {};
      S().expenseCats.forEach((c, i) => { const n = r2(v['b' + i]); if (n > 0) b[c] = n; });
      setSettings({ budgets: b, alertAt: clamp(Math.round(+v.alertAt || 80), 50, 100) }); commit(); closeSheet(); toast('Budgets saved');
    },
    profile(v) {
      prefs.me = v.me || prefs.me; savePrefs();
      const oldDay = S().salaryDay, newDay = clamp(Math.round(+v.salaryDay || 0), 0, 31);
      setSettings({ people: { p1: v.p1.trim(), p2: v.p2.trim() }, salary: { p1: r2(v.sal1), p2: r2(v.sal2) }, salaryDay: newDay, currency: v.currency, defaultShare: clamp(Math.round(+v.share || 50), 0, 100) });
      // Salary day turned on/changed: recent salaries already entered move to the month they're really for.
      let moved = 0, to = '';
      if (newDay !== oldDay) {
        const since = addMonths(thisMonth(), -2);
        for (const t of live('tx')) {
          if (t.type !== 'income' || !/salary/i.test(t.category || '') || t.date.slice(0, 7) < since) continue;
          const want = salaryMonthFor(t.date), cur = monthOf(t);
          if (want !== cur) { const n = { ...t }; if (want === t.date.slice(0, 7)) delete n.forMonth; else n.forMonth = want; put('tx', n); moved++; to = want; }
        }
      }
      commit(); toast(moved ? `Saved · ${moved} salar${moved === 1 ? 'y' : 'ies'} now count for ${monthLabel(to)}` : 'Saved');
    },
    cats(v) {
      const lines = (s) => [...new Set(String(s || '').split('\n').map((x) => x.trim()).filter(Boolean))];
      const exp = lines(v.exp), inc = lines(v.inc);
      if (!exp.length || !inc.length) return toast('Keep at least one category in each list');
      setSettings({ expenseCats: exp, incomeCats: inc }); commit(); toast('Categories saved');
    },
    async sync(v) {
      let owner = v.owner.trim().replace(/^@/, ''), repo = v.repo.trim().replace(/\.git$/, '').replace(/\/+$/, '');
      const m = repo.match(/(?:github\.com\/)?([^/\s]+)\/([^/\s]+)$/);
      if (m) { if (!owner) owner = m[1]; repo = m[2]; }
      Object.assign(prefs.sync, { owner, repo, branch: v.branch.trim() || 'main', path: v.path.trim().replace(/^\/+/, '') || 'data.json', token: v.token.replace(/\s+/g, '') });
      savePrefs();
      if (!syncConfigured()) return toast('Fill username, repo and token');
      const ok = await sync(true);
      render();
      toast(ok ? 'Synced with GitHub ✔' : `Sync failed: ${syncState.msg || 'check your internet connection'}`);
    },
    async joincode(v) {
      let c;
      try { c = JSON.parse(b64dec(String(v.code).trim().replace(/^OM1/, ''))); } catch { return toast('That setup code is not valid'); }
      Object.assign(prefs.sync, { owner: c.o, repo: c.r, branch: c.b || 'main', path: c.p || 'data.json', token: c.t });
      if (c.me) prefs.me = v.who === 'same' ? other(c.me) : c.me;
      if (c.k) prefs.aiKey = c.k;
      savePrefs();
      toast('Connecting…');
      const ok = await sync(true);
      if (ok && !S().setupDone) toast('Connected, but your partner hasn’t finished setup yet');
      else toast(ok ? 'Joined and synced ✔' : 'Could not sync — check the code');
      ui.tab = 'home'; render();
    },
    async login(v) {
      const owner = (v.owner || siteOwner()).trim();
      const btn = $('#sheet:not([hidden]) form[data-form=login] button') || $('form[data-form=login] button'); if (btn) { btn.disabled = true; btn.textContent = 'Checking…'; }
      try {
        await doLogin(owner, v.user, v.pass);
        const ok = await sync(true);
        if (!ok) throw new Error(`Logged in, but sync failed: ${syncState.msg || 'check your internet connection'}`);
        closeSheet(); ui.tab = 'home'; render(); toast(`Welcome back, ${P(prefs.me)} 👋`);
      } catch (e) {
        toast(e.message);
        if (btn) { btn.disabled = false; btn.textContent = 'Log in'; }
      }
    },
    async setLogin(v) {
      if (v.pass !== v.pass2) return toast('The passwords don’t match');
      if (v.pass.length < 10) return toast('Use at least 10 characters');
      const user = v.user.trim();
      if (!/^[\w.@-]{3,40}$/.test(user)) return toast('Username: letters, numbers, . _ - @ only');
      const other = Object.entries(S().logins || {}).find(([p, u]) => p !== v.who && u && u.toLowerCase() === user.toLowerCase());
      if (other) return toast('That username is already used by your partner');
      const btn = $('form[data-form=setLogin] button.primary'); if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
      try {
        await saveLogin(v.who, user, v.pass);
        setSettings({ logins: { ...(S().logins || {}), [v.who]: user } }); commit();
        if (v.who === prefs.me) { prefs.loginUser = user; savePrefs(); }
        toast(`Login saved for ${P(v.who)} ✔`);
      } catch (e) { toast('Could not save login: ' + e.message); if (btn) { btn.disabled = false; btn.textContent = 'Save login'; } }
    },
    async connect(v) {
      let owner = v.owner.trim().replace(/^@/, ''), repo = v.repo.trim().replace(/\.git$/, '').replace(/\/+$/, '');
      const m = repo.match(/(?:github\.com\/)?([^/\s]+)\/([^/\s]+)$/);
      if (m) { if (!owner) owner = m[1]; repo = m[2]; }
      Object.assign(prefs.sync, { owner, repo, branch: 'main', path: 'data.json', token: v.token.replace(/\s+/g, '') });
      prefs.me = v.who === 'p2' ? 'p2' : 'p1';
      savePrefs();
      toast('Connecting…');
      const ok = await sync(true);
      if (!ok) { toast(`Could not connect: ${syncState.msg || 'check your internet connection'}`); return; }
      if (!S().setupDone) { toast('Connected, but no data was found yet. Set up the app on the first phone, or start fresh here.'); render(); return; }
      ui.tab = 'home'; render(); toast(`Connected ✔ Welcome back, ${P(prefs.me)}`);
    },
    aiAsk(v, _s, f) { askAI(v.q); },
    aiKey(v) { prefs.aiKey = (v.key || '').trim(); savePrefs(); render(); toast(prefs.aiKey ? 'Claude API key saved on this device' : 'Claude API key removed'); },
    onboard(v) {
      prefs.me = 'p1'; savePrefs();
      setSettings({ setupDone: true, people: { p1: v.p1.trim(), p2: v.p2.trim() }, salary: { p1: r2(v.sal1), p2: r2(v.sal2) }, currency: v.currency });
      ui.tab = 'home'; commit(); toast('All set! Tap + to add your first expense');
    },
  };

  /* ---------- actions ---------- */
  function closeDebt(id, silent) {
    const d = byId('debts', id); if (!d) return;
    put('debts', { ...d, closed: true, closedOn: todayISO() });
    commit(); if (!silent) closeSheet(); toast(`${d.name} closed 🎉`);
  }
  function download(name, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  const csvCell = (s) => { s = String(s ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

  const ACTS = {
    tab: (el) => { if (!$('#sheet').hidden) closeSheet(); ui.tab = el.dataset.tab; render(); window.scrollTo(0, 0); },
    month: (el) => { const d = +el.dataset.d; ui.month = d === 0 ? thisMonth() : addMonths(ui.month, d); render(); },
    add: () => openTx(),
    closeSheet: () => closeSheet(),
    editTx: (el) => { const t = byId('tx', el.dataset.id); if (t) openTx(txToVals(t)); },
    deleteTx: (el) => {
      const t = byId('tx', el.dataset.id); if (!t) return;
      del('tx', t.id);
      for (const p of live('plans')) if (p.done && Object.values(p.done).includes(t.id)) { p.done = Object.fromEntries(Object.entries(p.done).filter(([, id]) => id !== t.id)); put('plans', p); }
      commit(); closeSheet();
      toast('Entry deleted', { label: 'Undo', fn: () => { const { updatedAt, ...rest } = t; put('tx', rest); commit(); } });
    },
    addSalary: (el) => {
      const p = el.dataset.p, m = el.dataset.m || ui.month;
      const date = salaryDateFor(m);
      const cat = S().incomeCats.find((c) => /salary/i.test(c)) || 'Salary';
      const t = { id: uid(), createdAt: Date.now(), type: 'income', amount: +S().salary[p], date, by: p, category: cat };
      if (date.slice(0, 7) !== m) t.forMonth = m;
      put('tx', t); commit();
      toast(`${P(p)}’s salary for ${monthLabel(m, true).split(' ')[0]} added`, { label: 'Undo', fn: () => { del('tx', t.id); commit(); } });
    },
    settle: () => { const b = splitBalance(); openTx({ type: 'settle', by: b > 0 ? 'p2' : 'p1', amount: Math.abs(b) }); },
    histType: (el) => { ui.histType = el.dataset.k; render(); },
    goMonth: (el) => { ui.month = el.dataset.m; render(); },
    catHistory: (el) => { ui.tab = 'history'; ui.histType = 'expense'; ui.histQuery = el.dataset.cat === 'Other' ? '' : el.dataset.cat; render(); window.scrollTo(0, 0); },
    newGoal: () => openGoal(),
    editGoal: (el) => openGoal(byId('goals', el.dataset.id)),
    deleteGoal: (el) => {
      const g = byId('goals', el.dataset.id); if (!g) return;
      if (!confirm(`Delete goal “${g.name}”? Money already saved to it will move to General savings.`)) return;
      del('goals', g.id); commit(); closeSheet();
    },
    saveTo: (el) => openTx({ type: 'saving', goalId: el.dataset.id }),
    withdraw: (el) => openTx({ type: 'saving', goalId: el.dataset.id, withdraw: 'on' }),
    newDebt: () => openDebt(),
    editDebt: (el) => openDebt(byId('debts', el.dataset.id)),
    deleteDebt: (el) => {
      const d = byId('debts', el.dataset.id); if (!d) return;
      if (!confirm(`Delete “${d.name}”? Its payments stay in history. Use “Close debt” instead if it’s paid off.`)) return;
      del('debts', d.id); commit(); closeSheet();
    },
    payDebt: (el) => {
      const d = byId('debts', el.dataset.id), by = d.owner && d.owner !== 'joint' ? d.owner : prefs.me;
      if (isInterestOnly(d)) return quickPay({ type: 'debtpay', debtId: d.id, part: 'interest', period: nextDue(d), amount: interestDue(d), by }, `${d.name} interest paid`);
      if (d.kind === 'card') return quickPay({ type: 'debtpay', debtId: d.id, amount: debtStats(d).remaining, by }, `${d.name} bill paid`);
      quickPay({ type: 'debtpay', debtId: d.id, amount: d.emi ? Math.min(d.emi, debtStats(d).remaining) : 0, by }, `${d.name} EMI paid`);
    },
    payPrincipal: (el) => { const d = byId('debts', el.dataset.id); openTx({ type: 'debtpay', debtId: d.id, part: 'principal', amount: '', by: d.owner && d.owner !== 'joint' ? d.owner : prefs.me }); },
    closeDebt: (el) => {
      const d = byId('debts', el.dataset.id); if (!d) return;
      const rem = debtStats(d).remaining;
      if (rem > 0 && !confirm(`${money(rem)} is still unpaid on “${d.name}”. Mark it closed anyway (e.g. settled/waived)?`)) return;
      closeDebt(d.id);
    },
    reopenDebt: (el) => { const d = byId('debts', el.dataset.id); if (d) { put('debts', { ...d, closed: false }); commit(); } },
    newPlan: () => openPlan(),
    editPlan: (el) => openPlan(byId('plans', el.dataset.id)),
    deletePlan: (el) => {
      const p = byId('plans', el.dataset.id); if (!p) return;
      if (p.recurring) {
        const keepPast = confirm(`Stop “${p.title}” from ${monthLabel(ui.month)} onward?\n\nOK = stop from this month (keep past months)\nCancel = keep it`);
        if (!keepPast) return;
        const prev = addMonths(ui.month, -1);
        if ((p.startMonth || '') > prev) del('plans', p.id); else put('plans', { ...p, endMonth: prev });
      } else del('plans', p.id);
      commit(); closeSheet();
    },
    planDo: (el) => {
      const p = byId('plans', el.dataset.id); if (!p) return;
      const m = ui.month;
      const day = p.dueDay ? clamp(p.dueDay, 1, daysInMonth(m)) : 1;
      const date = m === thisMonth() ? todayISO() : `${m}-${pad(day)}`;
      if (p.card) { const d = byId('debts', p.debtId); return quickPay({ type: 'debtpay', debtId: p.debtId, amount: d ? debtStats(d).remaining : 0, by: p.by || prefs.me, date, note: p.title, planId: p.id, planMonth: m }, `${p.title} paid`); }
      if (p.interest) { const d = byId('debts', p.debtId); const due = d && dueDates(d, 400).find((x) => x.startsWith(m)); return quickPay({ type: 'debtpay', debtId: p.debtId, part: 'interest', period: due || nextDue(d), amount: d ? interestDue(d) : p.amount, by: p.by || prefs.me, date, note: p.title, planId: p.id, planMonth: m }, `${p.title} paid`); }
      quickPay({ type: p.kind, amount: p.amount, category: p.category, goalId: p.goalId, debtId: p.debtId, by: p.by || prefs.me, date, note: p.title, planId: p.id, planMonth: m }, `${p.title} done`);
    },
    planUndo: (el) => {
      const p = byId('plans', el.dataset.id); if (!p) return;
      const t = planDoneTx(p, ui.month);
      if (!confirm(`Mark “${p.title}” as not done? The ${t ? money(t.amount) + ' ' : ''}entry it recorded will be deleted.`)) return;
      if (t) del('tx', t.id);
      const done = { ...(p.done || {}) }; delete done[ui.month];
      put('plans', { ...p, done }); commit();
    },
    editBudgets: () => openBudgets(),
    enableNotify: () => enableNotify(),
    useLeftover: (el) => openMoveBudget({ from: '@leftover', dest: el.dataset.dest }),
    moveBudget: () => openMoveBudget({ from: budgetLeftover(thisMonth()).cats[0]?.cat }),
    keepLeftover: () => { const p = pendingLeftover(); if (!p) return; setSettings({ leftoverUsed: { ...S().leftoverUsed, [p.m]: r2((+S().leftoverUsed[p.m] || 0) + p.left) } }); commit(); toast(`Kept · ${money(p.left)} stays in ${monthLabel(p.m).split(' ')[0]}’s “left”`); },
    disableNotify: () => { prefs.notify = false; savePrefs(); render(); if ($('#sheetBody [data-form=budgets]')) openBudgets(); toast('Phone notifications off (in-app warnings stay on)'); },
    aiSuggest: (el) => askAI(el.dataset.q),
    aiNew: () => { ai.msgs = []; ai.chat = []; render(); },
    aiSkip: (el) => { const p = ai.chat[+el.dataset.m]?.proposals?.[+el.dataset.p]; if (p) { p.state = 'skipped'; render(); } },
    aiApply: (el) => {
      const p = ai.chat[+el.dataset.m]?.proposals?.[+el.dataset.p]; if (!p || p.state !== 'pending') return;
      try { applyProposal(p); p.state = 'applied'; p.error = ''; commit(); toast('Added'); } catch (e) { p.error = e.message; render(); }
    },
    aiApplyAll: (el) => {
      const m = ai.chat[+el.dataset.m]; if (!m) return;
      // goals first so plan items can link to them
      const order = (p) => (p.name === 'propose_goal' || p.name === 'propose_debt' ? 0 : 1);
      let n = 0;
      for (const p of m.proposals.filter((x) => x.state === 'pending').sort((a, b) => order(a) - order(b))) {
        try { applyProposal(p); p.state = 'applied'; p.error = ''; n++; } catch (e) { p.error = e.message; }
      }
      commit(); toast(`Added ${n} item${n === 1 ? '' : 's'}`);
    },
    syncNow: () => (syncConfigured() ? sync(true).then((ok) => toast(ok ? 'Synced ✔' : 'Sync failed')) : (ui.tab = 'settings', render(), toast('Set up GitHub sync to share data between phones'))),
    userMenu: () => openUserMenu(),
    togglePw: (el) => {
      const inp = el.parentNode.querySelector('input'); const show = inp.type === 'password';
      inp.type = show ? 'text' : 'password'; el.innerHTML = show ? EYE_OFF : EYE;
      el.setAttribute('aria-label', show ? 'Hide password' : 'Show password'); inp.focus();
    },
    logout: async () => {
      if (prefs.dirty && syncConfigured()) { toast('Saving your latest changes…'); await sync(true); }
      if (prefs.dirty && !confirm('Some changes haven’t reached GitHub yet and will be lost. Log out anyway?')) return;
      if (!confirm('Log out of this phone? Your data stays safe on GitHub; log in again any time.')) return;
      localStorage.removeItem(K_DB); localStorage.removeItem(K_PREFS); location.reload();
    },
    disconnect: () => { if (!confirm('Stop syncing on this device? Your data stays here.')) return; prefs.sync.token = ''; savePrefs(); syncState = { state: 'local' }; render(); },
    copySetup: async () => {
      const s = prefs.sync;
      const code = 'OM1' + b64enc(JSON.stringify({ o: s.owner, r: s.repo, b: s.branch, p: s.path, t: s.token, me: other(prefs.me), k: aiKey() || undefined }));
      try { await navigator.clipboard.writeText(code); toast('Setup code copied — send it privately'); }
      catch { openSheet('Setup code', `<div class="form"><p class="small muted" style="margin:0">Copy this and send it privately:</p><textarea readonly style="min-height:140px" onclick="this.select()">${esc(code)}</textarea></div>`); }
    },
    exportJson: () => download(`our-money-backup-${todayISO()}.json`, JSON.stringify(db, null, 1), 'application/json'),
    exportCsv: () => {
      const rows = [['date', 'type', 'amount', 'category/goal/debt', 'by', 'to', 'p1_share_%', 'note']];
      for (const t of live('tx').sort(sortTx)) {
        const what = t.type === 'saving' ? (byId('goals', t.goalId)?.name || 'General savings') + (t.withdraw ? ' (withdraw)' : '') : t.type === 'debtpay' ? byId('debts', t.debtId)?.name || '' : t.category || '';
        rows.push([t.date, t.type, t.amount, what, P(t.by), t.type === 'settle' ? P(t.to) : '', t.type === 'expense' ? shareOf(t) : '', t.note || '']);
      }
      download(`our-money-${todayISO()}.csv`, '﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\n'), 'text/csv');
    },
    wipe: () => {
      if (!confirm('Erase all data on THIS device? (Data already synced to GitHub stays there.)')) return;
      localStorage.removeItem(K_DB); localStorage.removeItem(K_PREFS); location.reload();
    },
  };

  /* ---------- GitHub sync ---------- */
  let syncState = { state: 'local' };
  let syncing = false, syncAgain = false, syncTimer;
  const syncConfigured = () => !!(prefs.sync.owner && prefs.sync.repo && prefs.sync.token);
  function syncStatusText() {
    if (!syncConfigured()) return 'Not connected — data only on this device';
    const last = prefs.lastSync ? new Date(prefs.lastSync).toLocaleString() : 'never';
    return { syncing: 'Syncing…', error: `Error: ${syncState.msg || 'unknown'}`, offline: 'Offline — will sync when back online' }[syncState.state] || `Synced · last ${last}${prefs.dirty ? ' (changes waiting)' : ''}`;
  }
  function renderSyncPill() {
    const el = $('#syncPill');
    const st = !syncConfigured() ? 'local' : syncState.state === 'local' ? (prefs.dirty ? 'syncing' : 'ok') : syncState.state;
    el.dataset.state = st;
    el.querySelector('span').textContent = { local: 'Local only', ok: 'Synced', syncing: 'Syncing', error: 'Sync error', offline: 'Offline' }[st];
    el.title = syncStatusText();
    const t = $('#syncStatusText'); if (t) t.textContent = syncStatusText();
    renderUserBtn();
  }
  // Top-right account button: avatar when logged in, "Log in" otherwise.
  const EYE = '<svg viewBox="0 0 24 24"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>';
  const EYE_OFF = '<svg viewBox="0 0 24 24"><path d="M3 3l18 18"/><path d="M10.6 5.1A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a17.7 17.7 0 0 1-3.2 4.2M6.6 6.6A17.6 17.6 0 0 0 2 12s3.6 7 10 7a10 10 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
  function enhancePasswords(rootEl) {
    for (const inp of rootEl.querySelectorAll('input[type=password]:not([data-eye])')) {
      inp.dataset.eye = '1';
      const wrap = document.createElement('span'); wrap.className = 'pw-wrap';
      inp.parentNode.insertBefore(wrap, inp); wrap.appendChild(inp);
      const b = document.createElement('button'); b.type = 'button'; b.className = 'pw-eye'; b.dataset.act = 'togglePw';
      b.setAttribute('aria-label', 'Show password'); b.innerHTML = EYE; wrap.appendChild(b);
    }
  }
  function renderUserBtn() {
    const b = $('#userBtn'); if (!b) return;
    const inApp = S().setupDone, logged = syncConfigured() && inApp;
    b.hidden = !inApp; // the welcome screen already shows the login form
    b.classList.toggle('in', logged);
    b.innerHTML = logged ? `<span class="avatar ${prefs.me}">${esc(initial(prefs.me))}</span><span class="nm">Log out</span>` : '<span>Log in</span>';
    b.title = logged ? `${P(prefs.me)}${prefs.loginUser ? ` (${prefs.loginUser})` : ''}: account / log out` : 'Log in';
  }
  function openUserMenu() {
    if (syncConfigured() && S().setupDone) {
      openSheet('Account', `<div class="stack">
        <div class="balance"><div class="avatars">${avatar(prefs.me)}</div><div class="who"><b>${esc(P(prefs.me))}</b><span class="muted small">${prefs.loginUser ? `Logged in as ${esc(prefs.loginUser)}` : 'Connected with a token'} · ${esc(syncStatusText())}</span></div></div>
        <div class="btns"><button class="btn" data-act="tab" data-tab="settings">⚙️ Settings &amp; logins</button><button class="btn danger" data-act="logout">Log out</button></div>
        <p class="small muted" style="margin:0">Logging out removes your data from this phone only. It stays safe on GitHub; log in again any time.</p></div>`);
    } else {
      openSheet('Log in', `<div class="stack">${loginCard()}<p class="small muted" style="margin:0">Entries already on this device will be merged with your shared data.</p></div>`, '[name=user]');
    }
  }
  function setSync(state, msg) { syncState = { state, msg }; renderSyncPill(); }
  function b64enc(str) {
    const bytes = new TextEncoder().encode(str); let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }
  function b64dec(b) { const bin = atob(String(b).replace(/\s/g, '')); return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))); }
  async function gh(path, opts = {}) {
    const s = prefs.sync;
    return fetch(`https://api.github.com/repos/${encodeURIComponent(s.owner)}/${encodeURIComponent(s.repo)}${path}`, {
      ...opts, cache: 'no-store',
      headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${s.token}`, 'X-GitHub-Api-Version': '2022-11-28', ...(opts.body ? { 'Content-Type': 'application/json' } : {}) },
    });
  }
  async function ghError(r) {
    let msg = ''; try { msg = (await r.json()).message || ''; } catch { /* ignore */ }
    if (r.status === 401) return 'the token is wrong or expired. Copy it again (it starts with github_pat_).';
    if (r.status === 403) return `the token can’t write. Give it Contents: Read and write on ${prefs.sync.repo}. ${msg}`.trim();
    if (r.status === 404) return `can’t find ${prefs.sync.owner}/${prefs.sync.repo}. Check the username and repo, and that the token has access to that repo.`;
    return `${r.status} ${msg}`;
  }
  const filePath = () => prefs.sync.path.split('/').map(encodeURIComponent).join('/');
  async function fetchRemote() {
    const r = await gh(`/contents/${filePath()}?ref=${encodeURIComponent(prefs.sync.branch)}`);
    if (r.status === 404) {
      const repo = await gh('');
      if (!repo.ok) throw new Error(await ghError(repo));
      return null; // repo exists, file doesn't yet
    }
    if (!r.ok) throw new Error(await ghError(r));
    const j = await r.json();
    let content = j.content;
    if (!content && j.size > 0) { // > 1 MB: fetch via blob API
      const b = await gh(`/git/blobs/${j.sha}`); if (!b.ok) throw new Error(await ghError(b));
      content = (await b.json()).content;
    }
    const text = content ? b64dec(content) : '';
    return { sha: j.sha, data: normalize(text ? JSON.parse(text) : {}) };
  }
  async function putRemote(data, sha, withBranch = true) {
    const body = { message: `Update from ${P(prefs.me)} (${new Date().toISOString().slice(0, 16).replace('T', ' ')})`, content: b64enc(JSON.stringify(data)) };
    if (sha) body.sha = sha;
    if (withBranch) body.branch = prefs.sync.branch;
    return gh(`/contents/${filePath()}`, { method: 'PUT', body: JSON.stringify(body) });
  }
  async function sync(manual) {
    if (!syncConfigured()) return false;
    if (!navigator.onLine) { setSync('offline'); return false; }
    if (syncing) { syncAgain = true; return true; }
    syncing = true; setSync('syncing');
    let ok = false;
    try {
      for (let attempt = 0; attempt < 4; attempt++) {
        const remote = await fetchRemote();
        const before = db;
        const merged = remote ? merge(normalize(db), remote.data) : normalize(db);
        const localChanged = !sameData(merged, before);
        db = merged; persist();
        if (localChanged) {
          const a = document.activeElement;
          if (!$('#sheet').hidden || (a && a.matches('input, textarea, select') && ui.tab === 'settings')) sheetOnClose = render; else render();
          checkBudgets(); checkDues();
        }
        if (remote && sameData(merged, remote.data)) { ok = true; break; }
        let res = await putRemote(merged, remote?.sha);
        if (!res.ok && !remote && res.status === 422) res = await putRemote(merged, null, false); // empty repo: no branch yet
        if (res.ok) { ok = true; break; }
        if (res.status === 409 || res.status === 422) continue; // someone else saved in between — refetch & merge again
        throw new Error(await ghError(res));
      }
      if (!ok) throw new Error('Too many conflicting saves, try again');
      prefs.lastSync = Date.now(); prefs.dirty = false; savePrefs();
      setSync('local');
    } catch (e) {
      setSync(navigator.onLine ? 'error' : 'offline', e.message);
      if (manual) console.warn('Sync failed', e);
    } finally {
      syncing = false;
      if (syncAgain) { syncAgain = false; setTimeout(() => sync(), 200); }
    }
    return ok;
  }
  function queueSync() { if (!syncConfigured()) return; clearTimeout(syncTimer); syncTimer = setTimeout(() => sync(), 1500); }

  /* ---------- events ---------- */
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el || el.disabled) return;
    const fn = ACTS[el.dataset.act];
    if (fn) { e.preventDefault(); fn(el); }
  });
  document.addEventListener('submit', (e) => {
    const f = e.target, fn = FORMS[f.dataset.form];
    if (!fn) return;
    e.preventDefault();
    const v = {};
    for (const [k, val] of new FormData(f)) v[k] = val;
    fn(v, e.submitter);
  });
  document.addEventListener('change', (e) => {
    const t = e.target;
    if (t.matches('[data-rerender]') && t.form && RERENDER[t.form.dataset.form]) {
      const v = {}; for (const [k, val] of new FormData(t.form)) v[k] = val;
      RERENDER[t.form.dataset.form](v);
    }
    if (t.id === 'importFile' && t.files[0]) {
      t.files[0].text().then((txt) => {
        const incoming = normalize(JSON.parse(txt));
        db = merge(db, incoming); commit(); toast(`Merged backup · ${live('tx').length} entries`);
      }).catch((err) => toast('Could not read file: ' + err.message));
    }
  });
  document.addEventListener('input', (e) => {
    if (e.target.id === 'histSearch') { ui.histQuery = e.target.value; const l = $('#histList'); if (l) l.innerHTML = historyList(); }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('#sheet').hidden) closeSheet();
    if (e.key === 'Enter' && !e.shiftKey && e.target.matches('.chat-input textarea') && matchMedia('(hover: hover)').matches) { e.preventDefault(); e.target.form.requestSubmit(); }
  });
  window.addEventListener('online', () => sync());
  window.addEventListener('offline', () => syncConfigured() && setSync('offline'));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - prefs.lastSync > 10000) sync(); });
  setInterval(() => { if (document.visibilityState === 'visible') sync(); }, 120000);
  window.addEventListener('storage', (e) => { if (e.key === K_DB) { db = normalize(loadJSON(K_DB, null)); render(); } });

  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});

  render();
  checkBudgets();
  checkDues();
  sync();
})();
