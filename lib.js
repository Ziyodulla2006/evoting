const crypto = require('crypto');
require('dotenv').config();
// Pasport / JShShIR ni bazada ochiq saqlamaymiz: HMAC-SHA256 (pepper bilan)
exports.hashId = v => crypto.createHmac('sha256', process.env.ID_PEPPER || 'pepper').update(String(v)).digest('hex');
exports.sha = s => crypto.createHash('sha256').update(s).digest('hex');
