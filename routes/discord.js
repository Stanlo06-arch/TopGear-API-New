const express = require('express');
const jwt = require('jsonwebtoken');
const { query } = require('../db');
const { authRequired } = require('../auth');

const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET || 'topgear-development-secret-change-this';

router.get('/start', authRequired, async (req, res) => {
  try {
    const clientId = process.env.DISCORD_CLIENT_ID;
    const redirectUri = process.env.DISCORD_REDIRECT_URI;
    if (!clientId || !redirectUri) {
      return res.status(503).json({ error: 'Discord-OAuth2 ist in der API noch nicht eingerichtet.' });
    }
    const state = jwt.sign({ sub: Number(req.user.sub), purpose: 'discord-oauth' }, JWT_SECRET, { expiresIn: '10m' });
    const url = new URL('https://discord.com/oauth2/authorize');
    url.searchParams.set('client_id', clientId);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('redirect_uri', redirectUri);
    url.searchParams.set('scope', 'identify');
    url.searchParams.set('state', state);
    res.json({ url: url.toString() });
  } catch (err) {
    console.error('Discord start Fehler:', err);
    res.status(500).json({ error: 'Discord-Verbindung konnte nicht gestartet werden' });
  }
});

router.get('/callback', async (req, res) => {
  try {
    const { code, state } = req.query;
    if (!code || !state) return res.status(400).send('Fehlende OAuth-Daten.');
    const payload = jwt.verify(String(state), JWT_SECRET);
    if (payload.purpose !== 'discord-oauth') return res.status(400).send('Ungültiger OAuth-Status.');

    const clientId = process.env.DISCORD_CLIENT_ID;
    const clientSecret = process.env.DISCORD_CLIENT_SECRET;
    const redirectUri = process.env.DISCORD_REDIRECT_URI;
    if (!clientId || !clientSecret || !redirectUri) return res.status(503).send('Discord-OAuth2 ist noch nicht eingerichtet.');

    const body = new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: 'authorization_code',
      code: String(code),
      redirect_uri: redirectUri
    });
    const tokenResponse = await fetch('https://discord.com/api/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body
    });
    const tokenData = await tokenResponse.json();
    if (!tokenResponse.ok) return res.status(400).send('Discord-Code konnte nicht eingelöst werden.');

    const userResponse = await fetch('https://discord.com/api/users/@me', {
      headers: { Authorization: `${tokenData.token_type} ${tokenData.access_token}` }
    });
    const discordUser = await userResponse.json();
    if (!userResponse.ok) return res.status(400).send('Discord-Benutzer konnte nicht gelesen werden.');

    await query(
      `INSERT INTO discord_connections (member_id, discord_user_id, username, global_name, avatar, connected_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,NOW(),NOW())
       ON CONFLICT (member_id)
       DO UPDATE SET discord_user_id=EXCLUDED.discord_user_id, username=EXCLUDED.username, global_name=EXCLUDED.global_name, avatar=EXCLUDED.avatar, updated_at=NOW()`,
      [Number(payload.sub), String(discordUser.id), String(discordUser.username || ''), String(discordUser.global_name || ''), String(discordUser.avatar || '')]
    );

    res.type('html').send(`<!doctype html><html lang="de"><head><meta charset="utf-8"><title>Top Gear Performance</title><style>body{font-family:Arial,sans-serif;background:#071011;color:#eef7f0;display:grid;place-items:center;height:100vh;margin:0}.box{padding:32px;border:1px solid #315a36;border-radius:20px;background:#0b1718;text-align:center;max-width:520px}h1{margin:0 0 10px}p{color:#9eaea8}</style></head><body><div class="box"><h1>Discord verbunden</h1><p>Dein Discord-Konto wurde mit Top Gear Performance verbunden. Dieses Fenster kann geschlossen werden.</p></div></body></html>`);
  } catch (err) {
    console.error('Discord callback Fehler:', err);
    res.status(400).send('Discord-Verbindung fehlgeschlagen.');
  }
});

router.get('/status', authRequired, async (req, res) => {
  try {
    const result = await query(
      `SELECT discord_user_id, username, global_name, avatar, connected_at, updated_at FROM discord_connections WHERE member_id=$1 LIMIT 1`,
      [Number(req.user.sub)]
    );
    res.json({ connected: result.rowCount > 0, connection: result.rowCount ? result.rows[0] : null });
  } catch (err) {
    res.status(500).json({ error: 'Discord-Status konnte nicht geladen werden' });
  }
});



router.post('/action', authRequired, async (req, res) => {
  try {
    const type = String(req.body?.type || '').trim();
    const allowed = ['Xenon','Stance','Urlaub','Sanktion','Hausverbot','Beförderung','Einstellung','Kündigung','Ankündigung'];
    if (!allowed.includes(type)) return res.status(400).json({ error: 'Unbekannter Discord-Vorgang' });
    const botUrl = String(process.env.TOPGEAR_BOT_API_URL || '').replace(/\/$/, '');
    const apiKey = process.env.TOPGEAR_API_KEY || '';
    if (!botUrl || !apiKey) return res.status(503).json({ error: 'Discord-Bot-Verbindung ist in der API noch nicht eingerichtet.' });
    const connection = await query(`SELECT discord_user_id FROM discord_connections WHERE member_id=$1 LIMIT 1`, [Number(req.user.sub)]);
    const payload = { type, name: String(req.body?.name || ''), createdBy: req.user.display_name || req.user.username, username: req.user.username, discordUserId: connection.rowCount ? connection.rows[0].discord_user_id : null, data: req.body || {} };
    const response = await fetch(`${botUrl}/api/app/action`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-topgear-api-key': apiKey }, body: JSON.stringify(payload) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) return res.status(response.status).json({ error: data.error || 'Discord-Vorgang konnte nicht gesendet werden.' });
    res.json({ ok: true, discord: data });
  } catch (err) { console.error('Discord action Fehler:', err); res.status(500).json({ error: 'Discord-Vorgang konnte nicht gesendet werden.' }); }
});



router.post('/cooperation', authRequired, async (req, res) => {
  try {
    const botUrl = String(process.env.TOPGEAR_BOT_API_URL || '').replace(/\/$/, '');
    const apiKey = process.env.TOPGEAR_API_KEY || '';
    if (!botUrl || !apiKey) return res.status(503).json({ error: 'Discord-Bot-Verbindung ist in der API noch nicht eingerichtet.' });
    const body = req.body || {};
    const payload = {
      company: String(body.companyName || body.company || '').trim(),
      passImage: body.passbild || body.passImage,
      invoiceImage: body.rechnung || body.invoiceImage,
      plate: body.plate || '',
      createdBy: req.user.display_name || req.user.username
    };
    const response = await fetch(`${botUrl}/api/cooperation`, { method:'POST', headers:{'Content-Type':'application/json','x-topgear-api-key':apiKey}, body:JSON.stringify(payload) });
    const data = await response.json().catch(()=>({}));
    if (!response.ok) return res.status(response.status).json({ error:data.error || 'Kooperation konnte nicht an Discord gesendet werden.' });
    res.json({ ok:true, discord:data });
  } catch(err) { console.error('Discord cooperation Fehler:',err); res.status(500).json({error:'Kooperation konnte nicht an Discord gesendet werden.'}); }
});

module.exports = router;
