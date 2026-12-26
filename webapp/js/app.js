import { CATEGORIES, EXPENSE_CATEGORIES, INCOME_CATEGORIES, localDate, monthKey, shiftMonth, money, summarize, inMonth, spending, filterTransactions, toCSV } from './model.js';
import { api, session } from './api.js';
import { icon } from './icons.js';

// Shortcut to grab an HTML element by selector
const $ = selector => document.querySelector(selector);

// Escape text before inserting into HTML
function escape(text) {
  return String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// App state: holds current user, active page, filters, and data loaded from SQLite
const state = {
  user: null,
  authMode: 'login',
  month: monthKey(),
  route: 'overview',
  chartMonths: 6,
  recentType: 'all',
  query: '',
  type: 'all',
  category: 'all',
  page: 1,
  goalFilter: 'all',
  activityQuery: '',
  transactions: [],
  budgets: Object.fromEntries(EXPENSE_CATEGORIES.map(c => [c, 0])),
  goals: [],
  admin: { users: [], activity: [], report: { perUser: [], overall: {} } }
};

const PAGE_SIZE = 8;
const pages = {
  overview: ['Overview', 'THE BIG PICTURE', 'Your money, at a glance.', 'A little clarity for your everyday financial decisions.'],
  transactions: ['Transactions', 'THE EVERYDAY DETAILS', 'Every little thing adds up.', 'Track your income and expenses.'],
  budgets: ['Budgets', 'MAKE A LITTLE ROOM', 'A plan for your priorities.', 'Monthly spending limits saved to MongoDB.'],
  goals: ['Goals', 'LOOKING AHEAD', 'Targets worth working toward.', 'Set saving goals and spending limits.'],
  reports: ['Reports', 'SEE THE PATTERNS', 'The story behind your spending.', 'Six-month summary and printable monthly report.'],
  settings: ['Settings', 'ACCOUNT', 'Your workspace, your way.', 'Update your profile, password, or download a backup.'],
  'admin-overview': ['Admin Overview', 'ADMINISTRATION', 'Platform overview.', 'Monitor registered clients, budgets, and activity.'],
  'admin-users': ['Client Accounts', 'USER MANAGEMENT', 'Registered clients.', 'View and manage client accounts.'],
  'admin-activity': ['Activity Log', 'AUDIT TRAIL', 'System activity.', 'Live log of all actions recorded in MongoDB.'],
  'admin-report': ['System Report', 'ANALYTICS', 'Budget overview across users.', 'Per-user budget allocations and totals.']
};

// Show a small popup message at the bottom of the screen
let toastTimer;
function notify(message, isError = false) {
  clearTimeout(toastTimer);
  $('#toast').innerHTML = icon(isError ? 'help' : 'check') + `<span>${escape(message)}</span>`;
  $('#toast').classList.toggle('error', isError);
  $('#toast').hidden = false;
  toastTimer = setTimeout(() => { $('#toast').hidden = true; }, 4000);
}

// Date and UI helper functions
function monthLabel(month) { return new Date(month + '-01T12:00:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }); }
function dateLabel(date) { return new Date(date + 'T12:00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }); }
function currentTransactions() { return inMonth(state.transactions, state.month); }

function categoryIcon(category, type = 'expense') {
  const cat = CATEGORIES[category] ? category : 'Other';
  return `<span class="category-icon ${cat} ${type === 'income' ? 'income' : ''}">${icon(CATEGORIES[cat].icon)}</span>`;
}

function progressBar(spent, limit) {
  const ratio = limit > 0 ? spent / limit : 0;
  const percent = Math.min(100, ratio * 100);
  const status = spent > limit ? 'over' : ratio >= 0.8 ? 'warning' : '';
  return `<div class="progress ${status}"><span style="width:${percent}%"></span></div>`;
}

// === Load Data from Java Backend ===

async function loadData() {
  if (!state.user) return;
  const email = state.user.email;
  const [txns, budgetRows, goals] = await Promise.all([
    api.getTransactions(email),
    api.getBudgets(email),
    api.getGoals(email)
  ]);

  state.transactions = txns;
  state.goals = goals;
  state.budgets = Object.fromEntries(EXPENSE_CATEGORIES.map(c => [c, 0]));
  for (const row of budgetRows) {
    if (row.category in state.budgets) state.budgets[row.category] = Number(row.budget);
  }

  if (state.user.role === 'Admin') {
    await loadAdminData();
  }
}

async function loadAdminData() {
  const [users, activity, report] = await Promise.all([
    api.getAdminUsers(),
    api.getAdminActivity(),
    api.getAdminFinancialReport()
  ]);
  state.admin = { users, activity, report };
}

// === Page Builders ===

function metricsHtml() {
  const s = summarize(currentTransactions());
  const num = v => `<span class="currency">Rs.</span>${escape(money(v).slice(4))}`;
  return `<section class="metrics">
    <article class="metric featured"><div class="metric-top">Net balance ${icon('wallet')}</div><div class="metric-value">${num(s.balance)}</div><div class="metric-bottom"><span>${monthLabel(state.month)}</span></div></article>
    <article class="metric"><div class="metric-top">Total income ${icon('down')}</div><div class="metric-value">${num(s.income)}</div><div class="metric-bottom"><span>Recorded this month</span></div></article>
    <article class="metric"><div class="metric-top">Total expenses ${icon('arrowUp')}</div><div class="metric-value">${num(s.expense)}</div><div class="metric-bottom"><span>Recorded this month</span></div></article>
    <article class="metric"><div class="metric-top">Savings rate ${icon('leaf')}</div><div class="metric-value">${s.savingsRate === null ? '—' : s.savingsRate.toFixed(1) + '<span class="currency">%</span>'}</div><div class="metric-bottom"><span>Of monthly income</span></div></article>
  </section>`;
}

function cashFlowHtml() {
  const series = Array.from({ length: state.chartMonths }, (_, i) => {
    const m = shiftMonth(state.month, i - state.chartMonths + 1);
    return { month: m, ...summarize(inMonth(state.transactions, m)) };
  });
  const width = 610, left = 51, right = 581;
  const max = Math.max(20000, ...series.flatMap(s => [s.income, s.expense]));
  const ceiling = Math.ceil(max / 20000) * 20000;
  const y = v => 167 - (v / ceiling) * 145;
  const x = i => left + i * ((right - left) / (series.length - 1));
  const path = key => series.map((s, i) => `${i === 0 ? 'M' : 'L'}${x(i)},${y(s[key])}`).join(' ');
  const grid = [0, 0.25, 0.5, 0.75, 1].map(f => {
    const v = ceiling * f;
    return `<line x1="${left}" x2="${right}" y1="${y(v)}" y2="${y(v)}" class="chart-grid"/><text x="${left - 10}" y="${y(v) + 3}" text-anchor="end" class="chart-label">${Math.round(v / 1000)}k</text>`;
  }).join('');
  const labels = series.map((s, i) => `<text x="${x(i)}" y="198" text-anchor="middle" class="chart-label">${new Date(s.month + '-01').toLocaleDateString('en-GB', { month: 'short' })}</text>`).join('');

  return `<section class="panel cash-panel">
    <div class="panel-head">
      <div><h2>Cash flow</h2><p>Income vs expenses over time.</p></div>
      <div class="segmented">${[6, 12].map(n => `<button data-range="${n}" class="${state.chartMonths === n ? 'active' : ''}">${n} months</button>`).join('')}</div>
    </div>
    <div class="chart-legend"><span><i class="legend-dot"></i>Income</span><span><i class="legend-dot expense-dot"></i>Expenses</span></div>
    <div class="cash-chart"><svg viewBox="0 0 ${width} 210">${grid}<path d="${path('income')}" fill="none" stroke="#357051" stroke-width="2.5"/><path d="${path('expense')}" fill="none" stroke="#cba856" stroke-width="2" stroke-dasharray="5 5"/>${labels}</svg></div>
  </section>`;
}

function spendingHtml() {
  const cats = spending(currentTransactions()).filter(c => c.amount > 0).sort((a, b) => b.amount - a.amount);
  const total = summarize(currentTransactions()).expense;
  let start = 0;
  const segments = cats.map(c => {
    const end = start + (c.amount / total) * 100;
    const seg = `${CATEGORIES[c.category].color} ${start}% ${end}%`;
    start = end;
    return seg;
  });
  return `<section class="panel spending-panel">
    <div class="panel-head"><div><h2>Where it went</h2><p>Spending by category.</p></div>${icon('chart')}</div>
    <div class="spending-content">
      <div class="donut-wrap"><div class="donut" style="${segments.length ? `background:conic-gradient(${segments.join(',')})` : ''}"><div class="donut-center"><span>Total spent</span><strong>${money(total)}</strong></div></div></div>
      <div class="spending-legend">${cats.length ? cats.map(c => `<div class="spending-row"><i class="legend-dot" style="background:${CATEGORIES[c.category].color}"></i><span>${CATEGORIES[c.category].label}</span><strong>${money(c.amount)}</strong></div>`).join('') : '<div class="spending-row">No expenses this month.</div>'}</div>
    </div>
  </section>`;
}

function transactionRows(items, showActions = false) {
  return items.map(t => `<tr>
    <td><div class="transaction-name">${categoryIcon(t.category, t.type)}<span>${escape(t.title)}</span></div></td>
    <td class="category-col"><span class="category-tag">${escape(t.category)}</span></td>
    <td class="date-cell">${dateLabel(t.date)}</td>
    ${showActions ? `<td><span class="category-tag">${t.type === 'income' ? 'Income' : 'Expense'}</span></td>` : ''}
    <td class="amount ${t.type === 'income' ? 'positive' : ''}">${t.type === 'income' ? '+' : '−'} ${money(t.amount)}</td>
    ${showActions ? `<td><div class="row-actions"><button class="icon-button" data-edit="${t.id}">${icon('edit')}</button><button class="icon-button delete-button" data-delete="${t.id}">${icon('trash')}</button></div></td>` : ''}
  </tr>`).join('');
}

function overviewPage() {
  const recent = filterTransactions(state.transactions, { month: state.month, type: state.recentType }).slice(0, 5);
  const cats = spending(currentTransactions()).slice(0, 3);
  return metricsHtml() + `<div class="dashboard-grid">
    <div class="dashboard-left">
      ${cashFlowHtml()}
      <section class="panel recent-panel">
        <div class="panel-head"><div><h2>Recent transactions</h2><p>Latest entries this month.</p></div><a href="#transactions" class="text-link">View all ${icon('arrow')}</a></div>
        <div class="recent-tabs">${[['all', 'All'], ['income', 'Income'], ['expense', 'Expenses']].map(([t, l]) => `<button data-recent="${t}" class="${state.recentType === t ? 'active' : ''}">${l}</button>`).join('')}</div>
        ${recent.length ? `<div class="table-wrap"><table><thead><tr><th>Description</th><th>Category</th><th>Date</th><th class="amount">Amount</th></tr></thead><tbody>${transactionRows(recent)}</tbody></table></div>` : '<div class="empty-state"><h3>No transactions yet</h3><p>Click "Add transaction" to get started.</p></div>'}
      </section>
    </div>
    <div class="dashboard-right">
      ${spendingHtml()}
      <section class="panel budget-mini">
        <div class="panel-head"><div><h2>Monthly budgets</h2><p>Top categories.</p></div><a class="text-link" href="#budgets">View all ${icon('arrow')}</a></div>
        <div class="budget-mini-list">${cats.map(c => `<div><div class="budget-line-top"><span>${CATEGORIES[c.category].label}</span><strong>${money(c.amount)} <span>/ ${money(state.budgets[c.category])}</span></strong></div>${progressBar(c.amount, state.budgets[c.category])}</div>`).join('')}</div>
      </section>
    </div>
  </div>`;
}

function transactionsPage() {
  return metricsHtml() + `<section class="panel">
    <div class="section-toolbar">
      <label class="search-field">${icon('search')}<input id="transactionSearch" type="search" placeholder="Search transactions…" value="${escape(state.query)}"></label>
      <div class="filter-group">
        <select id="typeFilter">${[['all', 'All types'], ['income', 'Income'], ['expense', 'Expenses']].map(([v, l]) => `<option value="${v}" ${state.type === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
        <select id="categoryFilter"><option value="all">All categories</option>${Object.entries(CATEGORIES).map(([k, c]) => `<option value="${k}" ${state.category === k ? 'selected' : ''}>${c.label}</option>`).join('')}</select>
        <button class="button secondary" data-export="filtered">${icon('download')}Export CSV</button>
      </div>
    </div>
    <div id="transactionResults"></div>
  </section>`;
}

function renderTransactionTable() {
  const container = $('#transactionResults');
  if (!container) return;
  const items = filterTransactions(state.transactions, { month: state.month, query: state.query, type: state.type, category: state.category });
  const pageCount = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  state.page = Math.min(state.page, pageCount);
  const start = (state.page - 1) * PAGE_SIZE;

  container.innerHTML = `${items.length ? `<div class="table-wrap"><table class="transactions-table"><thead><tr><th>Description</th><th>Category</th><th>Date</th><th>Type</th><th class="amount">Amount</th><th style="text-align:right">Actions</th></tr></thead><tbody>${transactionRows(items.slice(start, start + PAGE_SIZE), true)}</tbody></table></div>` : '<div class="empty-state"><h3>No matching transactions</h3><p>Try a different filter or add a new entry.</p></div>'}
    <div class="table-footer">
      <span>${items.length} transactions · ${monthLabel(state.month)}</span>
      <div class="pagination">
        <button data-page="${state.page - 1}" ${state.page === 1 ? 'disabled' : ''}>Previous</button>
        <span>${state.page} / ${pageCount}</span>
        <button data-page="${state.page + 1}" ${state.page === pageCount ? 'disabled' : ''}>Next</button>
      </div>
    </div>`;
}

function budgetsPage() {
  const spent = summarize(currentTransactions()).expense;
  const total = Object.values(state.budgets).reduce((a, b) => a + b, 0);
  return `<section class="budget-overview">
      <span class="budget-symbol">${icon('wallet')}</span>
      <div><h2>Monthly spending limits</h2><p>Click the edit icon on any category to update its budget.</p></div>
      <div class="budget-total"><strong>${money(spent)} <span style="font-size:14px">/ ${money(total)}</span></strong><span>${monthLabel(state.month)}</span></div>
    </section>
    <div class="budget-grid">${spending(currentTransactions()).map(c => {
      const limit = state.budgets[c.category];
      return `<article class="panel budget-card">
        <div class="budget-card-head">${categoryIcon(c.category)}<h3>${CATEGORIES[c.category].label}</h3><button class="icon-button" data-budget="${c.category}">${icon('edit')}</button></div>
        <div class="budget-card-value">${money(c.amount)}</div>
        <p class="budget-card-sub">of ${money(limit)} budget</p>
        ${progressBar(c.amount, limit)}
        <div class="budget-card-bottom ${c.amount > limit ? 'over' : ''}"><span>${money(Math.abs(limit - c.amount))} ${c.amount > limit ? 'over' : 'left'}</span><span>${limit ? Math.round((c.amount / limit) * 100) + '%' : '0%'}</span></div>
      </article>`;
    }).join('')}</div>`;
}

function goalsPage() {
  const list = state.goalFilter === 'all' ? state.goals : state.goals.filter(g => g.status === state.goalFilter);
  return `<section class="panel" style="padding:20px 22px">
    <div class="panel-head" style="padding:0 0 14px">
      <div><h2>Financial goals</h2><p>Track saving targets and spending limits.</p></div>
      <div class="segmented">${[['all', 'All'], ['active', 'Active'], ['completed', 'Completed'], ['missed', 'Missed']].map(([v, l]) => `<button data-goal-filter="${v}" class="${state.goalFilter === v ? 'active' : ''}">${l}</button>`).join('')}</div>
    </div>
    ${list.length ? `<div class="goal-grid">${list.map(g => `<article class="panel goal-card">
      <div class="goal-card-top"><span class="category-tag">${escape(g.goalType)}</span><span class="status-badge ${escape(g.status)}">${escape(g.status)}</span></div>
      <h3>${escape(g.category || 'Financial Goal')}</h3>
      <div class="goal-amount">${money(g.amount)}</div>
      <div class="goal-meta">Deadline: <strong>${escape(g.deadline)}</strong></div>
      <div class="goal-actions">
        ${g.status !== 'completed' ? `<button class="button secondary" data-goal-status="${g.id}:completed">${icon('check')}Complete</button>` : `<button class="button secondary" data-goal-status="${g.id}:active">Reopen</button>`}
        <button class="button danger-outline" data-goal-delete="${g.id}">${icon('trash')}Delete</button>
      </div>
    </article>`).join('')}</div>` : '<div class="empty-state"><h3>No goals yet</h3><p>Click "Add goal" to set your first target.</p></div>'}
  </section>`;
}

function reportsPage() {
  const rows = Array.from({ length: 6 }, (_, i) => {
    const m = shiftMonth(state.month, -i);
    return { month: m, ...summarize(inMonth(state.transactions, m)) };
  });
  return metricsHtml() + `<section class="panel report-table">
    <div class="section-heading">
      <div><h2>Month by month</h2><p>Six-month financial summary.</p></div>
      <div style="display:flex;gap:8px">
        <button class="button primary" data-html-report>${icon('printer')}Printable Monthly Report</button>
        <button class="button secondary" data-export="month">${icon('download')}Export CSV</button>
      </div>
    </div>
    <div class="table-wrap"><table><thead><tr><th>Month</th><th class="amount">Income</th><th class="amount">Expenses</th><th class="amount">Net balance</th><th class="amount">Savings rate</th></tr></thead><tbody>
      ${rows.map(r => `<tr><td>${monthLabel(r.month)}</td><td class="amount positive">${money(r.income)}</td><td class="amount">${money(r.expense)}</td><td class="amount">${money(r.balance)}</td><td class="amount">${r.savingsRate === null ? '—' : r.savingsRate.toFixed(1) + '%'}</td></tr>`).join('')}
    </tbody></table></div>
  </section>`;
}

function settingsPage() {
  return `<div class="settings-grid">
    <section class="panel settings-panel">
      <h2>Profile</h2>
      <form id="profileForm">
        <label class="field">Full name<input id="profileName" required maxlength="60" value="${escape(state.user.name)}"></label>
        <label class="field">Email address<input readonly value="${escape(state.user.email)}"></label>
        <button class="button primary" type="submit">Save profile</button>
      </form>
      <div class="settings-divider"></div>
      <h3>Change password</h3>
      <form id="passwordForm" style="margin-top:12px">
        <label class="field">Current password<input id="currentPassword" type="password" required></label>
        <label class="field">New password<input id="newPassword" type="password" required minlength="3"></label>
        <button class="button secondary" type="submit">${icon('lock')}Update password</button>
      </form>
    </section>
    <section class="panel settings-panel">
      <h2>Data &amp; Session</h2>
      <p>Download a JSON backup of your data or sign out.</p>
      <div class="data-actions">
        <button class="button secondary" data-backup>${icon('download')}Download JSON backup</button>
        <button class="button danger-outline" data-logout>${icon('logout')}Sign out</button>
      </div>
    </section>
  </div>`;
}

// === Admin Pages ===

function adminOverviewPage() {
  const { users, activity, report } = state.admin;
  const ov = report.overall || {};
  return `<section class="metrics">
      <article class="metric featured"><div class="metric-top">Clients ${icon('users')}</div><div class="metric-value">${users.length}</div></article>
      <article class="metric"><div class="metric-top">Budget entries ${icon('wallet')}</div><div class="metric-value">${ov.totalEntries || 0}</div></article>
      <article class="metric"><div class="metric-top">Total budgeted ${icon('chart')}</div><div class="metric-value">${money(ov.totalAmount || 0)}</div></article>
      <article class="metric"><div class="metric-top">Activity events ${icon('activity')}</div><div class="metric-value">${activity.length}</div></article>
    </section>
    <section class="panel admin-table-panel">
      <div class="panel-head"><div><h2>Recent activity</h2></div><a class="text-link" href="#admin-activity">View all ${icon('arrow')}</a></div>
      <div class="table-wrap"><table><thead><tr><th>User</th><th>Action</th><th>Details</th><th>Time</th></tr></thead><tbody>
        ${activity.slice(0, 8).map(l => `<tr><td>${escape(l.user_email)}</td><td><span class="admin-badge">${escape(l.activity_type)}</span></td><td>${escape(l.activity_details)}</td><td class="date-cell">${escape(l.timestamp)}</td></tr>`).join('')}
      </tbody></table></div>
    </section>`;
}

function adminUsersPage() {
  return `<section class="panel admin-table-panel">
    <div class="panel-head"><div><h2>Registered client accounts</h2></div><span class="admin-badge">${state.admin.users.length} clients</span></div>
    <div class="table-wrap"><table><thead><tr><th>#</th><th>Email</th><th>Name</th><th style="text-align:right">Actions</th></tr></thead><tbody>
      ${state.admin.users.map((u, i) => `<tr><td>${i + 1}</td><td>${escape(u.email)}</td><td>${escape(u.name || '—')}</td><td style="text-align:right"><button class="button danger-outline" data-admin-delete-user="${escape(u.email)}">${icon('trash')}Delete</button></td></tr>`).join('') || '<tr><td colspan="4">No clients found.</td></tr>'}
    </tbody></table></div>
  </section>`;
}

function adminActivityPage() {
  const q = state.activityQuery.trim().toLowerCase();
  const logs = state.admin.activity.filter(l => !q || `${l.user_email} ${l.activity_type} ${l.activity_details}`.toLowerCase().includes(q));
  return `<section class="panel admin-table-panel">
    <div class="section-toolbar">
      <label class="search-field">${icon('search')}<input id="activitySearch" type="search" placeholder="Filter activity…" value="${escape(state.activityQuery)}"></label>
      <button class="button secondary" data-refresh-admin>${icon('arrows')}Refresh</button>
    </div>
    <div class="table-wrap"><table><thead><tr><th>User</th><th>Type</th><th>Details</th><th>Timestamp</th></tr></thead><tbody>
      ${logs.map(l => `<tr><td>${escape(l.user_email)}</td><td><span class="admin-badge">${escape(l.activity_type)}</span></td><td>${escape(l.activity_details)}</td><td class="date-cell">${escape(l.timestamp)}</td></tr>`).join('')}
    </tbody></table></div>
  </section>`;
}

function adminReportPage() {
  const { perUser = [], overall = {} } = state.admin.report;
  const grouped = {};
  for (const row of perUser) (grouped[row.email] ||= []).push(row);
  return `<section class="metrics">
      <article class="metric featured"><div class="metric-top">Users with budgets</div><div class="metric-value">${overall.totalUsers || 0}</div></article>
      <article class="metric"><div class="metric-top">Budget entries</div><div class="metric-value">${overall.totalEntries || 0}</div></article>
      <article class="metric"><div class="metric-top">Total budgeted</div><div class="metric-value">${money(overall.totalAmount || 0)}</div></article>
      <article class="metric"><div class="metric-top">Avg / user</div><div class="metric-value">${money(overall.avgBudget || 0)}</div></article>
    </section>` +
    Object.entries(grouped).map(([email, entries]) => `<section class="panel admin-table-panel" style="margin-bottom:16px">
      <div class="panel-head"><div><h2>${escape(email)}</h2></div></div>
      <div class="table-wrap"><table><thead><tr><th>Category</th><th class="amount">Budget</th></tr></thead><tbody>
        ${entries.map(e => `<tr><td>${escape(e.category)}</td><td class="amount">${money(e.amount)}</td></tr>`).join('')}
      </tbody></table></div>
    </section>`).join('');
}

// === Render Current Page ===

function render() {
  if (!state.user) {
    $('#authScreen').hidden = false;
    $('#appShell').hidden = true;
    return;
  }
  $('#authScreen').hidden = true;
  $('#appShell').hidden = false;

  const isAdmin = state.user.role === 'Admin';
  $('#adminNavSection').hidden = !isAdmin;
  $('#workspaceIcon').textContent = isAdmin ? 'A' : 'P';
  $('#workspaceTitle').textContent = isAdmin ? 'Admin & Personal' : 'Personal workspace';
  $('#breadcrumbWorkspace').textContent = state.route.startsWith('admin-') ? 'Administration' : 'Personal workspace';

  const [label, eyebrow, title, subtitle] = pages[state.route] || pages.overview;
  document.title = label + ' · FinAdvisor';
  $('#breadcrumbPage').textContent = label;
  $('#pageEyebrow').textContent = eyebrow;
  $('#pageTitle').textContent = title;
  $('#pageSubtitle').textContent = subtitle;
  $('#monthPicker').value = state.month;

  const isAdminRoute = state.route.startsWith('admin-');
  $('.month-picker').hidden = state.route === 'settings' || state.route === 'goals' || isAdminRoute;
  $('#addTransaction').hidden = state.route === 'settings' || state.route === 'goals' || isAdminRoute;
  $('#addGoalBtn').hidden = state.route !== 'goals';

  $('#storageStatus').textContent = `Connected to MongoDB · ${state.user.email}`;
  document.querySelectorAll('[data-route]').forEach(a => a.classList.toggle('active', a.dataset.route === state.route));

  const name = state.user.name || state.user.email;
  $('#sidebarName').textContent = name;
  $('#sidebarRole').textContent = state.user.role + ' account';
  $('#sidebarAvatar').textContent = $('#topAvatar').textContent = name.slice(0, 2).toUpperCase();

  const viewMap = {
    overview: overviewPage, transactions: transactionsPage, budgets: budgetsPage,
    goals: goalsPage, reports: reportsPage, settings: settingsPage,
    'admin-overview': adminOverviewPage, 'admin-users': adminUsersPage,
    'admin-activity': adminActivityPage, 'admin-report': adminReportPage
  };
  $('#pageContent').innerHTML = (viewMap[state.route] || overviewPage)();
  renderTransactionTable();
}

function navigate() {
  if (!state.user) return render();
  const route = location.hash.slice(1);
  state.route = pages[route] ? route : (state.user.role === 'Admin' ? 'admin-overview' : 'overview');
  $('#sidebar').classList.remove('open');
  $('#sidebarBackdrop').hidden = true;
  render();
}

// === Modal Helpers ===

function fillCategoryDropdown(selected) {
  const type = $('#transactionForm').elements.type.value;
  const list = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  $('#transactionCategory').innerHTML = list.map(c => `<option value="${c}">${CATEGORIES[c].label}</option>`).join('');
  if (selected && list.includes(selected)) $('#transactionCategory').value = selected;
}

function openTransactionModal(id) {
  const item = id ? state.transactions.find(t => String(t.id) === String(id)) : null;
  $('#transactionForm').reset();
  $('#transactionId').value = item?.id || '';
  $('#transactionForm').elements.type.value = item?.type || 'expense';
  fillCategoryDropdown(item?.category);
  $('#transactionTitle').value = item?.title || '';
  $('#transactionAmount').value = item?.amount ?? '';
  $('#transactionDate').value = item?.date || localDate();
  $('#transactionError').textContent = '';
  $('#transactionDialogTitle').textContent = item ? 'Edit transaction' : 'Add a transaction';
  $('#transactionDialog').showModal();
}

function openBudgetModal(category) {
  $('#budgetCategory').innerHTML = EXPENSE_CATEGORIES.map(c => `<option value="${c}">${CATEGORIES[c].label}</option>`).join('');
  $('#budgetCategory').value = category;
  $('#budgetAmount').value = state.budgets[category];
  $('#budgetError').textContent = '';
  $('#budgetDialog').showModal();
}

function confirmAction(title, message, onConfirm) {
  $('#confirmTitle').textContent = title;
  $('#confirmMessage').textContent = message;
  $('#confirmAction').onclick = async () => {
    await onConfirm();
    $('#confirmDialog').close();
  };
  $('#confirmDialog').showModal();
}

function downloadFile(filename, content, mimeType) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([content], { type: mimeType }));
  link.download = filename;
  link.click();
}

// === Event Listeners ===

document.querySelectorAll('[data-icon]').forEach(el => { el.innerHTML = icon(el.dataset.icon); });
$('#addTransaction').addEventListener('click', () => openTransactionModal());
$('#addGoalBtn').addEventListener('click', () => { $('#goalForm').reset(); $('#goalDialog').showModal(); });
$('#logoutButton').addEventListener('click', () => { session.clear(); state.user = null; location.hash = ''; render(); });
$('#monthPicker').addEventListener('change', e => { state.month = e.target.value; state.page = 1; render(); });
$('#transactionForm').addEventListener('change', e => { if (e.target.name === 'type') fillCategoryDropdown(); });
$('#budgetCategory').addEventListener('change', () => { $('#budgetAmount').value = state.budgets[$('#budgetCategory').value]; });
$('#printReportBtn').addEventListener('click', () => $('#reportFrame').contentWindow?.print());
$('#menuButton').addEventListener('click', () => { $('#sidebar').classList.toggle('open'); $('#sidebarBackdrop').hidden = !$('#sidebar').classList.contains('open'); });
$('#sidebarBackdrop').addEventListener('click', () => { $('#sidebar').classList.remove('open'); $('#sidebarBackdrop').hidden = true; });
window.addEventListener('hashchange', navigate);

// Login / Register Submit
$('#authForm').addEventListener('submit', async e => {
  e.preventDefault();
  $('#authError').textContent = '';
  try {
    const email = $('#authEmail').value.trim();
    const password = $('#authPassword').value;
    const name = $('#authName').value.trim();
    const user = state.authMode === 'register' ? await api.register(email, password, name) : await api.login(email, password);
    session.set(user);
    state.user = user;
    await loadData();
    location.hash = user.role === 'Admin' ? '#admin-overview' : '#overview';
    navigate();
    notify('Welcome, ' + (user.name || user.email));
  } catch (err) {
    $('#authError').textContent = err.message;
  }
});

// Save Transaction Submit
$('#transactionForm').addEventListener('submit', async e => {
  e.preventDefault();
  try {
    const id = $('#transactionId').value;
    const item = {
      title: $('#transactionTitle').value.trim(),
      type: $('#transactionForm').elements.type.value,
      category: $('#transactionCategory').value,
      amount: Number($('#transactionAmount').value),
      date: $('#transactionDate').value
    };
    if (id) await api.updateTransaction(state.user.email, id, item);
    else await api.addTransaction(state.user.email, item);
    await loadData();
    state.month = item.date.slice(0, 7);
    render();
    $('#transactionDialog').close();
    notify('Transaction saved.');
  } catch (err) { $('#transactionError').textContent = err.message; }
});

// Save Budget Submit
$('#budgetForm').addEventListener('submit', async e => {
  e.preventDefault();
  try {
    await api.setBudget(state.user.email, $('#budgetCategory').value, Number($('#budgetAmount').value));
    await loadData();
    render();
    $('#budgetDialog').close();
    notify('Budget saved.');
  } catch (err) { $('#budgetError').textContent = err.message; }
});

// Save Goal Submit
$('#goalForm').addEventListener('submit', async e => {
  e.preventDefault();
  try {
    await api.addGoal(state.user.email, {
      goal_type: $('#goalType').value,
      category: $('#goalCategory').value.trim(),
      amount: Number($('#goalAmount').value),
      deadline: $('#goalDeadline').value
    });
    await loadData();
    render();
    $('#goalDialog').close();
    notify('Goal added.');
  } catch (err) { $('#goalError').textContent = err.message; }
});

// Admin Delete Client Submit
$('#deleteUserForm').addEventListener('submit', async e => {
  e.preventDefault();
  try {
    await api.deleteAdminUser(state.user.email, $('#deleteAdminPassword').value, $('#deleteClientEmail').value);
    await loadAdminData();
    render();
    $('#deleteUserDialog').close();
    notify('Client deleted.');
  } catch (err) { $('#deleteUserError').textContent = err.message; }
});

// Profile & Password Forms (rendered dynamically inside Settings)
document.addEventListener('submit', async e => {
  if (e.target.id === 'profileForm') {
    e.preventDefault();
    try {
      const updated = await api.updateProfile({ email: state.user.email, name: $('#profileName').value.trim() });
      state.user = updated;
      session.set(updated);
      render();
      notify('Profile updated.');
    } catch (err) { notify(err.message, true); }
  }
  if (e.target.id === 'passwordForm') {
    e.preventDefault();
    try {
      const cur = $('#currentPassword').value, next = $('#newPassword').value;
      if (state.user.role === 'Admin') await api.changeAdminPassword(state.user.email, cur, next);
      else await api.updateProfile({ email: state.user.email, currentPassword: cur, newPassword: next });
      e.target.reset();
      notify('Password updated.');
    } catch (err) { notify(err.message, true); }
  }
});

// Search & Filter Inputs
document.addEventListener('input', e => {
  if (e.target.id === 'transactionSearch') { state.query = e.target.value; state.page = 1; renderTransactionTable(); }
  if (e.target.id === 'activitySearch') { state.activityQuery = e.target.value; render(); }
});
document.addEventListener('change', e => {
  if (e.target.id === 'typeFilter') { state.type = e.target.value; state.page = 1; renderTransactionTable(); }
  if (e.target.id === 'categoryFilter') { state.category = e.target.value; state.page = 1; renderTransactionTable(); }
});

// Button Click Handler (delegated)
document.addEventListener('click', async e => {
  const btn = e.target.closest('button');
  if (!btn) return;

  if (btn.id === 'authToggleMode') {
    state.authMode = state.authMode === 'login' ? 'register' : 'login';
    const reg = state.authMode === 'register';
    $('#authEyebrow').textContent = reg ? 'GET STARTED' : 'WELCOME BACK';
    $('#authTitle').textContent = reg ? 'Create your account' : 'Sign in to your workspace';
    $('#authSubmitBtn').textContent = reg ? 'Create account' : 'Sign in';
    $('#authNameWrap').hidden = !reg;
    $('#authSwitchText').innerHTML = reg
      ? 'Already have an account? <button type="button" class="text-link inline-link" id="authToggleMode">Sign in</button>'
      : 'New here? <button type="button" class="text-link inline-link" id="authToggleMode">Create an account</button>';
  } else if (btn.dataset.fillEmail) {
    $('#authEmail').value = btn.dataset.fillEmail;
    $('#authPassword').value = btn.dataset.fillPass;
  } else if (btn.hasAttribute('data-close-dialog')) {
    btn.closest('dialog').close();
  } else if (btn.hasAttribute('data-logout')) {
    session.clear(); state.user = null; location.hash = ''; render();
  } else if (btn.dataset.range) {
    state.chartMonths = Number(btn.dataset.range); render();
  } else if (btn.dataset.recent) {
    state.recentType = btn.dataset.recent; render();
  } else if (btn.dataset.page) {
    state.page = Number(btn.dataset.page); renderTransactionTable();
  } else if (btn.dataset.edit) {
    openTransactionModal(btn.dataset.edit);
  } else if (btn.dataset.delete) {
    confirmAction('Delete transaction?', 'This will permanently remove the transaction from MongoDB.', async () => {
      await api.deleteTransaction(state.user.email, btn.dataset.delete);
      await loadData(); render(); notify('Transaction deleted.');
    });
  } else if (btn.dataset.budget) {
    openBudgetModal(btn.dataset.budget);
  } else if (btn.dataset.goalFilter) {
    state.goalFilter = btn.dataset.goalFilter; render();
  } else if (btn.dataset.goalStatus) {
    const [id, status] = btn.dataset.goalStatus.split(':');
    await api.updateGoalStatus(state.user.email, id, status);
    await loadData(); render(); notify('Goal updated.');
  } else if (btn.dataset.goalDelete) {
    confirmAction('Delete goal?', 'This goal will be permanently removed.', async () => {
      await api.deleteGoal(state.user.email, btn.dataset.goalDelete);
      await loadData(); render(); notify('Goal deleted.');
    });
  } else if (btn.hasAttribute('data-html-report')) {
    const [year, month] = state.month.split('-').map(Number);
    $('#reportFrame').srcdoc = await api.getHtmlReport(state.user.email, month, year);
    $('#reportDialogTitle').textContent = 'Financial Report · ' + monthLabel(state.month);
    $('#reportDialog').showModal();
  } else if (btn.dataset.export) {
    const items = filterTransactions(state.transactions, { month: state.month });
    downloadFile(`finadvisor-${state.month}.csv`, toCSV(items), 'text/csv');
  } else if (btn.hasAttribute('data-backup')) {
    downloadFile(`finadvisor-backup-${localDate()}.json`, JSON.stringify({ transactions: state.transactions, budgets: state.budgets, goals: state.goals }, null, 2), 'application/json');
  } else if (btn.dataset.adminDeleteUser) {
    $('#deleteUserForm').reset();
    $('#deleteClientEmail').value = btn.dataset.adminDeleteUser;
    $('#deleteUserDialog').showModal();
  } else if (btn.hasAttribute('data-refresh-admin')) {
    await loadAdminData(); render(); notify('Refreshed.');
  }
});

// Start the app
(async function start() {
  state.user = session.get();
  if (state.user) await loadData().catch(() => {});
  navigate();
})();
