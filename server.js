const express = require('express');
const cors = require('cors');
const { initDb } = require('./db');

const app = express();

app.use(cors());
app.use(express.json({ limit: '10mb' }));

// Health Check
app.get('/health', (req, res) => {
  res.json({
    ok: true,
    service: 'TopGear API',
    time: new Date().toISOString()
  });
});

// Authentifizierung
app.use('/api/auth', require('./routes/auth'));

// Server starten
const PORT = Number(process.env.PORT) || 3000;

initDb()
  .then(() => {
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`TopGear API läuft auf Port ${PORT}`);
    });
  })
  .catch((err) => {
    console.error(
      'Datenbank-Initialisierung fehlgeschlagen:',
      err
    );
    process.exit(1);
  });
