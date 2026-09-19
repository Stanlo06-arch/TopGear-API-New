const jwt = require('jsonwebtoken');
const { query } = require('./db');

const JWT_SECRET =
  process.env.JWT_SECRET || 'topgear-development-secret-change-this';

function signToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      username: user.username
    },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
}

async function authRequired(req, res, next) {
  try {
    const header = req.headers.authorization || '';

    if (!header.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Authentifizierung erforderlich' });
    }

    const token = header.substring(7);
    const decoded = jwt.verify(token, JWT_SECRET);

    const result = await query(
      `SELECT id, username, display_name, rank, software_role, online
       FROM members
       WHERE id = $1
       LIMIT 1`,
      [decoded.sub]
    );

    if (result.rowCount === 0) {
      return res.status(401).json({ error: 'Benutzerkonto nicht gefunden' });
    }

    const member = result.rows[0];

    req.user = {
      sub: member.id,
      username: member.username,
      display_name: member.display_name,
      rank: Number(member.rank),
      software_role: member.software_role,
      online: Boolean(member.online)
    };

    next();
  } catch (err) {
    return res.status(401).json({
      error: 'Ungültiges oder abgelaufenes Token'
    });
  }
}

function requireRank(minRank) {
  return (req, res, next) => {
    if (!req.user || Number(req.user.rank) < Number(minRank)) {
      return res.status(403).json({
        error: `Rang ${minRank} oder höher erforderlich`
      });
    }
    next();
  };
}

module.exports = {
  signToken,
  authRequired,
  requireRank
};
