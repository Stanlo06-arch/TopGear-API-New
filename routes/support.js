const express = require('express');
const { query } = require('../db');
const { authRequired, requireRank } = require('../auth');

const router = express.Router();

function sanitize(row) {
  return {
    id: String(row.id),
    subject: row.subject,
    category: row.category,
    message: row.message,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    author: row.author_name || row.username || 'Unbekannt',
    createdBy: row.created_by
  };
}

router.get('/', authRequired, async (req, res) => {
  try {
    const admin = Number(req.user.rank || 0) >= 10 || req.user.software_role === 'Administrator';
    const result = await query(
      `SELECT s.*, m.display_name AS author_name, m.username
       FROM support_tickets s
       LEFT JOIN members m ON m.id = s.created_by
       ${admin ? '' : 'WHERE s.created_by = $1'}
       ORDER BY s.created_at DESC`,
      admin ? [] : [Number(req.user.sub)]
    );
    res.json({ tickets: result.rows.map(sanitize) });
  } catch (err) {
    console.error('Support GET Fehler:', err);
    res.status(500).json({ error: 'Support-Anfragen konnten nicht geladen werden' });
  }
});

router.post('/', authRequired, async (req, res) => {
  try {
    const { subject, category = 'Sonstiges', message } = req.body || {};
    if (!String(subject || '').trim() || !String(message || '').trim()) {
      return res.status(400).json({ error: 'Betreff und Nachricht sind erforderlich' });
    }
    const result = await query(
      `INSERT INTO support_tickets (subject, category, message, status, created_by)
       VALUES ($1,$2,$3,'Offen',$4)
       RETURNING id, subject, category, message, status, created_at, updated_at, created_by`,
      [String(subject).trim(), String(category), String(message).trim(), Number(req.user.sub)]
    );
    const row = await query(
      `SELECT s.*, m.display_name AS author_name, m.username
       FROM support_tickets s LEFT JOIN members m ON m.id=s.created_by WHERE s.id=$1`,
      [result.rows[0].id]
    );
    res.status(201).json({ ticket: sanitize(row.rows[0]) });
  } catch (err) {
    console.error('Support POST Fehler:', err);
    res.status(500).json({ error: 'Support-Anfrage konnte nicht erstellt werden' });
  }
});

router.patch('/:id', authRequired, requireRank(10), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const status = String(req.body?.status || 'Offen');
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'Ungültige ID' });
    if (!['Offen','In Bearbeitung','Erledigt'].includes(status)) return res.status(400).json({ error: 'Ungültiger Status' });
    const result = await query(
      `UPDATE support_tickets SET status=$1, updated_at=NOW() WHERE id=$2 RETURNING id, subject, category, message, status, created_at, updated_at, created_by`,
      [status, id]
    );
    if (!result.rowCount) return res.status(404).json({ error: 'Support-Anfrage nicht gefunden' });
    res.json({ ticket: result.rows[0] });
  } catch (err) {
    console.error('Support PATCH Fehler:', err);
    res.status(500).json({ error: 'Support-Anfrage konnte nicht aktualisiert werden' });
  }
});

router.delete('/:id', authRequired, requireRank(10), async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'Ungültige ID' });
    const result = await query('DELETE FROM support_tickets WHERE id=$1', [id]);
    if (!result.rowCount) return res.status(404).json({ error: 'Support-Anfrage nicht gefunden' });
    res.json({ ok: true });
  } catch (err) {
    console.error('Support DELETE Fehler:', err);
    res.status(500).json({ error: 'Support-Anfrage konnte nicht gelöscht werden' });
  }
});

module.exports = router;
