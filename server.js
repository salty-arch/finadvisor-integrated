// FinAdvisor Node.js + Express + MongoDB Backend Server

import express from 'express';
import { ObjectId } from 'mongodb';
import { connectDB, col, logActivity } from './db.js';

const app = express();
const PORT = Number(process.env.PORT) || 7000;

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static('webapp'));

const EXPENSE_CATS = ['Food', 'Transport', 'Bills', 'Shopping', 'Other'];
const INCOME_CATS = ['Salary', 'Freelance', 'Other'];

function defaultName(email, name) {
  if (name && name.trim()) return name.trim();
  const local = (email || 'User').split('@')[0];
  return local.charAt(0).toUpperCase() + local.slice(1);
}

function normalizeDate(raw) {
  if (raw && /^\d{4}-\d{2}-\d{2}/.test(String(raw).trim())) {
    return String(raw).trim().slice(0, 10);
  }
  return new Date().toISOString().slice(0, 10);
}

function normalizeCategory(type, rawCat) {
  const valid = type === 'income' ? INCOME_CATS : EXPENSE_CATS;
  if (rawCat) {
    const match = valid.find(c => c.toLowerCase() === String(rawCat).trim().toLowerCase());
    if (match) return match;
  }
  return type === 'income' ? 'Salary' : 'Other';
}

function normalizeTitle(type, rawTitle, category) {
  if (rawTitle && String(rawTitle).trim()) return String(rawTitle).trim();
  return `${category} ${type}`;
}

function escHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// === Auth & Profile ===

app.post('/api/login', async (req, res) => {
  try {
    const email = (req.body.email || '').trim();
    const password = req.body.password || '';
    if (!email || !password) return res.status(400).json({ error: 'Email and password required' });

    const user = await col('users').findOne({ email, password });
    if (!user) return res.status(401).json({ error: 'Invalid email or password' });

    await logActivity(email, 'LOGIN', 'User logged in via web');
    res.json({ email, role: user.role, name: defaultName(email, user.name) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/register', async (req, res) => {
  try {
    const email = (req.body.email || '').trim();
    const password = req.body.password || '';
    const name = defaultName(email, req.body.name);
    if (!email || password.length < 3) {
      return res.status(400).json({ error: 'Valid email and password (min 3 chars) required' });
    }

    await col('users').insertOne({ email, password, role: 'Client', name });
    await logActivity(email, 'REGISTER', 'User registered via web');
    res.status(201).json({ email, role: 'Client', name });
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ error: 'Email already registered' });
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/profile', async (req, res) => {
  try {
    const { email, name, currentPassword, newPassword } = req.body;
    if (!email) return res.status(400).json({ error: 'Email is required' });

    const user = await col('users').findOne({ email });
    if (!user) return res.status(404).json({ error: 'User not found' });

    if (newPassword) {
      if (newPassword.length < 3) return res.status(400).json({ error: 'New password must be at least 3 characters' });
      if (currentPassword && currentPassword !== user.password) {
        return res.status(403).json({ error: 'Current password is incorrect' });
      }
      await col('users').updateOne({ email }, { $set: { password: newPassword } });
      await logActivity(email, 'CHANGE_PASSWORD', 'User changed password');
    }

    if (name && name.trim()) {
      await col('users').updateOne({ email }, { $set: { name: name.trim() } });
      await logActivity(email, 'UPDATE_PROFILE', 'Updated profile name to ' + name.trim());
    }

    const updated = await col('users').findOne({ email });
    res.json({ email, role: updated.role, name: defaultName(email, updated.name) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// === Summary ===

app.get('/api/summary', async (req, res) => {
  try {
    const email = req.query.email;
    if (!email) return res.status(400).json({ error: 'email parameter required' });

    const txns = await col('transactions').find({ user_email: email }).toArray();
    const budgets = await col('budgets').find({ user_email: email }).toArray();

    let totalIncome = 0, totalExpense = 0;
    for (const t of txns) {
      if (t.type === 'income') totalIncome += Number(t.amount || 0);
      else totalExpense += Number(t.amount || 0);
    }
    const totalBudget = budgets.reduce((s, b) => s + Number(b.amount || 0), 0);
    const totalRemaining = budgets.reduce((s, b) => s + Number(b.remaining_budget ?? b.amount ?? 0), 0);

    res.json({
      totalIncome,
      totalExpense,
      savings: totalIncome - totalExpense,
      totalBudget,
      totalRemaining,
      totalSpent: Math.max(0, totalBudget - totalRemaining),
      transactionCount: txns.length,
      budgetCount: budgets.length
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// === Transactions ===

app.get('/api/transactions', async (req, res) => {
  try {
    const { email, month, year } = req.query;
    if (!email) return res.status(400).json({ error: 'email parameter required' });

    const prefix = month && year ? `${year}-${String(month).padStart(2, '0')}` : (year || null);
    const docs = await col('transactions').find({ user_email: email }).sort({ date: -1, _id: -1 }).toArray();

    const list = docs
      .map(d => {
        const type = d.type === 'income' ? 'income' : 'expense';
        const category = normalizeCategory(type, d.category);
        return {
          id: d._id.toString(),
          title: normalizeTitle(type, d.title, category),
          category,
          type,
          amount: Number(d.amount || 0),
          date: normalizeDate(d.date)
        };
      })
      .filter(t => !prefix || t.date.startsWith(prefix));

    res.json(list);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/transactions', async (req, res) => {
  try {
    const { email, type, amount, category, title, date } = req.body;
    const num = Number(amount);
    if (!email || !type || !Number.isFinite(num) || num <= 0) {
      return res.status(400).json({ error: 'Valid email, type, and positive amount required' });
    }

    const normType = type.toLowerCase();
    const normCat = normalizeCategory(normType, category);
    const normTitle = normalizeTitle(normType, title, normCat);
    const normDate = normalizeDate(date);

    if (normType === 'expense') {
      await col('budgets').updateMany(
        { user_email: email, budget_category: { $regex: `^${normCat}$`, $options: 'i' } },
        { $inc: { remaining_budget: -num } }
      );
    }

    const doc = { user_email: email, type: normType, amount: num, date: normDate, title: normTitle, category: normCat };
    const result = await col('transactions').insertOne(doc);
    await logActivity(email, 'ADD_TRANSACTION', `Added ${normType} (${normCat}): ${normTitle} — PKR ${num}`);

    res.status(201).json({ id: result.insertedId.toString(), title: normTitle, category: normCat, type: normType, amount: num, date: normDate });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/transactions/:id', async (req, res) => {
  try {
    const { email, type, amount, category, title, date } = req.body;
    const num = Number(amount);
    if (!ObjectId.isValid(req.params.id) || !email || !type || !Number.isFinite(num) || num <= 0) {
      return res.status(400).json({ error: 'Invalid transaction data' });
    }

    const normType = type.toLowerCase();
    const normCat = normalizeCategory(normType, category);
    const normTitle = normalizeTitle(normType, title, normCat);
    const normDate = normalizeDate(date);

    const result = await col('transactions').updateOne(
      { _id: new ObjectId(req.params.id), user_email: email },
      { $set: { type: normType, amount: num, date: normDate, title: normTitle, category: normCat } }
    );
    if (result.matchedCount === 0) return res.status(404).json({ error: 'Transaction not found' });

    await logActivity(email, 'UPDATE_TRANSACTION', `Updated transaction: ${normTitle} — PKR ${num}`);
    res.json({ id: req.params.id, title: normTitle, category: normCat, type: normType, amount: num, date: normDate });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/transactions/:id', async (req, res) => {
  try {
    const email = req.query.email;
    if (!ObjectId.isValid(req.params.id) || !email) return res.status(400).json({ error: 'Invalid id or email' });

    const result = await col('transactions').deleteOne({ _id: new ObjectId(req.params.id), user_email: email });
    if (result.deletedCount === 0) return res.status(404).json({ error: 'Transaction not found' });

    await logActivity(email, 'DELETE_TRANSACTION', `Deleted transaction ${req.params.id}`);
    res.json({ message: 'Transaction deleted' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// === Budgets ===

app.get('/api/budgets', async (req, res) => {
  try {
    const email = req.query.email;
    if (!email) return res.status(400).json({ error: 'email parameter required' });

    const docs = await col('budgets').find({ user_email: email }).sort({ _id: 1 }).toArray();
    const byCat = new Map();
    for (const d of docs) {
      if (!d.budget_category) continue;
      const budget = Number(d.amount || 0);
      const remaining = Number(d.remaining_budget ?? budget);
      byCat.set(d.budget_category, { budget, remaining });
    }

    const list = [...byCat.entries()].map(([category, { budget, remaining }]) => {
      const spent = Math.max(0, budget - remaining);
      return { category, budget, spent, remaining, progress: budget > 0 ? Math.round((spent / budget) * 100) : 0 };
    });
    res.json(list);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

async function upsertBudget(req, res) {
  try {
    const email = req.body.email;
    const category = (req.params.category || req.body.category || '').trim();
    const amount = Number(req.body.amount);
    if (!email || !category || !Number.isFinite(amount) || amount < 0) {
      return res.status(400).json({ error: 'Valid email, category, and non-negative amount required' });
    }

    const existing = await col('budgets').findOne({
      user_email: email,
      budget_category: { $regex: `^${category}$`, $options: 'i' }
    });

    if (existing) {
      await col('budgets').updateOne({ _id: existing._id }, { $set: { budget_category: category, amount, remaining_budget: amount } });
    } else {
      await col('budgets').insertOne({ user_email: email, budget_category: category, amount, remaining_budget: amount });
    }

    await logActivity(email, 'SET_BUDGET', `Set budget for ${category}: PKR ${amount}`);
    res.json({ category, budget: amount, message: 'Budget saved' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

app.post('/api/budgets', upsertBudget);
app.put('/api/budgets/:category', upsertBudget);

// === Goals ===

app.get('/api/goals', async (req, res) => {
  try {
    const { email, status } = req.query;
    if (!email) return res.status(400).json({ error: 'email parameter required' });

    const filter = { user_email: email };
    if (status && status !== 'all') filter.status = status;

    const docs = await col('goals').find(filter).sort({ deadline: 1 }).toArray();
    res.json(docs.map(g => ({
      id: g._id.toString(),
      goalType: g.goal_type,
      category: g.category || null,
      amount: Number(g.amount || 0),
      deadline: g.deadline,
      status: g.status || 'active'
    })));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/goals', async (req, res) => {
  try {
    const { email, goal_type, goalType, category, amount, deadline } = req.body;
    const type = goal_type || goalType;
    const num = Number(amount);
    if (!email || !type || !Number.isFinite(num) || num <= 0 || !deadline) {
      return res.status(400).json({ error: 'email, goal_type, amount, and deadline required' });
    }

    const doc = { user_email: email, goal_type: type, category: category?.trim() || null, amount: num, deadline, status: 'active' };
    const result = await col('goals').insertOne(doc);
    await logActivity(email, 'ADD_GOAL', `Set ${type} goal: PKR ${num} by ${deadline}`);

    res.status(201).json({ id: result.insertedId.toString(), goalType: type, category: doc.category, amount: num, deadline, status: 'active' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/goals/:id', async (req, res) => {
  try {
    const { email, status } = req.body;
    if (!ObjectId.isValid(req.params.id) || !email || !status) return res.status(400).json({ error: 'Invalid request' });

    const result = await col('goals').updateOne({ _id: new ObjectId(req.params.id), user_email: email }, { $set: { status } });
    if (result.matchedCount === 0) return res.status(404).json({ error: 'Goal not found' });

    await logActivity(email, 'UPDATE_GOAL', `Marked goal ${req.params.id} as ${status}`);
    res.json({ message: 'Goal updated' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/goals/:id', async (req, res) => {
  try {
    const email = req.query.email;
    if (!ObjectId.isValid(req.params.id) || !email) return res.status(400).json({ error: 'Invalid request' });

    const result = await col('goals').deleteOne({ _id: new ObjectId(req.params.id), user_email: email });
    if (result.deletedCount === 0) return res.status(404).json({ error: 'Goal not found' });

    await logActivity(email, 'DELETE_GOAL', `Deleted goal ${req.params.id}`);
    res.json({ message: 'Goal deleted' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// === Printable Monthly HTML Report ===

app.get('/api/report', async (req, res) => {
  try {
    const email = req.query.email;
    const month = Number(req.query.month);
    const year = Number(req.query.year);
    if (!email || !month || !year || month < 1 || month > 12) {
      return res.status(400).json({ error: 'Valid email, month, and year required' });
    }

    const prefix = `${year}-${String(month).padStart(2, '0')}`;
    const txns = (await col('transactions').find({ user_email: email }).sort({ date: -1 }).toArray())
      .filter(t => String(t.date || '').startsWith(prefix));
    const budgets = await col('budgets').find({ user_email: email }).toArray();

    let totalIncome = 0, totalExpense = 0;
    for (const t of txns) {
      if (t.type === 'income') totalIncome += Number(t.amount || 0);
      else totalExpense += Number(t.amount || 0);
    }
    const totalBudget = budgets.reduce((s, b) => s + Number(b.amount || 0), 0);
    const savings = totalIncome - totalExpense;
    const util = totalBudget > 0 ? Math.round((totalExpense / totalBudget) * 100) : 0;
    const fmt = n => Number(n).toLocaleString('en-US');

    const rows = txns.slice(0, 100).map(t => {
      const cat = t.category || 'Other';
      const title = t.title || `${cat} ${t.type}`;
      const sign = t.type === 'income' ? '+' : '-';
      return `<tr><td>${escHtml(normalizeDate(t.date))}</td><td>${escHtml(title)}</td><td>${escHtml(cat)}</td><td>${escHtml(t.type)}</td><td style="text-align:right;font-weight:600">${sign} Rs. ${fmt(t.amount)}</td></tr>`;
    }).join('') || '<tr><td colspan="5" style="text-align:center;color:#7d837e">No transactions recorded for this period.</td></tr>';

    const monthName = new Date(year, month - 1, 1).toLocaleDateString('en-US', { month: 'long' });
    const today = new Date().toLocaleDateString('en-US', { month: 'long', day: '2-digit', year: 'numeric' });

    res.type('text/html').send(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Financial Report - ${monthName} ${year}</title><style>
      body{font-family:'DM Sans','Segoe UI',sans-serif;margin:32px;background:#f7f8f4;color:#252f2a;}
      h1{color:#174d3c;margin-bottom:4px;}.sub{color:#7d837e;font-size:13px;margin-bottom:24px;}
      .grid{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;margin-bottom:28px;}
      .card{background:#fff;border:1px solid #e8ebe5;border-radius:10px;padding:16px;}
      .label{font-size:11px;color:#7d837e;text-transform:uppercase;letter-spacing:.8px;}
      .val{font-size:20px;font-weight:700;margin-top:6px;}.pos{color:#205b46;}.neg{color:#b94f43;}
      table{width:100%;border-collapse:collapse;background:#fff;border:1px solid #e8ebe5;border-radius:10px;overflow:hidden;}
      th{background:#174d3c;color:#fff;text-align:left;padding:11px 14px;font-size:12px;}
      td{padding:10px 14px;border-bottom:1px solid #eef0ea;font-size:13px;}
      @media print{body{background:#fff;margin:0;}}
    </style></head><body>
      <h1>FinAdvisor Monthly Report — ${monthName} ${year}</h1>
      <div class="sub">Account: ${escHtml(email)} &middot; Generated on ${today}</div>
      <div class="grid">
        <div class="card"><div class="label">Total Income</div><div class="val pos">Rs. ${fmt(totalIncome)}</div></div>
        <div class="card"><div class="label">Total Expenses</div><div class="val neg">Rs. ${fmt(totalExpense)}</div></div>
        <div class="card"><div class="label">Net Savings</div><div class="val ${savings >= 0 ? 'pos' : 'neg'}">Rs. ${fmt(savings)}</div></div>
        <div class="card"><div class="label">Budget Used</div><div class="val">${util}%</div></div>
      </div>
      <table><thead><tr><th>Date</th><th>Description</th><th>Category</th><th>Type</th><th style="text-align:right">Amount</th></tr></thead><tbody>${rows}</tbody></table>
    </body></html>`);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// === Admin Endpoints ===

app.get('/api/admin/users', async (req, res) => {
  try {
    const users = await col('users').find({ role: 'Client' }).sort({ email: 1 }).toArray();
    res.json(users.map(u => ({ email: u.email, name: u.name || '', role: u.role })));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/admin/delete-user', async (req, res) => {
  try {
    const { adminEmail, adminPassword, clientEmail } = req.body;
    if (!adminEmail || !adminPassword || !clientEmail) {
      return res.status(400).json({ error: 'adminEmail, adminPassword, and clientEmail required' });
    }
    const admin = await col('users').findOne({ email: adminEmail, role: 'Admin' });
    if (!admin) return res.status(404).json({ error: 'Admin account not found' });
    if (admin.password !== adminPassword) return res.status(403).json({ error: 'Invalid admin password' });

    const result = await col('users').deleteOne({ email: clientEmail, role: 'Client' });
    if (result.deletedCount === 0) return res.status(404).json({ error: 'Client not found' });

    await logActivity(adminEmail, 'DELETE_CLIENT', 'Deleted client account: ' + clientEmail);
    res.json({ message: 'Client account deleted' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/admin/activity', async (req, res) => {
  try {
    const logs = await col('activity_log').find().sort({ timestamp: -1, _id: -1 }).limit(200).toArray();
    res.json(logs.map(l => ({
      user_email: l.user_email,
      activity_type: l.activity_type,
      activity_details: l.activity_details || '',
      timestamp: l.timestamp
    })));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/admin/financial-report', async (req, res) => {
  try {
    const budgets = await col('budgets').find().sort({ user_email: 1, budget_category: 1 }).toArray();
    const users = new Set();
    let totalAmount = 0;
    const perUser = budgets.map(b => {
      const amount = Number(b.amount || 0);
      users.add(b.user_email);
      totalAmount += amount;
      return { email: b.user_email, category: b.budget_category, amount };
    });

    res.json({
      perUser,
      overall: {
        totalUsers: users.size,
        totalEntries: budgets.length,
        totalAmount,
        avgBudget: users.size > 0 ? totalAmount / users.size : 0
      }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/admin/change-password', async (req, res) => {
  try {
    const { email, currentPassword, newPassword } = req.body;
    if (!email || !newPassword || newPassword.length < 3) {
      return res.status(400).json({ error: 'email and newPassword (min 3 chars) required' });
    }
    const user = await col('users').findOne({ email });
    if (!user) return res.status(404).json({ error: 'User not found' });
    if (currentPassword && user.password !== currentPassword) {
      return res.status(403).json({ error: 'Current password is incorrect' });
    }
    await col('users').updateOne({ email }, { $set: { password: newPassword } });
    await logActivity(email, 'CHANGE_PASSWORD', 'Password changed');
    res.json({ message: 'Password changed' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// === Start Server ===

connectDB()
  .then(() => {
    app.listen(PORT, () => console.log(`FinAdvisor Node.js Server running at http://localhost:${PORT}`));
  })
  .catch(err => {
    console.error('Failed to connect to MongoDB:', err.message);
    process.exit(1);
  });
