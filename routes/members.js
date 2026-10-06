const express = require('express');
const bcrypt = require('bcryptjs');
const { query } = require('../db');
const { authRequired, requireRank } = require('../auth');

const router = express.Router();

function sanitize(row) {
  return {
    id: String(row.id),
    username: row.username,
    name: row.display_name,
    display_name: row.display_name,
    role: row.software_role,
    software_role: row.software_role,
    rank: Number(row.rank),
    online: Boolean(row.online) && (!row.last_seen || (Date.now() - new Date(row.last_seen).getTime()) < 90000),
    last_seen: row.last_seen,
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

router.get('/', authRequired, async (req, res) => {
  try {
    const result = await query(
      `SELECT id, username, display_name, rank, software_role, online, last_seen, created_at, updated_at
       FROM members ORDER BY rank DESC, display_name ASC`
    );
    res.json({ members: result.rows.map(sanitize) });
  } catch (err) {
    console.error('Members GET Fehler:', err);
    res.status(500).json({ error: 'Mitglieder konnten nicht geladen werden' });
  }
});

router.patch('/:id', authRequired, requireRank(10), async (req, res) => {
  try {
    const targetId = Number(req.params.id);
    if (!Number.isInteger(targetId)) return res.status(400).json({ error: 'Ungültige Mitglieds-ID' });

    const current = await query('SELECT * FROM members WHERE id = $1 LIMIT 1', [targetId]);
    if (current.rowCount === 0) return res.status(404).json({ error: 'Mitglied nicht gefunden' });
    const target = current.rows[0];

    const actorRank = Number(req.user.rank || 0);
    const actorAdmin = req.user.software_role === 'Administrator';
    if (target.username === 'admin' && target.id !== Number(req.user.sub)) {
      return res.status(403).json({ error: 'Der Hauptadministrator ist geschützt' });
    }
    if (target.username !== 'admin' && Number(target.rank) >= actorRank && !actorAdmin) {
      return res.status(403).json({ error: 'Mitglieder mit gleichem oder höherem Rang können nicht bearbeitet werden' });
    }

    const body = req.body || {};
    const name = body.name ?? body.display_name;
    const rank = body.rank == null ? Number(target.rank) : Number(body.rank);
    const role = body.role ?? body.software_role ?? target.software_role;
    const password = body.password;

    if (!String(name || '').trim()) return res.status(400).json({ error: 'Name darf nicht leer sein' });
    if (!Number.isInteger(rank) || rank < 1 || rank > 12) return res.status(400).json({ error: 'Ungültiger Rang' });
    if (!['Mitglied', 'Administrator'].includes(role)) return res.status(400).json({ error: 'Ungültige Rolle' });
    if (!actorAdmin && rank > actorRank) return res.status(403).json({ error: 'Du kannst keinen höheren Rang vergeben als deinen eigenen' });
    if (!actorAdmin && role === 'Administrator') return res.status(403).json({ error: 'Administrator kann nur durch einen Administrator vergeben werden' });
    if (target.username === 'admin' && role !== 'Administrator') return res.status(403).json({ error: 'Der Hauptadministrator bleibt Administrator' });
    if (password !== undefined && password !== null && password !== '' && String(password).length < 6) {
      return res.status(400).json({ error: 'Passwort muss mindestens 6 Zeichen haben' });
    }

    let passwordHash = target.password_hash;
    if (password) passwordHash = await bcrypt.hash(String(password), 12);

    const result = await query(
      `UPDATE members
       SET display_name = $1, rank = $2, software_role = $3, password_hash = $4, updated_at = NOW()
       WHERE id = $5
       RETURNING id, username, display_name, rank, software_role, online, last_seen, created_at, updated_at`,
      [String(name).trim(), rank, role, passwordHash, targetId]
    );
    res.json({ member: sanitize(result.rows[0]) });
  } catch (err) {
    console.error('Members PATCH Fehler:', err);
    res.status(500).json({ error: 'Mitglied konnte nicht aktualisiert werden' });
  }
});

router.delete('/:id', authRequired, requireRank(10), async (req, res) => {
  try {
    const targetId = Number(req.params.id);
    if (!Number.isInteger(targetId)) return res.status(400).json({ error: 'Ungültige Mitglieds-ID' });
    const current = await query('SELECT id, username, rank FROM members WHERE id = $1 LIMIT 1', [targetId]);
    if (current.rowCount === 0) return res.status(404).json({ error: 'Mitglied nicht gefunden' });
    const target = current.rows[0];
    const actorRank = Number(req.user.rank || 0);
    const actorAdmin = req.user.software_role === 'Administrator';
    if (target.username === 'admin') return res.status(403).json({ error: 'Der Hauptadministrator kann nicht gelöscht werden' });
    if (target.id === Number(req.user.sub)) return res.status(403).json({ error: 'Du kannst dich nicht selbst löschen' });
    if (!actorAdmin && Number(target.rank) >= actorRank) {
      return res.status(403).json({ error: 'Mitglieder mit gleichem oder höherem Rang können nicht gelöscht werden' });
    }
    await query('DELETE FROM members WHERE id = $1', [targetId]);
    res.json({ ok: true });
  } catch (err) {
    console.error('Members DELETE Fehler:', err);
    res.status(500).json({ error: 'Mitglied konnte nicht gelöscht werden' });
  }
});

module.exports = router;
