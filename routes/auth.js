const express = require('express');
const bcrypt = require('bcryptjs');
const { query } = require('../db');
const { signToken, authRequired } = require('../auth');

const router = express.Router();

router.post('/register', async (req, res) => {
  try {
    const { username, display_name, password } = req.body || {};
    if (!username || !display_name || !password) {
      return res.status(400).json({ error: 'Benutzername, Anzeigename und Passwort sind erforderlich' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'Passwort muss mindestens 6 Zeichen haben' });
    }
    const cleanUsername = String(username).trim();
    const cleanName = String(display_name).trim();
    if (!cleanUsername || !cleanName) return res.status(400).json({ error: 'Angaben dürfen nicht leer sein' });

    const existing = await query('SELECT id FROM members WHERE lower(username) = lower($1)', [cleanUsername]);
    if (existing.rowCount > 0) return res.status(409).json({ error: 'Benutzername bereits vergeben' });

    const passwordHash = await bcrypt.hash(password, 12);
    const result = await query(
      `INSERT INTO members (username, display_name, password_hash, rank)
       VALUES ($1, $2, $3, 1)
       RETURNING id, username, display_name, rank, software_role, online, created_at`,
      [cleanUsername, cleanName, passwordHash]
    );
    const user = result.rows[0];
    res.status(201).json({ user, token: signToken(user) });
  } catch (err) {
    console.error('Register Fehler:', err);
    res.status(500).json({ error: 'Registrierung fehlgeschlagen' });
  }
});

router.post('/login', async (req, res) => {
  try {
    const { username, password } = req.body || {};
    if (!username || !password) return res.status(400).json({ error: 'Benutzername und Passwort erforderlich' });
    const result = await query('SELECT * FROM members WHERE lower(username) = lower($1)', [String(username).trim()]);
    if (result.rowCount === 0) return res.status(401).json({ error: 'Ungültige Zugangsdaten' });
    const member = result.rows[0];
    const passwordCorrect = await bcrypt.compare(password, member.password_hash);
    if (!passwordCorrect) return res.status(401).json({ error: 'Ungültige Zugangsdaten' });
    await query('UPDATE members SET online = true, last_seen = NOW(), updated_at = NOW() WHERE id = $1', [member.id]);
    const user = {
      id: member.id,
      username: member.username,
      display_name: member.display_name,
      rank: member.rank,
      software_role: member.software_role,
      online: true
    };
    res.json({ user, token: signToken(user) });
  } catch (err) {
    console.error('Login Fehler:', err);
    res.status(500).json({ error: 'Login fehlgeschlagen' });
  }
});


router.post('/heartbeat', authRequired, async (req, res) => {
  try {
    await query('UPDATE members SET online = true, last_seen = NOW(), updated_at = NOW() WHERE id = $1', [req.user.sub]);
    res.json({ ok: true, online: true, time: new Date().toISOString() });
  } catch (err) {
    console.error('Heartbeat Fehler:', err);
    res.status(500).json({ error: 'Online-Status konnte nicht aktualisiert werden' });
  }
});

router.post('/logout', authRequired, async (req, res) => {
  try {
    await query('UPDATE members SET online = false, last_seen = NOW(), updated_at = NOW() WHERE id = $1', [req.user.sub]);
    res.json({ ok: true });
  } catch (err) {
    console.error('Logout Fehler:', err);
    res.status(500).json({ error: 'Logout fehlgeschlagen' });
  }
});

module.exports = router;
