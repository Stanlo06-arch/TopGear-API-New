const express = require('express');
const cors = require('cors');
const { initDb } = require('./db');

const app = express();
app.use(cors());
app.use(express.json({ limit: '10mb' }));

app.get('/health', (req, res) => {
  res.json({ ok: true, service: 'TopGear API', time: new Date().toISOString() });
});

app.use('/api/auth', require('./routes/auth'));
app.use('/api/members', require('./routes/members'));
app.use('/api/orders', require('./routes/orders'));
app.use('/api/content', require('./routes/content'));
app.use('/api/cooperations', require('./routes/cooperations'));
app.use('/api/support', require('./routes/support'));
app.use('/api/discord', require('./routes/discord'));
app.use('/api/events', require('./routes/events'));
app.use('/api/catalog', require('./routes/catalog'));

const PORT = Number(process.env.PORT) || 3000;
initDb()
  .then(() => {
    app.listen(PORT, '0.0.0.0', () => console.log(`TopGear API läuft auf Port ${PORT}`));
  })
  .catch((err) => {
    console.error('Datenbank-Initialisierung fehlgeschlagen:', err);
    process.exit(1);
  });
