const express = require('express');
const { query } = require('../db');
const { authRequired, requireRank } = require('../auth');

const router = express.Router();

router.get('/rules', authRequired, async (req, res) => {
  try {
    const result = await query(
      `SELECT content, updated_at FROM content_documents WHERE slug = 'rules' LIMIT 1`
    );
    const content = result.rowCount ? result.rows[0].content : null;
    res.json({ content, updated_at: result.rowCount ? result.rows[0].updated_at : null });
  } catch (err) {
    console.error('Rules GET Fehler:', err);
    res.status(500).json({ error: 'Dienstordnung konnte nicht geladen werden' });
  }
});

router.patch('/rules', authRequired, requireRank(10), async (req, res) => {
  try {
    const content = req.body?.content;
    if (!content || typeof content !== 'object') {
      return res.status(400).json({ error: 'Ungültiger Inhalt' });
    }
    const result = await query(
      `INSERT INTO content_documents (slug, title, content, updated_by, updated_at)
       VALUES ('rules', 'Dienstordnung', $1::jsonb, $2, NOW())
       ON CONFLICT (slug)
       DO UPDATE SET content = EXCLUDED.content, updated_by = EXCLUDED.updated_by, updated_at = NOW()
       RETURNING content, updated_at`,
      [JSON.stringify(content), Number(req.user.sub)]
    );
    res.json({ content: result.rows[0].content, updated_at: result.rows[0].updated_at });
  } catch (err) {
    console.error('Rules PATCH Fehler:', err);
    res.status(500).json({ error: 'Dienstordnung konnte nicht gespeichert werden' });
  }
});

module.exports = router;
