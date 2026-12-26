// Talks to the Java backend API using fetch() and stores the logged-in user in localStorage

const SESSION_KEY = 'finadvisor.session.v1';

async function request(url, method = 'GET', data = null) {
  const options = { method, headers: { Accept: 'application/json' } };
  if (data) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(data);
  }
  const res = await fetch(url, options);
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.error || 'Request failed');
  return body;
}

export const session = {
  get: () => JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'),
  set: user => localStorage.setItem(SESSION_KEY, JSON.stringify(user)),
  clear: () => localStorage.removeItem(SESSION_KEY)
};

export const api = {
  login: (email, password) => request('/api/login', 'POST', { email, password }),
  register: (email, password, name) => request('/api/register', 'POST', { email, password, name }),
  updateProfile: data => request('/api/profile', 'PUT', data),

  getTransactions: email => request('/api/transactions?email=' + encodeURIComponent(email)),
  addTransaction: (email, item) => request('/api/transactions', 'POST', { email, ...item }),
  updateTransaction: (email, id, item) => request('/api/transactions/' + id, 'PUT', { email, ...item }),
  deleteTransaction: (email, id) => request(`/api/transactions/${id}?email=${encodeURIComponent(email)}`, 'DELETE'),

  getBudgets: email => request('/api/budgets?email=' + encodeURIComponent(email)),
  setBudget: (email, category, amount) => request('/api/budgets/' + encodeURIComponent(category), 'PUT', { email, category, amount }),

  getGoals: email => request('/api/goals?email=' + encodeURIComponent(email)),
  addGoal: (email, goal) => request('/api/goals', 'POST', { email, ...goal }),
  updateGoalStatus: (email, id, status) => request('/api/goals/' + id, 'PUT', { email, status }),
  deleteGoal: (email, id) => request(`/api/goals/${id}?email=${encodeURIComponent(email)}`, 'DELETE'),

  async getHtmlReport(email, month, year) {
    const res = await fetch(`/api/report?email=${encodeURIComponent(email)}&month=${month}&year=${year}`);
    if (!res.ok) throw new Error('Failed to load report');
    return res.text();
  },

  getAdminUsers: () => request('/api/admin/users'),
  deleteAdminUser: (adminEmail, adminPassword, clientEmail) => request('/api/admin/delete-user', 'POST', { adminEmail, adminPassword, clientEmail }),
  getAdminActivity: () => request('/api/admin/activity'),
  getAdminFinancialReport: () => request('/api/admin/financial-report'),
  changeAdminPassword: (email, currentPassword, newPassword) => request('/api/admin/change-password', 'POST', { email, currentPassword, newPassword })
};
