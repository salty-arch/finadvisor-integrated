// FinAdvisor — Basic Frontend (Vanilla JavaScript)
// Talks to the Node.js + MongoDB backend using fetch()

const EXPENSE_CATS = ['Food', 'Transport', 'Bills', 'Shopping', 'Other'];
const INCOME_CATS = ['Salary', 'Freelance', 'Other'];

let user = JSON.parse(localStorage.getItem('finadvisor_user') || 'null');
let isRegister = false;
let currentPage = 'overview';
let selectedMonth = new Date().toISOString().slice(0, 7);

let transactions = [];
let budgets = [];
let goals = [];
let adminUsers = [];
let adminLogs = [];
let adminReport = { perUser: [], overall: {} };

// Helper: call backend API
async function api(url, method = 'GET', body = null) {
  const options = { method, headers: {} };
  if (body) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }
  const res = await fetch(url, options);
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error || 'Request failed');
  return data;
}

function money(n) {
  return 'Rs. ' + Number(n || 0).toLocaleString('en-PK');
}

function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.hidden = false;
  setTimeout(() => { el.hidden = true; }, 3000);
}

// === Auth (Login / Register / Logout) ===

function fillLogin(email, pass) {
  document.getElementById('authEmail').value = email;
  document.getElementById('authPassword').value = pass;
}

document.getElementById('toggleAuthBtn').onclick = () => {
  isRegister = !isRegister;
  document.getElementById('nameGroup').hidden = !isRegister;
  document.getElementById('authTitle').textContent = isRegister ? 'Create a new account' : 'Sign in to your account';
  document.getElementById('authSubmit').textContent = isRegister ? 'Register' : 'Sign In';
  document.getElementById('authSwitchLabel').textContent = isRegister ? 'Already have an account?' : 'New here?';
  document.getElementById('toggleAuthBtn').textContent = isRegister ? 'Sign In' : 'Create Account';
  document.getElementById('authError').textContent = '';
};

document.getElementById('authForm').onsubmit = async e => {
  e.preventDefault();
  document.getElementById('authError').textContent = '';
  try {
    const email = document.getElementById('authEmail').value.trim();
    const password = document.getElementById('authPassword').value;
    const name = document.getElementById('authName').value.trim();

    user = isRegister
      ? await api('/api/register', 'POST', { email, password, name })
      : await api('/api/login', 'POST', { email, password });

    localStorage.setItem('finadvisor_user', JSON.stringify(user));
    currentPage = user.role === 'Admin' ? 'admin-users' : 'overview';
    await loadAllData();
    renderApp();
  } catch (err) {
    document.getElementById('authError').textContent = err.message;
  }
};

function logout() {
  localStorage.removeItem('finadvisor_user');
  user = null;
  renderApp();
}

// === Load Data from Node.js + MongoDB ===

async function loadAllData() {
  if (!user) return;
  const q = '?email=' + encodeURIComponent(user.email);
  [transactions, budgets, goals] = await Promise.all([
    api('/api/transactions' + q),
    api('/api/budgets' + q),
    api('/api/goals' + q)
  ]);

  if (user.role === 'Admin') {
    [adminUsers, adminLogs, adminReport] = await Promise.all([
      api('/api/admin/users'),
      api('/api/admin/activity'),
      api('/api/admin/financial-report')
    ]);
  }
}

function monthTransactions() {
  return transactions.filter(t => t.date.startsWith(selectedMonth));
}

function getTotals(list) {
  let income = 0, expense = 0;
  for (const t of list) {
    if (t.type === 'income') income += Number(t.amount);
    else expense += Number(t.amount);
  }
  return { income, expense, balance: income - expense };
}

// === Navigation & Main Render ===

function switchPage(page) {
  currentPage = page;
  renderApp();
}

function renderApp() {
  document.getElementById('authScreen').hidden = !!user;
  document.getElementById('appScreen').hidden = !user;
  if (!user) return;

  document.getElementById('userLabel').textContent = `${user.name} (${user.role})`;
  document.getElementById('monthPicker').value = selectedMonth;

  const tabs = [
    ['overview', 'Overview'],
    ['transactions', 'Transactions'],
    ['budgets', 'Budgets'],
    ['goals', 'Goals'],
    ['reports', 'Reports'],
    ['settings', 'Settings']
  ];
  if (user.role === 'Admin') {
    tabs.push(['admin-users', 'Admin: Users'], ['admin-activity', 'Admin: Logs'], ['admin-report', 'Admin: Report']);
  }

  document.getElementById('navLinks').innerHTML = tabs
    .map(([id, label]) => `<button class="${currentPage === id ? 'active' : ''}" onclick="switchPage('${id}')">${label}</button>`)
    .join('');

  const isAdminPage = currentPage.startsWith('admin-');
  document.getElementById('monthPicker').hidden = currentPage === 'goals' || currentPage === 'settings' || isAdminPage;
  document.getElementById('addTxBtn').hidden = currentPage === 'goals' || currentPage === 'settings' || isAdminPage;
  document.getElementById('addGoalBtn').hidden = currentPage !== 'goals';

  const titles = {
    overview: 'Overview', transactions: 'Transactions', budgets: 'Budgets',
    goals: 'Financial Goals', reports: 'Monthly Reports', settings: 'Account Settings',
    'admin-users': 'Admin — Client Accounts', 'admin-activity': 'Admin — Activity Log', 'admin-report': 'Admin — System Report'
  };
  document.getElementById('pageTitle').textContent = titles[currentPage] || 'Overview';

  const content = document.getElementById('content');
  if (currentPage === 'overview') content.innerHTML = renderOverview();
  else if (currentPage === 'transactions') content.innerHTML = renderTransactions();
  else if (currentPage === 'budgets') content.innerHTML = renderBudgets();
  else if (currentPage === 'goals') content.innerHTML = renderGoals();
  else if (currentPage === 'reports') content.innerHTML = renderReports();
  else if (currentPage === 'settings') content.innerHTML = renderSettings();
  else if (currentPage === 'admin-users') content.innerHTML = renderAdminUsers();
  else if (currentPage === 'admin-activity') content.innerHTML = renderAdminLogs();
  else if (currentPage === 'admin-report') content.innerHTML = renderAdminReport();
}

// === Pages ===

function renderOverview() {
  const list = monthTransactions();
  const t = getTotals(list);
  const rows = list.slice(0, 6).map(x => `
    <tr>
      <td>${x.title}</td>
      <td><span class="badge">${x.category}</span></td>
      <td>${x.date}</td>
      <td class="right ${x.type === 'income' ? 'positive' : 'negative'}">${x.type === 'income' ? '+' : '-'} ${money(x.amount)}</td>
    </tr>`).join('');

  return `
    <div class="grid">
      <div class="card"><div class="muted">Net Balance</div><div class="stat-value">${money(t.balance)}</div></div>
      <div class="card"><div class="muted">Total Income</div><div class="stat-value positive">${money(t.income)}</div></div>
      <div class="card"><div class="muted">Total Expenses</div><div class="stat-value negative">${money(t.expense)}</div></div>
      <div class="card"><div class="muted">Transactions</div><div class="stat-value">${list.length}</div></div>
    </div>
    <div class="card">
      <h3>Recent Transactions (${selectedMonth})</h3>
      ${list.length ? `<table><thead><tr><th>Description</th><th>Category</th><th>Date</th><th class="right">Amount</th></tr></thead><tbody>${rows}</tbody></table>` : '<p class="muted">No transactions recorded for this month yet.</p>'}
    </div>`;
}

function renderTransactions() {
  const search = (document.getElementById('txSearch')?.value || '').toLowerCase();
  const typeFilter = document.getElementById('txTypeFilter')?.value || 'all';
  const list = monthTransactions().filter(t =>
    (typeFilter === 'all' || t.type === typeFilter) &&
    (!search || t.title.toLowerCase().includes(search) || t.category.toLowerCase().includes(search))
  );

  const rows = list.map(t => `
    <tr>
      <td>${t.title}</td>
      <td><span class="badge">${t.category}</span></td>
      <td>${t.type}</td>
      <td>${t.date}</td>
      <td class="right ${t.type === 'income' ? 'positive' : 'negative'}">${t.type === 'income' ? '+' : '-'} ${money(t.amount)}</td>
      <td class="right">
        <button class="btn small" onclick="openTxModal('${t.id}')">Edit</button>
        <button class="btn small danger" onclick="deleteTx('${t.id}')">Delete</button>
      </td>
    </tr>`).join('');

  return `
    <div class="card">
      <div class="toolbar">
        <input id="txSearch" placeholder="Search..." value="${search}" oninput="renderApp()">
        <select id="txTypeFilter" onchange="renderApp()">
          <option value="all" ${typeFilter === 'all' ? 'selected' : ''}>All Types</option>
          <option value="income" ${typeFilter === 'income' ? 'selected' : ''}>Income</option>
          <option value="expense" ${typeFilter === 'expense' ? 'selected' : ''}>Expense</option>
        </select>
        <button class="btn" onclick="exportCSV()">Export CSV</button>
      </div>
      ${list.length ? `<table><thead><tr><th>Description</th><th>Category</th><th>Type</th><th>Date</th><th class="right">Amount</th><th class="right">Actions</th></tr></thead><tbody>${rows}</tbody></table>` : '<p class="muted">No matching transactions.</p>'}
    </div>`;
}

function renderBudgets() {
  const list = monthTransactions();
  const budgetMap = {};
  for (const b of budgets) budgetMap[b.category] = Number(b.budget);

  const cards = EXPENSE_CATS.map(cat => {
    const spent = list.filter(t => t.type === 'expense' && t.category === cat).reduce((s, t) => s + Number(t.amount), 0);
    const limit = budgetMap[cat] || 0;
    const pct = limit > 0 ? Math.min(100, (spent / limit) * 100) : 0;
    return `
      <div class="card">
        <div class="page-top" style="margin-bottom:6px">
          <strong>${cat}</strong>
          <button class="btn small" onclick="openBudgetModal('${cat}', ${limit})">Edit</button>
        </div>
        <div><strong>${money(spent)}</strong> <span class="muted">/ ${money(limit)}</span></div>
        <div class="bar ${spent > limit ? 'over' : ''}"><span style="width:${pct}%"></span></div>
        <div class="muted">${spent > limit ? money(spent - limit) + ' over budget' : money(limit - spent) + ' remaining'}</div>
      </div>`;
  }).join('');

  return `<div class="grid">${cards}</div>`;
}

function renderGoals() {
  const cards = goals.map(g => `
    <div class="card">
      <div class="page-top" style="margin-bottom:6px">
        <span class="badge">${g.goalType}</span>
        <span class="badge">${g.status}</span>
      </div>
      <h3 style="margin:6px 0">${g.category || 'Financial Goal'}</h3>
      <div class="stat-value">${money(g.amount)}</div>
      <p class="muted">Deadline: ${g.deadline}</p>
      <div style="display:flex;gap:8px;margin-top:10px">
        <button class="btn small" onclick="toggleGoal('${g.id}', '${g.status === 'completed' ? 'active' : 'completed'}')">${g.status === 'completed' ? 'Reopen' : 'Mark Complete'}</button>
        <button class="btn small danger" onclick="deleteGoal('${g.id}')">Delete</button>
      </div>
    </div>`).join('');

  return goals.length ? `<div class="grid">${cards}</div>` : '<div class="card"><p class="muted">No goals yet. Click "+ Add Goal" to create one.</p></div>';
}

function renderReports() {
  const t = getTotals(monthTransactions());
  return `
    <div class="card">
      <h3>Monthly Summary (${selectedMonth})</h3>
      <p>Income: <strong class="positive">${money(t.income)}</strong> &nbsp;|&nbsp; Expenses: <strong class="negative">${money(t.expense)}</strong> &nbsp;|&nbsp; Net: <strong>${money(t.balance)}</strong></p>
      <div style="display:flex;gap:10px;margin-top:12px">
        <button class="btn primary" onclick="openHtmlReport()">View Printable Report</button>
        <button class="btn" onclick="exportCSV()">Download CSV</button>
      </div>
    </div>`;
}

function renderSettings() {
  return `
    <div class="grid">
      <div class="card">
        <h3>Update Profile</h3>
        <form onsubmit="saveProfile(event)">
          <div class="field"><label>Full Name</label><input id="setName" value="${user.name}" required></div>
          <div class="field"><label>Email</label><input value="${user.email}" readonly></div>
          <button class="btn primary" type="submit">Save Name</button>
        </form>
      </div>
      <div class="card">
        <h3>Change Password</h3>
        <form onsubmit="savePassword(event)">
          <div class="field"><label>Current Password</label><input id="curPass" type="password" required></div>
          <div class="field"><label>New Password</label><input id="newPass" type="password" minlength="3" required></div>
          <button class="btn primary" type="submit">Update Password</button>
        </form>
      </div>
    </div>`;
}

function renderAdminUsers() {
  const rows = adminUsers.map((u, i) => `
    <tr>
      <td>${i + 1}</td>
      <td>${u.email}</td>
      <td>${u.name || '-'}</td>
      <td class="right"><button class="btn small danger" onclick="deleteClient('${u.email}')">Delete</button></td>
    </tr>`).join('');
  return `<div class="card"><h3>Registered Clients (${adminUsers.length})</h3><table><thead><tr><th>#</th><th>Email</th><th>Name</th><th class="right">Action</th></tr></thead><tbody>${rows || '<tr><td colspan="4">No clients</td></tr>'}</tbody></table></div>`;
}

function renderAdminLogs() {
  const rows = adminLogs.slice(0, 50).map(l => `
    <tr><td>${l.user_email}</td><td><span class="badge">${l.activity_type}</span></td><td>${l.activity_details}</td><td>${l.timestamp}</td></tr>`).join('');
  return `<div class="card"><h3>Recent Activity Log</h3><table><thead><tr><th>User</th><th>Action</th><th>Details</th><th>Time</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

function renderAdminReport() {
  const o = adminReport.overall || {};
  const rows = (adminReport.perUser || []).map(r => `<tr><td>${r.email}</td><td>${r.category}</td><td class="right">${money(r.amount)}</td></tr>`).join('');
  return `
    <div class="grid">
      <div class="card"><div class="muted">Users with Budgets</div><div class="stat-value">${o.totalUsers || 0}</div></div>
      <div class="card"><div class="muted">Budget Entries</div><div class="stat-value">${o.totalEntries || 0}</div></div>
      <div class="card"><div class="muted">Total Budgeted</div><div class="stat-value">${money(o.totalAmount)}</div></div>
    </div>
    <div class="card"><h3>All User Budgets</h3><table><thead><tr><th>User</th><th>Category</th><th class="right">Budget</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

// === Actions (Add, Edit, Delete) ===

function updateCategoryOptions(selected) {
  const type = document.getElementById('txType').value;
  const list = type === 'income' ? INCOME_CATS : EXPENSE_CATS;
  const sel = document.getElementById('txCategory');
  sel.innerHTML = list.map(c => `<option>${c}</option>`).join('');
  if (selected && list.includes(selected)) sel.value = selected;
}

function openTxModal(id = '') {
  const item = id ? transactions.find(t => t.id === id) : null;
  document.getElementById('txForm').reset();
  document.getElementById('txId').value = item ? item.id : '';
  document.getElementById('txModalTitle').textContent = item ? 'Edit Transaction' : 'Add Transaction';
  document.getElementById('txType').value = item ? item.type : 'expense';
  updateCategoryOptions(item?.category);
  document.getElementById('txTitle').value = item ? item.title : '';
  document.getElementById('txAmount').value = item ? item.amount : '';
  document.getElementById('txDate').value = item ? item.date : new Date().toISOString().slice(0, 10);
  document.getElementById('txDialog').showModal();
}

document.getElementById('txForm').onsubmit = async e => {
  e.preventDefault();
  const id = document.getElementById('txId').value;
  const item = {
    email: user.email,
    type: document.getElementById('txType').value,
    title: document.getElementById('txTitle').value.trim(),
    amount: Number(document.getElementById('txAmount').value),
    category: document.getElementById('txCategory').value,
    date: document.getElementById('txDate').value
  };
  if (id) await api('/api/transactions/' + id, 'PUT', item);
  else await api('/api/transactions', 'POST', item);
  document.getElementById('txDialog').close();
  await loadAllData();
  renderApp();
  showToast('Transaction saved');
};

async function deleteTx(id) {
  if (!confirm('Delete this transaction?')) return;
  await api(`/api/transactions/${id}?email=${encodeURIComponent(user.email)}`, 'DELETE');
  await loadAllData();
  renderApp();
  showToast('Transaction deleted');
}

function openBudgetModal(cat, amt) {
  document.getElementById('budgetCat').value = cat;
  document.getElementById('budgetAmt').value = amt;
  document.getElementById('budgetDialog').showModal();
}

document.getElementById('budgetForm').onsubmit = async e => {
  e.preventDefault();
  const category = document.getElementById('budgetCat').value;
  const amount = Number(document.getElementById('budgetAmt').value);
  await api('/api/budgets/' + encodeURIComponent(category), 'PUT', { email: user.email, category, amount });
  document.getElementById('budgetDialog').close();
  await loadAllData();
  renderApp();
  showToast('Budget updated');
};

function openGoalModal() {
  document.getElementById('goalForm').reset();
  document.getElementById('goalDialog').showModal();
}

document.getElementById('goalForm').onsubmit = async e => {
  e.preventDefault();
  await api('/api/goals', 'POST', {
    email: user.email,
    goal_type: document.getElementById('goalType').value,
    category: document.getElementById('goalCat').value.trim(),
    amount: Number(document.getElementById('goalAmt').value),
    deadline: document.getElementById('goalDeadline').value
  });
  document.getElementById('goalDialog').close();
  await loadAllData();
  renderApp();
  showToast('Goal added');
};

async function toggleGoal(id, status) {
  await api('/api/goals/' + id, 'PUT', { email: user.email, status });
  await loadAllData();
  renderApp();
}

async function deleteGoal(id) {
  if (!confirm('Delete this goal?')) return;
  await api(`/api/goals/${id}?email=${encodeURIComponent(user.email)}`, 'DELETE');
  await loadAllData();
  renderApp();
}

async function openHtmlReport() {
  const [year, month] = selectedMonth.split('-').map(Number);
  const res = await fetch(`/api/report?email=${encodeURIComponent(user.email)}&month=${month}&year=${year}`);
  document.getElementById('reportFrame').srcdoc = await res.text();
  document.getElementById('reportDialog').showModal();
}

function exportCSV() {
  const rows = [['Date', 'Description', 'Type', 'Category', 'Amount']];
  for (const t of monthTransactions()) rows.push([t.date, t.title, t.type, t.category, t.amount]);
  const csv = rows.map(r => r.join(',')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = `finadvisor-${selectedMonth}.csv`;
  a.click();
}

async function saveProfile(e) {
  e.preventDefault();
  user = await api('/api/profile', 'PUT', { email: user.email, name: document.getElementById('setName').value.trim() });
  localStorage.setItem('finadvisor_user', JSON.stringify(user));
  renderApp();
  showToast('Profile updated');
}

async function savePassword(e) {
  e.preventDefault();
  try {
    const body = { email: user.email, currentPassword: document.getElementById('curPass').value, newPassword: document.getElementById('newPass').value };
    if (user.role === 'Admin') await api('/api/admin/change-password', 'POST', body);
    else await api('/api/profile', 'PUT', body);
    e.target.reset();
    showToast('Password updated');
  } catch (err) {
    alert(err.message);
  }
}

async function deleteClient(clientEmail) {
  const adminPassword = prompt(`Enter your admin password to delete ${clientEmail}:`);
  if (!adminPassword) return;
  try {
    await api('/api/admin/delete-user', 'POST', { adminEmail: user.email, adminPassword, clientEmail });
    await loadAllData();
    renderApp();
    showToast('Client deleted');
  } catch (err) {
    alert(err.message);
  }
}

document.getElementById('monthPicker').onchange = e => {
  selectedMonth = e.target.value;
  renderApp();
};

// Start the app
(async function init() {
  if (user) await loadAllData().catch(() => {});
  renderApp();
})();
