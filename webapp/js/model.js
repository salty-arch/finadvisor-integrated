// Categories and simple math helper functions used by the UI

export const CATEGORIES = {
  Food: { icon: 'food', color: '#216b52', label: 'Food & groceries' },
  Transport: { icon: 'car', color: '#a9be98', label: 'Transport' },
  Bills: { icon: 'home', color: '#ddb75f', label: 'Bills & utilities' },
  Shopping: { icon: 'bag', color: '#98a9bc', label: 'Shopping' },
  Other: { icon: 'grid', color: '#c6bdad', label: 'Other' },
  Salary: { icon: 'briefcase', color: '#216b52', label: 'Salary' },
  Freelance: { icon: 'laptop', color: '#a9be98', label: 'Freelance' }
};

export const EXPENSE_CATEGORIES = ['Food', 'Transport', 'Bills', 'Shopping', 'Other'];
export const INCOME_CATEGORIES = ['Salary', 'Freelance', 'Other'];

// Format a Date object as "YYYY-MM-DD"
export function localDate(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// Get "YYYY-MM" for a date
export function monthKey(date = new Date()) {
  return localDate(date).slice(0, 7);
}

// Move forward or backward by a number of months
export function shiftMonth(month, offset) {
  const [year, num] = month.split('-').map(Number);
  return monthKey(new Date(year, num - 1 + offset, 1));
}

// Format a number as Pakistani Rupees (e.g. "Rs. 12,500")
export function money(value) {
  return 'Rs. ' + Number(value || 0).toLocaleString('en-PK', { maximumFractionDigits: 2 });
}

// Calculate total income, total expense, net balance, and savings rate
export function summarize(transactions) {
  let income = 0;
  let expense = 0;
  for (const t of transactions) {
    if (t.type === 'income') income += Number(t.amount);
    else expense += Number(t.amount);
  }
  const balance = income - expense;
  const savingsRate = income > 0 ? (balance / income) * 100 : null;
  return { income, expense, balance, savingsRate };
}

// Return only transactions belonging to a given "YYYY-MM" month
export function inMonth(transactions, month) {
  return transactions.filter(t => t.date.startsWith(month));
}

// Calculate total spending per expense category
export function spending(transactions) {
  return EXPENSE_CATEGORIES.map(category => {
    const amount = transactions
      .filter(t => t.type === 'expense' && t.category === category)
      .reduce((sum, t) => sum + Number(t.amount), 0);
    return { category, amount };
  });
}

// Filter transactions by month, search text, type, and category
export function filterTransactions(items, { month, query = '', type = 'all', category = 'all' }) {
  const term = query.trim().toLowerCase();
  return items
    .filter(t => {
      if (month && !t.date.startsWith(month)) return false;
      if (type !== 'all' && t.type !== type) return false;
      if (category !== 'all' && t.category !== category) return false;
      if (term && !`${t.title} ${t.category}`.toLowerCase().includes(term)) return false;
      return true;
    })
    .sort((a, b) => b.date.localeCompare(a.date));
}

// Convert transactions array into a downloadable CSV string
export function toCSV(items) {
  const header = 'Date,Description,Type,Category,Amount (PKR)';
  const rows = items.map(t =>
    `"${t.date}","${String(t.title).replaceAll('"', '""')}","${t.type}","${t.category}","${Number(t.amount).toFixed(2)}"`
  );
  return header + '\r\n' + rows.join('\r\n');
}
