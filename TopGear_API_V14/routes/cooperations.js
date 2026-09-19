const express = require('express');
const { query } = require('../db');
const { authRequired, requireRank } = require('../auth');

const router = express.Router();

function sanitize(row) {
  return {
    id: String(row.id),
    name: row.name,
    description: row.description || '',
    benefit: row.benefit || '',
    warning: row.warning || '',
    voucher: row.voucher || '',
    image: row.image || '',
    updated_at: row.updated_at
  };
}

router.get('/', authRequired, async (req, res) => {
  try {
    const result = await query(
      `SELECT id, name, description, benefit, warning, voucher, image, updated_at
       FROM cooperations ORDER BY id ASC`
    );
    res.json({ cooperations: result.rows.map(sanitize) });
  } catch (err) {
    console.error('Cooperations GET Fehler:', err);
    res.status(500).json({ error: 'Kooperationen konnten nicht geladen werden' });
  }
});

router.post('/', authRequired, requireRank(10), async (req, res) => {
  try {
    const { name, description = '', benefit = '', warning = '', voucher = '', image = '' } = req.body || {};
    if (!String(name || '').trim()) return res.status(400).json({ error: 'Name ist erforderlich' });
    const result = await query(
      `INSERT INTO cooperations (name, description, benefit, warning, voucher, image, updated_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       RETURNING id, name, description, benefit, warning, voucher, image, updated_at`,
      [String(name).trim(), String(description), String(benefit), String(warning), String(voucher), String(image), Number(req.user.sub)]
    );
    res.status(201).json({ cooperation: sanitize(result.rows[0]) });
  } catch (err) {
    console.error('Cooperations POST Fehler:', err);
    res.status(500).json({ error: 'Kooperation konnte nicht erstellt werden' });
  }
});

router.patch('/:id', authRequired, requireRank(10), async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'Ungültige ID' });
    const { name, description = '', benefit = '', warning = '', voucher = '', image = '' } = req.body || {};
    if (!String(name || '').trim()) return res.status(400).json({ error: 'Name ist erforderlich' });
    const result = await query(
      `UPDATE cooperations
       SET name=$1, description=$2, benefit=$3, warning=$4, voucher=$5, image=$6, updated_by=$7, updated_at=NOW()
       WHERE id=$8
       RETURNING id, name, description, benefit, warning, voucher, image, updated_at`,
      [String(name).trim(), String(description), String(benefit), String(warning), String(voucher), String(image), Number(req.user.sub), id]
    );
    if (!result.rowCount) return res.status(404).json({ error: 'Kooperation nicht gefunden' });
    res.json({ cooperation: sanitize(result.rows[0]) });
  } catch (err) {
    console.error('Cooperations PATCH Fehler:', err);
    res.status(500).json({ error: 'Kooperation konnte nicht aktualisiert werden' });
  }
});

router.delete('/:id', authRequired, requireRank(10), async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'Ungültige ID' });
    const result = await query('DELETE FROM cooperations WHERE id=$1', [id]);
    if (!result.rowCount) return res.status(404).json({ error: 'Kooperation nicht gefunden' });
    res.json({ ok: true });
  } catch (err) {
    console.error('Cooperations DELETE Fehler:', err);
    res.status(500).json({ error: 'Kooperation konnte nicht gelöscht werden' });
  }
});

module.exports = router;
