// Connects to MongoDB and seeds existing data from seed-data.json on first run

import { MongoClient } from 'mongodb';
import { readFileSync, existsSync } from 'node:fs';

const uri = process.env.MONGODB_URI || process.env.MONGO_URL || process.env.MONGO_PUBLIC_URL || 'mongodb://localhost:27017';
const dbName = process.env.MONGODB_DB || 'finadvisor';

let db;

export async function connectDB() {
  if (db) return db;
  const client = new MongoClient(uri);
  await client.connect();
  db = client.db(dbName);

  await db.collection('users').createIndex({ email: 1 }, { unique: true });
  console.log('Connected to MongoDB database:', dbName);

  // If MongoDB is empty, import all existing data from seed-data.json
  const userCount = await db.collection('users').countDocuments();
  if (userCount === 0) {
    await seedInitialData();
  }
  return db;
}

export function col(name) {
  return db.collection(name);
}

export async function logActivity(userEmail, activityType, details = '') {
  try {
    const timestamp = new Date().toISOString().replace('T', ' ').slice(0, 19);
    await col('activity_log').insertOne({
      user_email: userEmail,
      activity_type: activityType,
      activity_details: details,
      timestamp
    });
  } catch (err) {
    console.log('Activity log failed:', err.message);
  }
}

async function seedInitialData() {
  if (existsSync('seed-data.json')) {
    const seed = JSON.parse(readFileSync('seed-data.json', 'utf8'));

    if (seed.users?.length) {
      await col('users').insertMany(seed.users.map(u => ({
        email: u.email,
        password: u.password,
        role: u.role,
        name: u.name || u.email.split('@')[0]
      })));
    }
    if (seed.amount?.length) {
      await col('transactions').insertMany(seed.amount.map(t => ({
        user_email: t.user_email,
        type: t.type,
        amount: Number(t.amount),
        date: t.date,
        title: t.title || null,
        category: t.category || null
      })));
    }
    if (seed.budget?.length) {
      await col('budgets').insertMany(seed.budget.map(b => ({
        user_email: b.user_email,
        budget_category: b.budget_category,
        amount: Number(b.amount),
        remaining_budget: Number(b.remaining_budget ?? b.amount)
      })));
    }
    if (seed.goals?.length) {
      await col('goals').insertMany(seed.goals.map(g => ({
        user_email: g.user_email,
        goal_type: g.goal_type,
        category: g.category || null,
        amount: Number(g.amount),
        deadline: g.deadline,
        status: g.status || 'active'
      })));
    }
    if (seed.activity_log?.length) {
      await col('activity_log').insertMany(seed.activity_log.map(a => ({
        user_email: a.user_email,
        activity_type: a.activity_type,
        activity_details: a.activity_details || '',
        timestamp: a.timestamp
      })));
    }
    console.log(`Seeded MongoDB from seed-data.json (${seed.users?.length || 0} users, ${seed.amount?.length || 0} transactions).`);
  } else {
    await col('users').insertMany([
      { email: 'admin@gmail.com', password: 'mjk', role: 'Admin', name: 'System Admin' },
      { email: 'salman@gmail.com', password: 'mkk', role: 'Client', name: 'Salman' }
    ]);
    console.log('Seeded default Admin and Client accounts.');
  }
}
