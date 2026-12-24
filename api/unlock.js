const { timingSafeEqual, createHash } = require('node:crypto');
const failures = new Map();
const digest = text => createHash('sha256').update(text).digest();
module.exports = async function unlock(req,res) {
  res.setHeader('Cache-Control','private, no-store, max-age=0');
  res.setHeader('X-Content-Type-Options','nosniff');
  if (req.method !== 'POST') return res.status(405).end();
  if (!req.headers['content-type']?.startsWith('application/json')) return res.status(415).end();
  if (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin') return res.status(403).end();
  const secret = process.env.FAMILY_CODE;
  const key = process.env.ARCHIVE_KEY;
  if (!secret || !key) return res.status(503).end();
  // Keep a short per-instance retry window. No codes are logged.
  const ip = req.headers['x-vercel-forwarded-for'] || req.headers['x-real-ip'] || req.socket.remoteAddress;
  const now = Date.now();
  for(const [k,v] of failures) if(v.until<now) failures.delete(k);
  const recent = failures.get(ip) || {count:0,until:now+60000};
  if(recent.count>=8) return res.status(429).end();
  const code = req.body?.code;
  if(typeof code !== 'string' || code.length>128 || !timingSafeEqual(digest(code),digest(secret))) {
    recent.count++;
    failures.set(ip,recent);
    return res.status(401).end();
  }
  failures.delete(ip);
  return res.status(200).json({key});
};
