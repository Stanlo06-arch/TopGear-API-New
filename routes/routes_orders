const express = require('express');
const { query } = require('../db');
const { authRequired } = require('../auth');
const router = express.Router();
const TYPES = ['Xenon', 'Stance', 'Urlaub', 'Sanktion', 'Hausverbot'];

function clean(row) {
  const type = row.type;
  return {
    id: String(row.client_id || row.id),
    serverId: Number(row.id),
    type,
    name: row.member_name,
    kennzeichen: row.license_plate || '',
    farbe: row.color || '',
    zeitraum: row.period || '',
    grund: row.reason || '',
    geldstrafe: row.fine == null ? '' : String(row.fine),
    image: row.image_data || '',
    detail: row.detail || [row.period, row.reason, row.color].filter(Boolean).join(' · '),
    ...(row.extra_data && typeof row.extra_data === 'object' ? row.extra_data : {}),
    createdBy: row.created_by_name || 'Mitglied',
    createdAt: row.created_at
  };
}

router.get('/', authRequired, async (req, res) => {
  try {
    const result = await query(`SELECT o.*, m.display_name AS created_by_name FROM orders o LEFT JOIN members m ON m.id=o.created_by ORDER BY o.created_at DESC, o.id DESC`);
    res.json({ orders: result.rows.map(clean) });
  } catch (err) {
    console.error('Orders GET Fehler:', err);
    res.status(500).json({ error: 'Aufträge konnten nicht geladen werden' });
  }
});

router.post('/', authRequired, async (req, res) => {
  try {
    const b = req.body || {};
    const type = String(b.type || '').trim();
    const name = String(b.name || '').trim();
    if (!TYPES.includes(type)) return res.status(400).json({ error: 'Ungültiger Auftragstyp' });
    if (!name) return res.status(400).json({ error: 'Name ist erforderlich' });
    const clientId = String(b.id || b.clientId || '').trim() || null;
    const period = String(b.zeitraum || '');
    const reason = String(b.grund || '');
    const fineText = String(b.geldstrafe || '').replace(/[^0-9,.-]/g, '').replace(',', '.');
    const fine = type === 'Sanktion' && fineText && Number.isFinite(Number(fineText)) ? Number(fineText) : null;
    const result = await query(
      `INSERT INTO orders (client_id,type,member_name,license_plate,color,period,reason,fine,image_data,detail,extra_data,created_by,created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12,COALESCE($13::timestamptz,NOW()))
       ON CONFLICT (client_id) DO UPDATE SET client_id=EXCLUDED.client_id
       RETURNING *`,
      [clientId,type,name,String(b.kennzeichen || ''),String(b.farbe || ''),period,reason,fine,String(b.image || ''),String(b.detail || ''),JSON.stringify(b.extra || {}),Number(req.user.sub),b.createdAt || null]
    );
    const withName = await query(`SELECT o.*,m.display_name AS created_by_name FROM orders o LEFT JOIN members m ON m.id=o.created_by WHERE o.id=$1`, [result.rows[0].id]);
    res.status(201).json({ order: clean(withName.rows[0]) });
  } catch (err) {
    console.error('Orders POST Fehler:', err);
    res.status(500).json({ error: 'Auftrag konnte nicht gespeichert werden' });
  }
});

router.delete('/:id', authRequired, async (req, res) => {
  try {
    const id = String(req.params.id || '');
    const result = /^\d+$/.test(id)
      ? await query('DELETE FROM orders WHERE id=$1 RETURNING id', [Number(id)])
      : await query('DELETE FROM orders WHERE client_id=$1 RETURNING id', [id]);
    if (!result.rowCount) return res.status(404).json({ error: 'Auftrag nicht gefunden' });
    res.json({ ok: true });
  } catch (err) {
    console.error('Orders DELETE Fehler:', err);
    res.status(500).json({ error: 'Auftrag konnte nicht gelöscht werden' });
  }
});
module.exports = router;
