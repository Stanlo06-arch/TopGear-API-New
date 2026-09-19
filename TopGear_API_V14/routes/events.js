const express = require('express');
const { query } = require('../db');
const { authRequired, requireRank } = require('../auth');

const router = express.Router();

function userIsAdmin(req) {
  return req.user?.software_role === 'Administrator';
}

function canManage(req) {
  return userIsAdmin(req) || Number(req.user?.rank || 0) >= 3;
}

function clean(row, responses = []) {
  return {
    id: Number(row.id),
    title: row.title,
    text: row.content,
    content: row.content,
    date: row.date_value,
    time: row.time_value,
    location: row.location,
    note: row.description,
    author: row.author_name || row.username || 'Unbekannt',
    createdAt: row.created_at,
    createdBy: row.created_by,
    responses
  };
}

async function getResponses(type, id, currentMemberId) {
  const result = await query(
    `SELECT er.response, er.member_id, m.display_name, m.username
     FROM event_responses er
     JOIN members m ON m.id = er.member_id
     WHERE er.event_type = $1 AND er.event_id = $2
     ORDER BY m.display_name ASC`,
    [type, id]
  );
  const yes = [], no = [];
  let mine = null;
  for (const r of result.rows) {
    const person = { id: Number(r.member_id), name: r.display_name, username: r.username };
    if (r.response === 'yes') yes.push(person);
    if (r.response === 'no') no.push(person);
    if (Number(r.member_id) === Number(currentMemberId)) mine = r.response;
  }
  return { yes, no, mine };
}

async function addResponses(type, rows, memberId) {
  return Promise.all(rows.map(r => getResponses(type, Number(r.id), memberId)));
}

// ANNOUNCEMENTS
router.get('/announcements', authRequired, async (req, res) => {
  try {
    const result = await query(
      `SELECT a.*, m.display_name AS author_name, m.username
       FROM announcements a
       LEFT JOIN members m ON m.id = a.created_by
       ORDER BY a.created_at DESC`
    );
    const responses = await addResponses('announcement', result.rows, Number(req.user.sub));
    res.json({ announcements: result.rows.map((row, i) => ({ ...clean(row, responses[i]), text: row.content })) });
  } catch (err) {
    console.error('Announcements GET Fehler:', err);
    res.status(500).json({ error: 'Ankündigungen konnten nicht geladen werden' });
  }
});

router.post('/announcements', authRequired, async (req, res) => {
  try {
    if (!canManage(req)) return res.status(403).json({ error: 'Keine Berechtigung' });
    const title = String(req.body?.title || '').trim();
    const content = String(req.body?.content || req.body?.text || '').trim();
    if (!title || !content) return res.status(400).json({ error: 'Titel und Inhalt sind erforderlich' });
    const result = await query(
      `INSERT INTO announcements (title, content, created_by)
       VALUES ($1,$2,$3)
       RETURNING id, title, content, created_by, created_at`,
      [title, content, Number(req.user.sub)]
    );
    const row = await query(
      `SELECT a.*, m.display_name AS author_name, m.username
       FROM announcements a LEFT JOIN members m ON m.id=a.created_by WHERE a.id=$1`,
      [result.rows[0].id]
    );
    const responses = await getResponses('announcement', result.rows[0].id, Number(req.user.sub));
    res.status(201).json({ announcement: clean(row.rows[0], responses) });
  } catch (err) {
    console.error('Announcements POST Fehler:', err);
    res.status(500).json({ error: 'Ankündigung konnte nicht erstellt werden' });
  }
});

router.patch('/announcements/:id', authRequired, async (req, res) => {
  try {
    if (!canManage(req)) return res.status(403).json({ error: 'Keine Berechtigung' });
    const id = Number(req.params.id);
    const current = await query('SELECT * FROM announcements WHERE id=$1 LIMIT 1', [id]);
    if (!current.rowCount) return res.status(404).json({ error: 'Ankündigung nicht gefunden' });
    const title = String(req.body?.title ?? current.rows[0].title).trim();
    const content = String(req.body?.content ?? req.body?.text ?? current.rows[0].content).trim();
    if (!title || !content) return res.status(400).json({ error: 'Titel und Inhalt sind erforderlich' });
    const result = await query(
      `UPDATE announcements SET title=$1, content=$2 WHERE id=$3 RETURNING *`,
      [title, content, id]
    );
    const row = await query(`SELECT a.*, m.display_name AS author_name, m.username FROM announcements a LEFT JOIN members m ON m.id=a.created_by WHERE a.id=$1`, [id]);
    res.json({ announcement: clean(row.rows[0], await getResponses('announcement', id, Number(req.user.sub))) });
  } catch (err) {
    console.error('Announcements PATCH Fehler:', err);
    res.status(500).json({ error: 'Ankündigung konnte nicht bearbeitet werden' });
  }
});

router.delete('/announcements/:id', authRequired, async (req, res) => {
  try {
    if (!canManage(req)) return res.status(403).json({ error: 'Keine Berechtigung' });
    const id = Number(req.params.id);
    const result = await query('DELETE FROM announcements WHERE id=$1', [id]);
    if (!result.rowCount) return res.status(404).json({ error: 'Ankündigung nicht gefunden' });
    await query('DELETE FROM event_responses WHERE event_type=\'announcement\' AND event_id=$1', [id]);
    res.json({ ok: true });
  } catch (err) {
    console.error('Announcements DELETE Fehler:', err);
    res.status(500).json({ error: 'Ankündigung konnte nicht gelöscht werden' });
  }
});

// APPOINTMENTS
router.get('/appointments', authRequired, async (req, res) => {
  try {
    const result = await query(
      `SELECT a.*, m.display_name AS author_name, m.username
       FROM appointments a LEFT JOIN members m ON m.id=a.created_by
       ORDER BY a.date_value ASC, a.time_value ASC NULLS LAST, a.created_at DESC`
    );
    const responses = await addResponses('appointment', result.rows, Number(req.user.sub));
    res.json({ appointments: result.rows.map((row, i) => ({ ...clean(row, responses[i]) })) });
  } catch (err) {
    console.error('Appointments GET Fehler:', err);
    res.status(500).json({ error: 'Termine konnten nicht geladen werden' });
  }
});

router.post('/appointments', authRequired, async (req, res) => {
  try {
    if (!canManage(req)) return res.status(403).json({ error: 'Keine Berechtigung' });
    const title = String(req.body?.title || '').trim();
    const date = String(req.body?.date || '').trim();
    const time = String(req.body?.time || '').trim() || null;
    const location = String(req.body?.location || '').trim() || null;
    const note = String(req.body?.note || req.body?.description || '').trim() || null;
    if (!title || !date || !time) return res.status(400).json({ error: 'Titel, Datum und Uhrzeit sind erforderlich' });
    const result = await query(
      `INSERT INTO appointments (title, date_value, time_value, location, description, created_by)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [title, date, time, location, note, Number(req.user.sub)]
    );
    const row = await query(`SELECT a.*, m.display_name AS author_name, m.username FROM appointments a LEFT JOIN members m ON m.id=a.created_by WHERE a.id=$1`, [result.rows[0].id]);
    res.status(201).json({ appointment: clean(row.rows[0], await getResponses('appointment', result.rows[0].id, Number(req.user.sub))) });
  } catch (err) {
    console.error('Appointments POST Fehler:', err);
    res.status(500).json({ error: 'Termin konnte nicht erstellt werden' });
  }
});

router.patch('/appointments/:id', authRequired, async (req, res) => {
  try {
    if (!canManage(req)) return res.status(403).json({ error: 'Keine Berechtigung' });
    const id = Number(req.params.id);
    const current = await query('SELECT * FROM appointments WHERE id=$1 LIMIT 1', [id]);
    if (!current.rowCount) return res.status(404).json({ error: 'Termin nicht gefunden' });
    const title = String(req.body?.title ?? current.rows[0].title).trim();
    const date = String(req.body?.date ?? current.rows[0].date_value).trim();
    const time = String(req.body?.time ?? current.rows[0].time_value ?? '').trim() || null;
    const location = String(req.body?.location ?? current.rows[0].location ?? '').trim() || null;
    const note = String(req.body?.note ?? req.body?.description ?? current.rows[0].description ?? '').trim() || null;
    const result = await query(`UPDATE appointments SET title=$1,date_value=$2,time_value=$3,location=$4,description=$5 WHERE id=$6 RETURNING *`, [title,date,time,location,note,id]);
    const row = await query(`SELECT a.*, m.display_name AS author_name, m.username FROM appointments a LEFT JOIN members m ON m.id=a.created_by WHERE a.id=$1`, [id]);
    res.json({ appointment: clean(row.rows[0], await getResponses('appointment', id, Number(req.user.sub))) });
  } catch (err) {
    console.error('Appointments PATCH Fehler:', err);
    res.status(500).json({ error: 'Termin konnte nicht bearbeitet werden' });
  }
});

router.delete('/appointments/:id', authRequired, async (req, res) => {
  try {
    if (!canManage(req)) return res.status(403).json({ error: 'Keine Berechtigung' });
    const id = Number(req.params.id);
    const result = await query('DELETE FROM appointments WHERE id=$1', [id]);
    if (!result.rowCount) return res.status(404).json({ error: 'Termin nicht gefunden' });
    await query('DELETE FROM event_responses WHERE event_type=\'appointment\' AND event_id=$1', [id]);
    res.json({ ok: true });
  } catch (err) {
    console.error('Appointments DELETE Fehler:', err);
    res.status(500).json({ error: 'Termin konnte nicht gelöscht werden' });
  }
});

// RSVP / attendance
router.post('/:type/:id/respond', authRequired, async (req, res) => {
  try {
    const type = String(req.params.type);
    if (!['announcements','appointments'].includes(type)) return res.status(404).json({ error: 'Unbekannter Ereignistyp' });
    const eventType = type === 'announcements' ? 'announcement' : 'appointment';
    const id = Number(req.params.id);
    const response = String(req.body?.response || '');
    if (!['yes','no'].includes(response)) return res.status(400).json({ error: 'Ungültige Reaktion' });
    const table = eventType === 'announcement' ? 'announcements' : 'appointments';
    const exists = await query(`SELECT id FROM ${table} WHERE id=$1 LIMIT 1`, [id]);
    if (!exists.rowCount) return res.status(404).json({ error: 'Eintrag nicht gefunden' });
    await query(
      `INSERT INTO event_responses (event_type,event_id,member_id,response)
       VALUES ($1,$2,$3,$4)
       ON CONFLICT (event_type,event_id,member_id)
       DO UPDATE SET response=EXCLUDED.response, updated_at=NOW()`,
      [eventType,id,Number(req.user.sub),response]
    );
    res.json({ ok: true, ...(await getResponses(eventType,id,Number(req.user.sub))) });
  } catch (err) {
    console.error('Response POST Fehler:', err);
    res.status(500).json({ error: 'Reaktion konnte nicht gespeichert werden' });
  }
});

router.delete('/:type/:id/respond', authRequired, async (req, res) => {
  try {
    const type = String(req.params.type);
    if (!['announcements','appointments'].includes(type)) return res.status(404).json({ error: 'Unbekannter Ereignistyp' });
    const eventType = type === 'announcements' ? 'announcement' : 'appointment';
    const id = Number(req.params.id);
    await query('DELETE FROM event_responses WHERE event_type=$1 AND event_id=$2 AND member_id=$3', [eventType,id,Number(req.user.sub)]);
    res.json({ ok: true, ...(await getResponses(eventType,id,Number(req.user.sub))) });
  } catch (err) {
    console.error('Response DELETE Fehler:', err);
    res.status(500).json({ error: 'Reaktion konnte nicht entfernt werden' });
  }
});

module.exports = router;
