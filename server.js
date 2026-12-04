require('dotenv').config();
const express = require('express'), bcrypt = require('bcryptjs'), jwt = require('jsonwebtoken'), path = require('path');
const fs = require('fs'), crypto = require('crypto'), QR = require('qrcode');
const { PrismaClient } = require('@prisma/client');
const { hashId, sha } = require('./lib');

const prisma = new PrismaClient(), app = express();
const UP = path.join(__dirname, 'public', 'uploads'); fs.mkdirSync(UP, { recursive: true });
app.use(express.json({ limit: '3mb' }));
app.use(express.static(path.join(__dirname, 'public')));

/* ---------- yordamchilar ---------- */
const bad = (m, s = 400) => Object.assign(new Error(m), { status: s });
const wrap = fn => (req, res) => fn(req, res).catch(e => e.status ? res.status(e.status).json({ error: e.message }) : (console.error(e), res.status(500).json({ error: 'Server xatosi' })));
const sign = u => jwt.sign({ id: u.id, role: u.role }, process.env.JWT_SECRET, { expiresIn: '8h' });
const norm = s => String(s || '').replace(/\s/g, '').toUpperCase();
const statusOf = e => { const n = new Date(); return n < e.startsAt ? 'upcoming' : n > e.endsAt ? 'ended' : 'active'; };
const baseUrl = () => process.env.BASE_URL || 'http://localhost:3000';
const qr = code => QR.toDataURL(`${baseUrl()}/#/verify/${code}`, { width: 220, margin: 1 });
const STAGES = ['Ovoz yuborildi', 'Tizim ovozni qabul qildi', 'Ovoz yaxlitligi tekshirildi', 'QR tasdiqlash kodi yaratildi', 'Ovoz muvaffaqiyatli saqlandi'];
const genesis = id => sha('GENESIS-' + id);
const voteHash = (v, prev) => sha([prev, v.electionId, v.candidateId, v.receipt, v.createdAt.toISOString()].join('|'));

function auth(req, res, next) {
  try { req.user = jwt.verify((req.headers.authorization || '').replace('Bearer ', ''), process.env.JWT_SECRET); next(); }
  catch { res.status(401).json({ error: 'Avval tizimga kiring' }); }
}
function optAuth(req, res, next) { try { req.user = jwt.verify((req.headers.authorization || '').replace('Bearer ', ''), process.env.JWT_SECRET); } catch { req.user = null; } next(); }
const admin = (req, res, next) => req.user.role === 'ADMIN' ? next() : res.status(403).json({ error: 'Faqat admin uchun' });

const hits = new Map(); // oddiy tezlik cheklovi (parol terib ko'rish / ommaviy ro'yxatdan o'tishga qarshi)
const limit = (req, res, next) => { const n = Date.now(), a = (hits.get(req.ip) || []).filter(t => n - t < 6e5); a.push(n); hits.set(req.ip, a);
  a.length > 30 ? res.status(429).json({ error: 'Juda ko‘p urinish. Bir necha daqiqadan so‘ng urinib ko‘ring' }) : next(); };

// Ovoz berishni ketma-ket bajaramiz, shunda hash zanjiri hech qachon "shoxlanmaydi"
let chain = Promise.resolve();
const serial = fn => { const r = chain.then(fn); chain = r.catch(() => {}); return r; };

// MUHIM: haqiqiy shaxsni tasdiqlash uchun bu yerga OneID / MyID integratsiyasi ulanadi.
async function verifyIdentity({ passport, pinfl, birthDate }) { return true; }

function savePhoto(d) {
  const m = /^data:image\/(png|jpeg|webp);base64,(.+)$/.exec(d || ''); if (!m) throw bad('Rasm formati noto‘g‘ri');
  const buf = Buffer.from(m[2], 'base64'); if (buf.length > 1.5e6) throw bad('Rasm 1.5 MB dan oshmasin');
  const f = crypto.randomBytes(8).toString('hex') + '.' + (m[1] === 'jpeg' ? 'jpg' : m[1]);
  fs.writeFileSync(path.join(UP, f), buf); return '/uploads/' + f;
}
const rmPhoto = p => { if (p && p.startsWith('/uploads/')) fs.unlink(path.join(__dirname, 'public', p), () => {}); };
const me = u => ({ id: u.id, name: u.name, email: u.email, role: u.role, passportMask: u.passportMask, pinflMask: u.pinflMask, birthDate: u.birthDate, createdAt: u.createdAt });

/* ---------- AUTH ---------- */
app.post('/api/auth/register', limit, wrap(async (req, res) => {
  const { name, email, password, birthDate } = req.body, P = norm(req.body.passport), F = norm(req.body.pinfl);
  if (!name || !email || !password) throw bad('Barcha maydonlarni to‘ldiring');
  if (password.length < 6) throw bad('Parol kamida 6 belgi bo‘lsin');
  if (!/^[A-Z]{2}\d{7}$/.test(P)) throw bad('Pasport AA1234567 ko‘rinishida bo‘lsin');
  if (!/^\d{14}$/.test(F)) throw bad('JShShIR 14 ta raqamdan iborat bo‘lsin');
  const bd = new Date(birthDate);
  if (isNaN(bd) || (Date.now() - bd) / 31557600000 < 18) throw bad('Ovoz berish uchun 18 yosh to‘lgan bo‘lishi kerak');
  if (!(await verifyIdentity({ passport: P, pinfl: F, birthDate: bd }))) throw bad('Shaxs tasdiqlanmadi');
  const passportHash = hashId(P), pinflHash = hashId(F);
  if (await prisma.user.findUnique({ where: { passportHash } })) throw bad('Bu pasport bilan allaqachon ro‘yxatdan o‘tilgan', 409);
  if (await prisma.user.findUnique({ where: { pinflHash } })) throw bad('Bu JShShIR bilan allaqachon ro‘yxatdan o‘tilgan', 409);
  if (await prisma.user.findUnique({ where: { email } })) throw bad('Bu email band', 409);
  try {
    const user = await prisma.user.create({ data: { name: name.trim(), email, password: await bcrypt.hash(password, 10), passportHash, pinflHash,
      passportMask: P.slice(0, 2) + '***' + P.slice(-4), pinflMask: F.slice(0, 3) + '********' + F.slice(-3), birthDate: bd } });
    res.json({ token: sign(user), user: me(user) });
  } catch (e) { if (e.code === 'P2002') throw bad('Bu ma’lumotlar bilan allaqachon ro‘yxatdan o‘tilgan', 409); throw e; }
}));

app.post('/api/auth/login', limit, wrap(async (req, res) => {
  const user = await prisma.user.findUnique({ where: { email: req.body.email || '' } });
  if (!user || !(await bcrypt.compare(req.body.password || '', user.password))) throw bad('Email yoki parol noto‘g‘ri', 401);
  res.json({ token: sign(user), user: me(user) });
}));

app.get('/api/me', auth, wrap(async (req, res) => {
  const u = await prisma.user.findUnique({ where: { id: req.user.id } }); if (!u) throw bad('Foydalanuvchi topilmadi', 401); res.json(me(u));
}));
app.put('/api/me', auth, wrap(async (req, res) => {
  if (!req.body.name?.trim()) throw bad('Ismni kiriting');
  res.json(me(await prisma.user.update({ where: { id: req.user.id }, data: { name: req.body.name.trim() } })));
}));
app.put('/api/me/password', auth, wrap(async (req, res) => {
  const u = await prisma.user.findUnique({ where: { id: req.user.id } });
  if (!(await bcrypt.compare(req.body.oldPassword || '', u.password))) throw bad('Joriy parol noto‘g‘ri');
  if ((req.body.newPassword || '').length < 6) throw bad('Yangi parol kamida 6 belgi bo‘lsin');
  await prisma.user.update({ where: { id: u.id }, data: { password: await bcrypt.hash(req.body.newPassword, 10) } }); res.json({ ok: true });
}));
app.get('/api/me/votes', auth, wrap(async (req, res) => {
  const vs = await prisma.vote.findMany({ where: { userId: req.user.id }, orderBy: { createdAt: 'desc' }, include: { election: true, candidate: true } });
  res.json(await Promise.all(vs.map(async v => ({ receipt: v.receipt, hash: v.hash, createdAt: v.createdAt, election: v.election.title, electionId: v.electionId,
    status: statusOf(v.election), candidate: { name: v.candidate.name, party: v.candidate.party, photo: v.candidate.photo }, qr: await qr(v.receipt) }))));
}));

/* ---------- OMMAVIY: saylovlar, tekshirish, daftar ---------- */
app.get('/api/public/stats', wrap(async (req, res) => {
  const [users, elections, votes] = await Promise.all([prisma.user.count({ where: { role: 'USER' } }), prisma.election.count(), prisma.vote.count()]);
  res.json({ users, elections, votes });
}));
app.get('/api/public/elections', wrap(async (req, res) => {
  const list = await prisma.election.findMany({ orderBy: { startsAt: 'asc' }, include: { _count: { select: { candidates: true, votes: true } } } });
  res.json(list.map(e => ({ id: e.id, title: e.title, description: e.description, startsAt: e.startsAt, endsAt: e.endsAt, status: statusOf(e), candidates: e._count.candidates, votes: e._count.votes })));
}));
app.get('/api/public/elections/:id', optAuth, wrap(async (req, res) => {
  const id = +req.params.id;
  const e = await prisma.election.findUnique({ where: { id }, include: { candidates: { orderBy: { id: 'asc' }, include: { _count: { select: { votes: true } } } } } });
  if (!e) throw bad('Saylov topilmadi', 404);
  const status = statusOf(e), show = status === 'ended' || req.user?.role === 'ADMIN';
  const my = req.user ? await prisma.vote.findUnique({ where: { userId_electionId: { userId: req.user.id, electionId: id } } }) : null;
  res.json({ id, title: e.title, description: e.description, startsAt: e.startsAt, endsAt: e.endsAt, status, showResults: show,
    myVote: my?.candidateId ?? null, myReceipt: my?.receipt ?? null,
    candidates: e.candidates.map(c => ({ id: c.id, name: c.name, party: c.party, bio: c.bio, photo: c.photo, votes: show ? c._count.votes : null })) });
}));

app.get('/api/verify/:code', wrap(async (req, res) => {
  const v = await prisma.vote.findUnique({ where: { receipt: req.params.code.trim().toUpperCase() }, include: { events: { orderBy: { stage: 'asc' } }, election: true } });
  if (!v) throw bad('Bunday ovoz kodi topilmadi', 404);
  const linked = v.prevHash === genesis(v.electionId) || !!(await prisma.vote.findFirst({ where: { electionId: v.electionId, hash: v.prevHash } }));
  const ended = statusOf(v.election) === 'ended';
  res.json({ receipt: v.receipt, election: v.election.title, createdAt: v.createdAt, hash: v.hash, prevHash: v.prevHash, integrity: voteHash(v, v.prevHash) === v.hash && linked,
    events: [...v.events.map(x => ({ stage: x.stage, label: x.label, at: x.createdAt })), ...(ended ? [{ stage: 5, label: 'Yakuniy hisobga kiritildi', at: v.election.endsAt }] : [])] });
}));

app.get('/api/ledger/:id', wrap(async (req, res) => {
  const id = +req.params.id;
  const vs = await prisma.vote.findMany({ where: { electionId: id }, orderBy: { id: 'asc' }, select: { hash: true, prevHash: true, createdAt: true } });
  const linked = vs.every((v, i) => v.prevHash === (i ? vs[i - 1].hash : genesis(id)));
  res.json({ count: vs.length, linked, entries: vs.map((v, i) => ({ n: i + 1, ...v })).slice(-50).reverse() });
}));

/* ---------- OVOZ BERISH (algoritm o'zgarmagan: 1 foydalanuvchi + 1 pasport = 1 ovoz) ---------- */
app.post('/api/elections/:id/vote', auth, wrap(async (req, res) => {
  if (req.user.role !== 'USER') throw bad('Administrator ovoz bera olmaydi', 403);
  const id = +req.params.id, cid = +req.body.candidateId;
  const [e, u] = await Promise.all([prisma.election.findUnique({ where: { id }, include: { candidates: true } }), prisma.user.findUnique({ where: { id: req.user.id } })]);
  if (!e) throw bad('Saylov topilmadi', 404);
  if (statusOf(e) !== 'active') throw bad('Saylov hozir faol emas');
  if (!e.candidates.some(c => c.id === cid)) throw bad('Nomzod noto‘g‘ri');
  try {
    const v = await serial(() => prisma.$transaction(async tx => {
      const last = await tx.vote.findFirst({ where: { electionId: id }, orderBy: { id: 'desc' } });
      const prevHash = last ? last.hash : genesis(id), receipt = 'EV-' + crypto.randomBytes(6).toString('hex').toUpperCase(), createdAt = new Date();
      const base = { electionId: id, candidateId: cid, receipt, createdAt };
      const vote = await tx.vote.create({ data: { ...base, userId: u.id, passportHash: u.passportHash, prevHash, hash: voteHash(base, prevHash) } });
      for (let stage = 0; stage < STAGES.length; stage++) await tx.voteEvent.create({ data: { voteId: vote.id, stage, label: STAGES[stage] } });
      return vote;
    }));
    res.json({ receipt: v.receipt, hash: v.hash, createdAt: v.createdAt, qr: await qr(v.receipt) });
  } catch (err) { if (err.code === 'P2002') throw bad('Siz (yoki shu pasport) bu saylovda allaqachon ovoz bergansiz', 409); throw err; }
}));

/* ---------- ADMIN CRUD ---------- */
const A = [auth, admin];
const elData = b => {
  if (!b.title?.trim() || !b.startsAt || !b.endsAt) throw bad('Nom va sanalarni kiriting');
  const s = new Date(b.startsAt), e = new Date(b.endsAt); if (isNaN(s) || isNaN(e) || e <= s) throw bad('Tugash sanasi boshlanishdan keyin bo‘lsin');
  return { title: b.title.trim(), description: b.description || '', startsAt: s, endsAt: e };
};
app.get('/api/admin/users', ...A, wrap(async (req, res) => {
  const us = await prisma.user.findMany({ orderBy: { createdAt: 'desc' }, include: { _count: { select: { votes: true } } } });
  res.json(us.map(u => ({ ...me(u), votes: u._count.votes })));
}));
app.get('/api/admin/events', ...A, wrap(async (req, res) => { // jonli oqim: kim emas, faqat bosqichlar
  const ev = await prisma.voteEvent.findMany({ orderBy: { id: 'desc' }, take: 30, include: { vote: { select: { receipt: true, election: { select: { title: true } } } } } });
  res.json(ev.map(x => ({ receipt: x.vote.receipt, election: x.vote.election.title, label: x.label, stage: x.stage, at: x.createdAt })));
}));
app.post('/api/admin/elections', ...A, wrap(async (req, res) => res.json(await prisma.election.create({ data: elData(req.body) }))));
app.put('/api/admin/elections/:id', ...A, wrap(async (req, res) => res.json(await prisma.election.update({ where: { id: +req.params.id }, data: elData(req.body) }))));
app.delete('/api/admin/elections/:id', ...A, wrap(async (req, res) => {
  const id = +req.params.id;
  if (await prisma.vote.count({ where: { electionId: id } })) throw bad('Ovoz berilgan saylovni o‘chirib bo‘lmaydi (shaffoflik daftari buziladi)', 409);
  const cs = await prisma.candidate.findMany({ where: { electionId: id } }); cs.forEach(c => rmPhoto(c.photo));
  await prisma.election.delete({ where: { id } }); res.json({ ok: true });
}));
app.post('/api/admin/elections/:id/candidates', ...A, wrap(async (req, res) => {
  const { name, party, bio, photoData } = req.body; if (!name?.trim()) throw bad('Nomzod ismini kiriting');
  res.json(await prisma.candidate.create({ data: { name: name.trim(), party: party || '', bio: bio || '', photo: photoData ? savePhoto(photoData) : null, electionId: +req.params.id } }));
}));
app.put('/api/admin/candidates/:id', ...A, wrap(async (req, res) => {
  const id = +req.params.id, c = await prisma.candidate.findUnique({ where: { id } }); if (!c) throw bad('Nomzod topilmadi', 404);
  const { name, party, bio, photoData, removePhoto } = req.body; if (!name?.trim()) throw bad('Nomzod ismini kiriting');
  let photo = c.photo; if (photoData) { photo = savePhoto(photoData); rmPhoto(c.photo); } else if (removePhoto) { rmPhoto(c.photo); photo = null; }
  res.json(await prisma.candidate.update({ where: { id }, data: { name: name.trim(), party: party || '', bio: bio || '', photo } }));
}));
app.delete('/api/admin/candidates/:id', ...A, wrap(async (req, res) => {
  const id = +req.params.id;
  if (await prisma.vote.count({ where: { candidateId: id } })) throw bad('Ovoz olgan nomzodni o‘chirib bo‘lmaydi', 409);
  const c = await prisma.candidate.findUnique({ where: { id } }); if (c) rmPhoto(c.photo);
  await prisma.candidate.delete({ where: { id } }); res.json({ ok: true });
}));

app.listen(process.env.PORT || 3000, () => console.log(`Server: http://localhost:${process.env.PORT || 3000}`));
