const { Pool } = require('pg');
const bcrypt = require('bcryptjs');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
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
      rank INTEGER NOT NULL DEFAULT 1 CHECK (rank BETWEEN 1 AND 12),
      software_role TEXT NOT NULL DEFAULT 'Mitglied'
        CHECK (software_role IN ('Mitglied', 'Administrator')),
      online BOOLEAN NOT NULL DEFAULT false,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS orders (
      id SERIAL PRIMARY KEY,
      client_id TEXT UNIQUE,
      type TEXT NOT NULL CHECK (type IN ('Xenon','Stance','Urlaub','Sanktion','Hausverbot')),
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
  `);

  await query(`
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
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS announcements (
      id SERIAL PRIMARY KEY,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      created_by INTEGER REFERENCES members(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS colors (
      id SERIAL PRIMARY KEY,
      category TEXT NOT NULL CHECK (category IN ('Familie','Staatlich','Unternehmen')),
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

  await query(`ALTER TABLE members ADD COLUMN IF NOT EXISTS last_seen TIMESTAMPTZ`);
  await query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS client_id TEXT`);
  await query(`CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_client_id_unique ON orders(client_id) WHERE client_id IS NOT NULL`);
  await query(`CREATE INDEX IF NOT EXISTS idx_members_display_name ON members(display_name);`);
  await query(`ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_type_check`);
  await query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS detail TEXT`);
  await query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS extra_data JSONB NOT NULL DEFAULT '{}'::jsonb`);

  await query(`CREATE INDEX IF NOT EXISTS idx_orders_member_name ON orders(member_name);`);
  await query(`CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at DESC);`);
  await query(`CREATE INDEX IF NOT EXISTS idx_appointments_date ON appointments(date_value);`);
  await query(`CREATE INDEX IF NOT EXISTS idx_announcements_created_at ON announcements(created_at DESC);`);
  await query(`CREATE INDEX IF NOT EXISTS idx_colors_group_name ON colors(group_name);`);

  await query(`
    CREATE TABLE IF NOT EXISTS content_documents (
      id SERIAL PRIMARY KEY,
      slug TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      content JSONB NOT NULL DEFAULT '{}'::jsonb,
      updated_by INTEGER REFERENCES members(id) ON DELETE SET NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS cooperations (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT,
      benefit TEXT,
      warning TEXT,
      voucher TEXT,
      image TEXT,
      updated_by INTEGER REFERENCES members(id) ON DELETE SET NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS event_responses (
      id SERIAL PRIMARY KEY,
      event_type TEXT NOT NULL CHECK (event_type IN ('announcement','appointment')),
      event_id INTEGER NOT NULL,
      member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
      response TEXT NOT NULL CHECK (response IN ('yes','no')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (event_type, event_id, member_id)
    );
  `);

  await query(`CREATE INDEX IF NOT EXISTS idx_event_responses_event ON event_responses(event_type, event_id);`);

  await query(`
    CREATE TABLE IF NOT EXISTS support_tickets (
      id SERIAL PRIMARY KEY,
      subject TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Sonstiges',
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Offen',
      created_by INTEGER REFERENCES members(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS discord_connections (
      id SERIAL PRIMARY KEY,
      member_id INTEGER UNIQUE REFERENCES members(id) ON DELETE CASCADE,
      discord_user_id TEXT UNIQUE NOT NULL,
      username TEXT,
      global_name TEXT,
      avatar TEXT,
      connected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await query(`CREATE INDEX IF NOT EXISTS idx_support_created_at ON support_tickets(created_at DESC);`);
  await query(`
    CREATE TABLE IF NOT EXISTS catalog_entries (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT NOT NULL CHECK (category IN ('Familie','Staatlich','Unternehmen')),
      primary_color TEXT NOT NULL DEFAULT '-',
      secondary_color TEXT NOT NULL DEFAULT '-',
      pearlescent TEXT NOT NULL DEFAULT '-',
      underbody TEXT NOT NULL DEFAULT '-',
      effect TEXT NOT NULL DEFAULT '',
      info TEXT NOT NULL DEFAULT '',
      updated_by INTEGER REFERENCES members(id) ON DELETE SET NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  await query(`
    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value JSONB NOT NULL DEFAULT '{}'::jsonb,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  await query(`INSERT INTO app_settings (key, value) VALUES ('catalog_initialized', 'false'::jsonb) ON CONFLICT (key) DO NOTHING;`);

  await query(`CREATE INDEX IF NOT EXISTS idx_content_slug ON content_documents(slug);`);
  await query(`CREATE INDEX IF NOT EXISTS idx_cooperations_name ON cooperations(name);`);
  await query(`CREATE INDEX IF NOT EXISTS idx_catalog_category ON catalog_entries(category);`);
  await query(`CREATE INDEX IF NOT EXISTS idx_catalog_name ON catalog_entries(name);`);

  const existingAdmin = await query(`SELECT id FROM members WHERE username = 'admin' LIMIT 1`);
  if (existingAdmin.rowCount === 0) {
    const passwordHash = await bcrypt.hash('topgear', 12);
    await query(
      `INSERT INTO members (username, display_name, password_hash, rank, software_role, online)
       VALUES ('admin', 'Administrator', $1, 12, 'Administrator', false)`,
      [passwordHash]
    );
    console.log('Admin wurde erstellt');
    console.log('Benutzername: admin');
    console.log('Passwort: topgear');
  }

  // Zentrale Standard-Dienstordnung
  await query(`
    INSERT INTO content_documents (slug, title, content)
    VALUES (
      'rules',
      'Dienstordnung',
      $1::jsonb
    )
    ON CONFLICT (slug) DO NOTHING
  `, [JSON.stringify({
    intro: 'Diese Dienstordnung regelt das Verhalten sowie die Pflichten und Rechte aller Mitarbeiter von Top Gear Performance. Jeder Mitarbeiter ist verpflichtet, diese Dienstordnung zu kennen und einzuhalten. Verstöße können arbeitsrechtliche Konsequenzen nach sich ziehen.',
    leitbild: 'Top Gear Performance steht für:\n🔧 Hochwertigen Fahrzeugservice\n🤝 Professionellen, freundlichen und respektvollen Umgang mit Kunden\n📋 Saubere und transparente Arbeitsabläufe\n\nUnser Ziel ist es, einer der führenden Tuning- und Performance-Betriebe in Los Santos zu sein. 🏎️💨',
    hierarchie: '12 – Inhaber / Geschäftsführer 👑\nGesamtverantwortung für den Betrieb\n\n11 – Betriebsleiter / Manager 📊\nLeitung des Tagesgeschäfts · Ansprechpartner für Mitarbeiter\n\n10 – Meistermechaniker 🛠️\nFachliche Aufsicht · Ausbildung neuer Mitarbeiter\n\n9 – Mechaniker 🔧\nDurchführung von Reparaturen und Tuning\n\n1–7 – Azubi / Praktikant 📚\nUnterstützung der Mechaniker · Lernen unter Aufsicht',
    anwesenheit: '📡 Dienstbeginn: Einstempeln sowie GPS und Funk aktivieren\nDienstende: Ausstempeln sowie GPS und Funk deaktivieren\nLängere Abwesenheiten sind vorab bei der Leitung zu melden\nWährend des Dienstes besteht Pflicht zur Erreichbarkeit über Funk, GPS oder Telefon',
    auftreten: 'Während des Dienstes ist die vorgeschriebene Arbeitskleidung zu tragen\n🚫 Masken, unrealistische Outfits sowie das Mitführen von Waffen sind im Dienst untersagt',
    kunden: 'Kunden sind stets respektvoll und freundlich zu behandeln\n❌ Abzocke, Betrug oder unrealistisches Verhalten sind streng verboten\nBeschwerden sind ruhig und professionell zu klären',
    arbeitsweise: 'Fahrzeuge dürfen nur mit Zustimmung des Kunden bearbeitet werden\nTuning und Reparaturen sind nachvollziehbar und transparent durchzuführen',
    handbook: 'https://docs.google.com/document/d/1U77FA7cIyNeuDMlUH9W-oi1bo0xpeprtrXLdQLEmx2k/edit?tab=t.0'
  })]);

  // Standard-Kooperationen
  await query(`
    INSERT INTO cooperations (name, description, benefit, warning, voucher, image)
    SELECT $1,$2,$3,$4,$5,$6
    WHERE NOT EXISTS (SELECT 1 FROM cooperations)
  `, [
    'COMISION MOTORS',
    'Wir von Top Gear freuen uns sehr, eine neue Zusammenarbeit mit COMISION MOTORS bekanntzugeben.',
    '15 % Rabatt auf alle Fahrzeuge',
    'Die Rabatte gelten nur mit Dienstkleidung.',
    '',
    'https://media.discordapp.net/attachments/1480732032891093022/1535655895772430459/COMISION_MOTORS.png?ex=6aabf900&is=6aaaa780&hm=03883102d91ca70f834dee62a0ead25b3e153a367ff8502abfb98fbf6a615f15&=&format=webp&quality=lossless'
  ]);
  await query(`
    INSERT INTO cooperations (name, description, benefit, warning, voucher, image)
    SELECT $1,$2,$3,$4,$5,$6
    WHERE NOT EXISTS (SELECT 1 FROM cooperations WHERE name = $1)
  `, [
    'Mister Taxi',
    'Wir von Top Gear freuen uns sehr, eine neue Zusammenarbeit mit dem Mister Taxi bekanntzugeben.',
    '15 % Rabatt auf Arbeitsfahrzeuge',
    'Wichtig: Die Rabatte gelten nur gegen Vorlage eines gültigen Dienstausweises. 🪪',
    'Monatlich 20 Gutscheine (1× pro Person) für eine kostenlose Fahrt. Beim Einsteigen erwähnen, dass ihr Top Gear Mitarbeiter seid, und den Gutschein abgeben.',
    'https://media.discordapp.net/attachments/1480732032891093022/1541489578643300464/cc.png?ex=6aac1a0b&is=6aaac88b&hm=2bb670600e7eb0b5e39faccf6cbdaeae66c368578114dec20643e24c9e740c40&=&format=webp&quality=lossless'
  ]);

  console.log('Datenbank erfolgreich initialisiert');
}

module.exports = { pool, query, initDb };
