const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: {
    rejectUnauthorized: false
  }
});

async function query(text, params) {
  return pool.query(text, params);
}

async function initDb() {
  await query(`
    CREATE TABLE IF NOT EXISTS members (
      id SERIAL PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      display_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      rank INTEGER NOT NULL DEFAULT 2,
      software_role TEXT NOT NULL DEFAULT 'Mitglied',
      online BOOLEAN NOT NULL DEFAULT false,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS orders (
      id SERIAL PRIMARY KEY,
      type TEXT NOT NULL,
      member_name TEXT NOT NULL,
      license_plate TEXT,
      color TEXT,
      period TEXT,
      reason TEXT,
      fine NUMERIC(12,2),
      image_data TEXT,
      created_by INTEGER REFERENCES members(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS appointments (
      id SERIAL PRIMARY KEY,
      title TEXT NOT NULL,
      date_value DATE NOT NULL,
      time_value TIME,
      location TEXT,
      description TEXT,
      created_by INTEGER REFERENCES members(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS announcements (
      id SERIAL PRIMARY KEY,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      created_by INTEGER REFERENCES members(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS colors (
      id SERIAL PRIMARY KEY,
      category TEXT NOT NULL,
      group_name TEXT NOT NULL,
      primary_color TEXT,
      secondary_color TEXT,
      pearlescent TEXT,
      underbody TEXT,
      effect TEXT,
      info TEXT,
      updated_by INTEGER REFERENCES members(id) ON DELETE SET NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  console.log('Datenbank erfolgreich initialisiert');
}

module.exports = {
  pool,
  query,
  initDb
};
