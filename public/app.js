const $ = (s, r = document) => r.querySelector(s), app = $('#app');
let user = null, token = localStorage.getItem('token'), adminTab = 'overview', elTab = 'upcoming';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = d => new Date(d).toLocaleString('uz-UZ', { dateStyle: 'medium', timeStyle: 'short' });
const loc = d => { d = new Date(d); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16); };
const wait = ms => new Promise(r => setTimeout(r, ms));
const LBL = { active: 'Faol', upcoming: 'Rejalashtirilgan', ended: 'Yakunlangan' };
const STEPS = [['Ovoz yuborildi', 'Tanlov tizimga yuborildi'], ['Tizim ovozni qabul qildi', 'Qabul qilish tasdiqlanmoqda'], ['Ovoz yaxlitligi tekshirildi', 'Raqamli nazorat kodi (hash) yaratildi'], ['QR tasdiqlash kodi yaratildi', 'Tekshirish uchun noyob QR kod'], ['Ovoz muvaffaqiyatli saqlandi', 'Jarayon yakunlandi']];

function toast(m) { const t = $('#toast'); t.textContent = m; t.className = 'show'; setTimeout(() => t.className = '', 2800); }
async function api(url, method = 'GET', body) {
  const r = await fetch('/api' + url, { method, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) }, body: body && JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { if (r.status === 401 && token) logout(true); throw new Error(d.error || 'Xatolik'); }
  return d;
}
const fd = f => Object.fromEntries(new FormData(f));
const initials = n => esc(n.split(' ').map(x => x[0]).slice(0, 2).join(''));
const avatar = c => `<div class="avatar">${c.photo ? `<img src="${esc(c.photo)}" alt="${esc(c.name)}">` : initials(c.name)}</div>`;
const short = h => h.slice(0, 14) + '…';
function readPhoto(file) { // rasmni 480px gacha kichraytirib base64 qiladi
  return new Promise((ok, no) => { if (!file || !file.size) return ok(null); const img = new Image(), u = URL.createObjectURL(file);
    img.onload = () => { const k = Math.min(1, 480 / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = img.width * k; c.height = img.height * k;
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); ok(c.toDataURL('image/jpeg', .85)); URL.revokeObjectURL(u); };
    img.onerror = () => no(new Error('Rasm o‘qilmadi')); img.src = u; });
}
function logout(silent) { token = user = null; localStorage.removeItem('token'); renderNav(); location.hash = '#/login'; if (silent !== true) toast('Tizimdan chiqdingiz'); }
function renderNav() {
  const h = location.hash || '#/', on = p => (h === p || h.startsWith(p + '/')) ? 'on' : '';
  $('#nav').innerHTML = `<a class="${h === '#/' ? 'on' : ''}" href="#/">Bosh sahifa</a><a class="${on('#/election')}" href="#/vote">Ovoz berish</a><a class="${on('#/elections')}" href="#/elections">Saylovlar</a>
    <a class="${on('#/verify')}" href="#/verify">Tekshirish</a><a class="${on('#/about')}" href="#/about">Biz haqimizda</a>` +
    (user ? `${user.role === 'ADMIN' ? `<a class="${on('#/admin')}" href="#/admin">Admin</a>` : `<a class="${on('#/profile')}" href="#/profile">Profil</a>`}<button id="out">Chiqish</button>`
      : `<a href="#/login">Kirish</a><a class="pill" href="#/register">Ro‘yxatdan o‘tish</a>`);
  $('#out')?.addEventListener('click', () => logout());
}
const eCard = e => `<div class="ecard"><div><h3>${esc(e.title)}<span class="tag ${e.status}">${LBL[e.status]}</span></h3><p class="meta">${esc(e.description)}</p>
  <p class="meta">📅 ${fmt(e.startsAt)} — ${fmt(e.endsAt)} · ${e.candidates} nomzod · ${e.votes} ovoz</p></div>
  <a class="${e.status === 'active' ? 'primary' : 'secondary'} small" href="#/election/${e.id}">${e.status === 'active' ? 'Ovoz berish' : 'Batafsil'}</a></div>`;

/* ---------- Sahifalar ---------- */
async function home() {
  const [els, st] = await Promise.all([api('/public/elections'), api('/public/stats')]), act = els.filter(e => e.status === 'active');
  app.innerHTML = `<section class="hero"><div><p class="badge">SHAFFOF OVOZ BERISH TIZIMI</p><h1>Ovozingizni bering va uning yo‘lini o‘zingiz kuzating</h1>
    <p>Har bir ovoz uchun noyob kod, QR tasdiq va ochiq daftar yaratiladi. Ishonch — tekshirish imkoniyatidan boshlanadi.</p>
    <a class="primary" href="#/vote">Ovoz berishni boshlash</a></div><div class="shield">🔐<br><span>SHAFFOF<br>VA XAVFSIZ</span></div></section>
    <div class="stats"><div><b>${st.users}</b>ro‘yxatdan o‘tgan fuqaro</div><div><b>${st.elections}</b>saylov</div><div><b>${st.votes}</b>qabul qilingan ovoz</div></div>
    <section><div class="section-title"><h2>Hozir faol saylovlar</h2></div>${act.map(eCard).join('') || '<p class="meta" style="text-align:center">Hozir faol saylov yo‘q. <a href="#/elections">Rejalashtirilganlarni ko‘ring</a>.</p>'}</section>
    <section><div class="section-title"><h2>Nega bu tizimga ishonish mumkin?</h2></div><div class="cols3">
    <div class="box"><h3>🪪 1 pasport — 1 ovoz</h3><p>Pasport va JShShIR bir marta ro‘yxatdan o‘tadi, bazada faqat himoyalangan xesh saqlanadi. Takroriy akkaunt orqali ovozni ko‘paytirib bo‘lmaydi.</p></div>
    <div class="box"><h3>🔎 Jarayonni kuzatish</h3><p>Ovoz 5 bosqichdan o‘tadi va har bir bosqich vaqti bilan yoziladi. Saylov tugagach “yakuniy hisobga kiritildi” bosqichi qo‘shiladi.</p></div>
    <div class="box"><h3>📒 Ochiq daftar va QR</h3><p>Ovozlar zanjirband hash daftarida turadi. QR kodni skanerlab, ovozingiz o‘zgarmaganini istalgan vaqt tekshirasiz.</p></div></div></section>`;
}

async function electionsPage() {
  const els = await api('/public/elections'), list = els.filter(e => e.status === elTab);
  app.innerHTML = `<div class="section-title"><h2>Saylovlar</h2><p>Rejalashtirilgan, faol va yakunlangan saylovlar</p></div>
    <div class="tabs">${['upcoming', 'active', 'ended'].map(t => `<button data-tab="${t}" class="${t === elTab ? 'on' : ''}">${LBL[t]} (${els.filter(e => e.status === t).length})</button>`).join('')}</div>
    ${list.map(eCard).join('') || '<p class="meta">Bu bo‘limda saylov yo‘q.</p>'}`;
  app.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { elTab = b.dataset.tab; electionsPage(); });
}

async function votePage() {
  const act = (await api('/public/elections')).filter(e => e.status === 'active');
  if (act.length === 1) return location.replace('#/election/' + act[0].id);
  app.innerHTML = `<div class="section-title"><h2>Ovoz berish</h2><p>Faol saylovni tanlang</p></div>${act.map(eCard).join('') || '<p class="meta" style="text-align:center">Hozir faol saylov yo‘q.</p>'}`;
}

async function electionPage(id) {
  const e = await api('/public/elections/' + id), canVote = e.status === 'active' && user?.role === 'USER' && !e.myVote;
  const total = e.candidates.reduce((s, c) => s + (c.votes || 0), 0); let sel = null;
  app.innerHTML = `<p><a href="#/elections">← Barcha saylovlar</a></p><div class="section-title"><h2>${esc(e.title)}<span class="tag ${e.status}">${LBL[e.status]}</span></h2><p>${esc(e.description)}</p><p class="meta">📅 ${fmt(e.startsAt)} — ${fmt(e.endsAt)}</p></div>
    ${e.myVote ? `<p class="ok2" style="display:block;text-align:center">✅ Siz ovoz bergansiz. Kod: ${esc(e.myReceipt)} · <a href="#/verify/${esc(e.myReceipt)}">Tekshirish</a></p>` : ''}
    ${e.status === 'upcoming' ? '<p class="meta" style="text-align:center">Saylov hali boshlanmagan.</p>' : ''}
    <div class="candidates" id="cl">${e.candidates.map(c => `<div class="candidate ${c.id === e.myVote ? 'selected' : ''}" data-id="${c.id}">${avatar(c)}<h3>${esc(c.name)}</h3><p class="party">${esc(c.party)}</p><p class="bio">${esc(c.bio)}</p>
      ${c.votes !== null ? `<div class="bar-wrap" style="width:100%;margin-top:10px"><div class="bar" style="width:${total ? c.votes / total * 100 : 0}%"></div></div><small>${c.votes} ta ovoz${total ? ' · ' + (c.votes / total * 100).toFixed(1) + '%' : ''}</small>` : ''}</div>`).join('') || '<p class="meta">Nomzodlar hali e’lon qilinmagan.</p>'}</div>
    <div class="vote-action">${canVote ? '<button id="vb" class="primary" disabled>Nomzodni tanlang</button>' : e.status === 'active' && !user ? '<a class="primary" href="#/login">Ovoz berish uchun tizimga kiring</a>' : ''}
      ${e.status === 'active' && !e.showResults ? '<p class="meta">Natijalar saylov tugagach e’lon qilinadi.</p>' : ''}</div>
    <section id="process" class="hidden"><div class="section-title"><h2>Ovozingiz qabul qilinish jarayoni</h2><p>Bosqichlarni kuzating</p></div><div class="steps">
      ${STEPS.map((s, i) => `<div class="step" data-i="${i}"><span>${i + 1}</span><div><b>${s[0]}</b><small>${s[1]}</small></div></div>`).join('')}</div>
      <div id="done" class="success-box hidden"></div></section>`;
  if (!canVote) return;
  const vb = $('#vb');
  app.querySelectorAll('.candidate').forEach(card => card.onclick = () => { sel = e.candidates.find(c => c.id == card.dataset.id);
    app.querySelectorAll('.candidate').forEach(x => x.classList.remove('selected')); card.classList.add('selected'); vb.disabled = false; vb.textContent = `${sel.name} uchun ovoz berish`; });
  vb.onclick = async () => {
    if (!sel || !confirm(`${sel.name} uchun ovoz berasizmi? Keyin o‘zgartirib bo‘lmaydi.`)) return;
    vb.disabled = true; $('#process').classList.remove('hidden'); $('#process').scrollIntoView({ behavior: 'smooth' });
    const steps = app.querySelectorAll('.step'), call = api(`/elections/${id}/vote`, 'POST', { candidateId: sel.id }).catch(x => x);
    for (let i = 0; i < steps.length; i++) {
      steps[i].classList.add('active'); await wait(850);
      if (i === 0) { const r = await call; if (r instanceof Error) { steps[0].classList.replace('active', 'err'); toast(r.message); vb.disabled = false; return; } }
      steps[i].classList.replace('active', 'done');
    }
    const r = await call;
    $('#done').classList.remove('hidden');
    $('#done').innerHTML = `<h2>✅ Ovozingiz qabul qilindi!</h2><p><b>Ovoz kodi:</b></p><p class="receipt">${esc(r.receipt)}</p><p class="meta">Hash: ${esc(short(r.hash))}</p>
      <div id="qrcode"><img src="${r.qr}" alt="QR kod" width="200" height="200"></div><p class="meta">QR ni skanerlab yoki kodni kiritib, ovoz yo‘lini istalgan vaqt tekshiring.</p>
      <a class="primary small" href="#/verify/${esc(r.receipt)}">Ovozni tekshirish</a> <a class="secondary small" href="#/profile">Profilga o‘tish</a>`;
    $('#done').scrollIntoView({ behavior: 'smooth' });
  };
}

async function verifyPage(code) {
  const els = await api('/public/elections');
  app.innerHTML = `<div class="section-title"><h2>Ovozni tekshirish</h2><p>Ovoz kodini kiriting yoki QR ni skanerlang. Kimga ovoz berilgani ko‘rsatilmaydi.</p></div>
    <form id="vf" class="narrow" style="display:flex;gap:10px;margin:0 auto 20px"><input name="code" placeholder="Masalan: EV-A1B2C3D4E5F6" value="${esc(code || '')}" required><button class="primary">Tekshirish</button></form>
    <div id="vr"></div>
    <section><div class="section-title"><h2>Ochiq shaffoflik daftari</h2><p>Har bir ovozning hashi oldingisiga bog‘langan. Birortasi o‘zgarsa, zanjir uziladi.</p></div>
    <div class="narrow" style="margin:0 auto 16px"><select id="le">${els.map(e => `<option value="${e.id}">${esc(e.title)}</option>`).join('')}</select></div><div id="lg"></div></section>`;
  const check = async c => { try { const v = await api('/verify/' + encodeURIComponent(c));
    $('#vr').innerHTML = `<div class="box narrow"><h3>${v.integrity ? '<span class="ok2">✅ Ovoz yaxlit va daftarda mavjud</span>' : '<span class="bad2">❌ Yaxlitlik buzilgan</span>'}</h3>
      <p><b>${esc(v.election)}</b><br><span class="meta">Qabul qilingan: ${fmt(v.createdAt)}</span></p><div class="steps" style="max-width:none">${v.events.map(x => `<div class="step done"><span>${x.stage + 1}</span><div><b>${esc(x.label)}</b><small>${fmt(x.at)}</small></div></div>`).join('')}</div>
      <p class="meta">Hash:</p><p class="receipt">${esc(v.hash)}</p><p class="meta">Oldingi hash:</p><p class="receipt">${esc(v.prevHash)}</p></div>`;
  } catch (x) { $('#vr').innerHTML = `<p class="bad" style="text-align:center">❌ ${esc(x.message)}</p>`; } };
  $('#vf').onsubmit = ev => { ev.preventDefault(); location.hash = '#/verify/' + fd(ev.target).code.trim(); };
  if (code) check(code);
  const ledger = async () => { if (!$('#le').value) return $('#lg').innerHTML = ''; const l = await api('/ledger/' + $('#le').value);
    $('#lg').innerHTML = `<p style="text-align:center">${l.count} ta yozuv · ${l.linked ? '<span class="ok2">zanjir butun</span>' : '<span class="bad2">zanjir uzilgan!</span>'}</p>
      <div class="box scroll"><table class="table"><tr><th>№</th><th>Hash</th><th>Oldingi hash</th><th>Vaqt</th></tr>${l.entries.map(x => `<tr><td>${x.n}</td><td>${short(x.hash)}</td><td>${short(x.prevHash)}</td><td>${fmt(x.createdAt)}</td></tr>`).join('') || '<tr><td colspan=4>Hali ovoz yo‘q</td></tr>'}</table></div>`; };
  $('#le').onchange = ledger; ledger();
}

function aboutPage() {
  app.innerHTML = `<div class="section-title"><h2>Biz haqimizda</h2><p>Davlatga ishonch shaffoflikdan boshlanadi</p></div>
    <div class="box"><h3>Maqsadimiz</h3><p>Saylovni faqat internetga ko‘chirish yetarli emas. eVote — fuqaro o‘z ovozining qabul qilinganini, o‘zgartirilmaganini va hisobga olinganini <b>o‘zi tekshira oladigan</b> tizim. Shaffoflik fuqaroning davlatga bo‘lgan ishonchini mustahkamlaydi.</p></div>
    <div class="cols3"><div class="box"><h3>Bitta shaxs — bitta ovoz</h3><p>Pasport va JShShIR yagona; takroriy ro‘yxatdan o‘tish bloklanadi, ovoz esa foydalanuvchi va pasport bo‘yicha bazada ikki marta cheklanadi.</p></div>
    <div class="box"><h3>Ko‘rinadigan yo‘l</h3><p>Ovoz yuborilgandan hisobga kiritilgunicha bosqichlar vaqti bilan yoziladi va tekshirish sahifasida ochiq turadi.</p></div>
    <div class="box"><h3>Ochiq daftar</h3><p>Har ovoz hashi oldingisiga bog‘lanadi. QR orqali har kim yozuvning o‘zgarmaganini tekshiradi, ovoz sirliligi saqlanadi.</p></div></div>
    <div class="box"><h3>Ovoz sirliligi</h3><p>Ochiq daftarda nomzod yoki shaxs ko‘rsatilmaydi. Natijalar saylov tugagach e’lon qilinadi.</p></div>`;
}

function authPage(mode) {
  const reg = mode === 'register';
  app.innerHTML = `<div class="box narrow"><h2>${reg ? 'Ro‘yxatdan o‘tish' : 'Tizimga kirish'}</h2><form id="f">
    ${reg ? `<label>Ism-familiya<input name="name" required></label><div class="grid2"><label>Pasport (AA1234567)<input name="passport" maxlength="9" pattern="[A-Za-z]{2}[0-9]{7}" required></label>
    <label>JShShIR (14 raqam)<input name="pinfl" maxlength="14" pattern="[0-9]{14}" inputmode="numeric" required></label></div><label>Tug‘ilgan sana<input type="date" name="birthDate" required></label>` : ''}
    <label>Email<input name="email" type="email" required></label><label>Parol<input name="password" type="password" minlength="6" required></label>
    ${reg ? '<label style="display:flex;gap:8px;align-items:flex-start"><input type="checkbox" required> Ma’lumotlarim to‘g‘riligini tasdiqlayman. Bitta pasportga faqat bitta akkaunt ochiladi.</label>' : ''}
    <button class="primary">${reg ? 'Ro‘yxatdan o‘tish' : 'Kirish'}</button></form>
    <p class="meta">${reg ? 'Akkauntingiz bormi? <a href="#/login">Kirish</a>' : 'Akkaunt yo‘qmi? <a href="#/register">Ro‘yxatdan o‘ting</a>'}</p></div>`;
  $('#f').onsubmit = async ev => { ev.preventDefault(); try { const d = await api('/auth/' + mode, 'POST', fd(ev.target)); token = d.token; user = d.user; localStorage.setItem('token', token); renderNav(); location.hash = d.user.role === 'ADMIN' ? '#/admin' : '#/profile'; } catch (x) { toast(x.message); } };
}

async function profilePage() {
  const [u, vs] = await Promise.all([api('/me'), api('/me/votes')]); user = u; renderNav();
  app.innerHTML = `<div class="section-title"><h2>Mening profilim</h2></div><div class="cols3" style="grid-template-columns:1fr 1fr">
    <div class="box"><h3>Shaxsiy ma’lumotlar</h3><form id="pf"><label>Ism-familiya<input name="name" value="${esc(u.name)}" required></label>
      <p class="meta">Email: <b>${esc(u.email)}</b><br>Pasport: <b>${esc(u.passportMask)}</b><br>JShShIR: <b>${esc(u.pinflMask)}</b><br>Tug‘ilgan sana: <b>${new Date(u.birthDate).toLocaleDateString('uz-UZ')}</b><br>Ro‘yxatdan o‘tgan: <b>${fmt(u.createdAt)}</b></p><button class="primary small">Saqlash</button></form></div>
    <div class="box"><h3>Parolni almashtirish</h3><form id="pw"><label>Joriy parol<input type="password" name="oldPassword" required></label><label>Yangi parol<input type="password" name="newPassword" minlength="6" required></label><button class="secondary small">Almashtirish</button></form></div></div>
  <div class="box"><h3>Ovoz berish tarixi (${vs.length})</h3>${vs.map(v => `<div class="hist">${avatar(v.candidate)}<div><b>${esc(v.election)}</b><span class="tag ${v.status}">${LBL[v.status]}</span><br>Ovoz: <b>${esc(v.candidate.name)}</b> (${esc(v.candidate.party)})<br>
    <span class="meta">${fmt(v.createdAt)} · <a href="#/verify/${esc(v.receipt)}">${esc(v.receipt)}</a></span></div>
    <details><summary>QR kod</summary><img src="${v.qr}" width="150" height="150" alt="QR"></details></div>`).join('') || '<p class="meta">Siz hali ovoz bermagansiz. <a href="#/vote">Ovoz berish</a></p>'}</div>`;
  $('#pf').onsubmit = async ev => { ev.preventDefault(); try { user = await api('/me', 'PUT', fd(ev.target)); renderNav(); toast('Saqlandi'); } catch (x) { toast(x.message); } };
  $('#pw').onsubmit = async ev => { ev.preventDefault(); try { await api('/me/password', 'PUT', fd(ev.target)); ev.target.reset(); toast('Parol almashtirildi'); } catch (x) { toast(x.message); } };
}

/* ---------- Admin ---------- */
const elForm = (e = {}, act = 'newEl') => `<form data-act="${act}" data-id="${e.id || ''}"><label>Nomi<input name="title" value="${esc(e.title || '')}" required></label><label>Tavsif<textarea name="description" rows="2">${esc(e.description || '')}</textarea></label>
  <div class="grid2"><label>Boshlanishi<input type="datetime-local" name="startsAt" value="${loc(e.startsAt || Date.now())}" required></label><label>Tugashi<input type="datetime-local" name="endsAt" value="${loc(e.endsAt || Date.now() + 7 * 864e5)}" required></label></div><button class="primary small">Saqlash</button></form>`;
const candForm = (c = {}, act = 'addCand', eid = '') => `<form data-act="${act}" data-id="${c.id || eid}"><div class="grid2"><label>Ism<input name="name" value="${esc(c.name || '')}" required></label><label>Partiya / yo‘nalish<input name="party" value="${esc(c.party || '')}"></label></div>
  <label>Izoh (dastur, tajriba)<textarea name="bio" rows="2">${esc(c.bio || '')}</textarea></label><label>Rasm<input type="file" name="photo" accept="image/png,image/jpeg,image/webp"></label>
  ${c.photo ? '<label style="display:flex;gap:8px"><input type="checkbox" name="removePhoto" value="1"> Rasmni o‘chirish</label>' : ''}<button class="secondary small">Saqlash</button></form>`;

async function adminPage() {
  if (user?.role !== 'ADMIN') return location.hash = '#/';
  let body = '';
  if (adminTab === 'overview') {
    const [st, ev] = await Promise.all([api('/public/stats'), api('/admin/events')]);
    body = `<div class="stats"><div><b>${st.users}</b>fuqaro</div><div><b>${st.elections}</b>saylov</div><div><b>${st.votes}</b>ovoz</div></div>
      <div class="box scroll"><h3>Ovoz oqimi (jonli, shaxssiz)</h3><table class="table"><tr><th>Kod</th><th>Saylov</th><th>Bosqich</th><th>Vaqt</th></tr>${ev.map(x => `<tr><td>${esc(x.receipt)}</td><td>${esc(x.election)}</td><td>${x.stage + 1}. ${esc(x.label)}</td><td>${fmt(x.at)}</td></tr>`).join('') || '<tr><td colspan=4>Hali ovoz yo‘q</td></tr>'}</table></div>`;
  } else if (adminTab === 'elections') {
    const els = await api('/public/elections'), full = await Promise.all(els.map(e => api('/public/elections/' + e.id)));
    body = `<div class="box"><h3>Yangi saylov</h3>${elForm()}</div>` + els.map((e, i) => `<div class="box"><div class="ecard" style="box-shadow:none;padding:0"><div><h3>${esc(e.title)}<span class="tag ${e.status}">${LBL[e.status]}</span></h3><span class="meta">${e.votes} ovoz</span></div>
      <button class="danger" data-del="el" data-id="${e.id}">O‘chirish</button></div><details><summary>Saylovni tahrirlash</summary>${elForm(e, 'editEl')}</details>
      <h4>Nomzodlar</h4>${full[i].candidates.map(c => `<div class="cand-row">${avatar(c)}<div style="flex:1"><b>${esc(c.name)}</b> <span class="meta">${esc(c.party)} · ${c.votes ?? 0} ovoz</span><br><span class="meta">${esc(c.bio)}</span></div>
        <button class="danger" data-del="cand" data-id="${c.id}">×</button><details style="width:100%"><summary>Tahrirlash</summary>${candForm(c, 'editCand')}</details></div>`).join('') || '<p class="meta">Nomzod yo‘q</p>'}
      <details><summary>+ Nomzod qo‘shish</summary>${candForm({}, 'addCand', e.id)}</details></div>`).join('');
  } else {
    const us = await api('/admin/users');
    body = `<div class="box scroll"><table class="table"><tr><th>Ism</th><th>Email</th><th>Pasport</th><th>Rol</th><th>Ovoz</th><th>Sana</th></tr>${us.map(u => `<tr><td>${esc(u.name)}</td><td>${esc(u.email)}</td><td>${esc(u.passportMask)}</td><td>${u.role}</td><td>${u.votes}</td><td>${fmt(u.createdAt)}</td></tr>`).join('')}</table></div>`;
  }
  app.innerHTML = `<div class="section-title"><h2>Admin panel</h2></div><div class="tabs">${[['overview', 'Umumiy'], ['elections', 'Saylovlar va nomzodlar'], ['users', 'Foydalanuvchilar']].map(t => `<button data-at="${t[0]}" class="${t[0] === adminTab ? 'on' : ''}">${t[1]}</button>`).join('')}</div>${body}`;
  app.querySelectorAll('[data-at]').forEach(b => b.onclick = () => { adminTab = b.dataset.at; adminPage(); });
}
const H = {
  newEl: f => api('/admin/elections', 'POST', fd(f)),
  editEl: f => api('/admin/elections/' + f.dataset.id, 'PUT', fd(f)),
  addCand: async f => api(`/admin/elections/${f.dataset.id}/candidates`, 'POST', { ...fd(f), photo: undefined, photoData: await readPhoto(f.photo.files[0]) }),
  editCand: async f => api('/admin/candidates/' + f.dataset.id, 'PUT', { ...fd(f), photo: undefined, photoData: await readPhoto(f.photo.files[0]), removePhoto: !!f.removePhoto?.checked })
};
app.addEventListener('submit', async ev => { const a = ev.target.dataset.act; if (!a || !H[a]) return; ev.preventDefault();
  try { await H[a](ev.target); toast('Saqlandi'); adminPage(); } catch (x) { toast(x.message); } });
app.addEventListener('click', async ev => { const b = ev.target.closest('[data-del]'); if (!b || !confirm('O‘chirishni tasdiqlaysizmi?')) return;
  try { await api(`/admin/${b.dataset.del === 'el' ? 'elections' : 'candidates'}/${b.dataset.id}`, 'DELETE'); toast('O‘chirildi'); adminPage(); } catch (x) { toast(x.message); } });

/* ---------- Router ---------- */
async function route() {
  const h = location.hash || '#/', [, p, a] = h.split('/'); renderNav();
  if (token && !user) { try { user = await api('/me'); renderNav(); } catch { } }
  if (['profile', 'admin'].includes(p) && !user) return location.hash = '#/login';
  if (['login', 'register'].includes(p) && user) return location.hash = user.role === 'ADMIN' ? '#/admin' : '#/profile';
  window.scrollTo(0, 0);
  try {
    if (!p) await home(); else if (p === 'vote') await votePage(); else if (p === 'elections') await electionsPage(); else if (p === 'election') await electionPage(a);
    else if (p === 'verify') await verifyPage(a); else if (p === 'about') aboutPage(); else if (p === 'login' || p === 'register') authPage(p);
    else if (p === 'profile') await profilePage(); else if (p === 'admin') await adminPage(); else await home();
  } catch (x) { toast(x.message); }
}
addEventListener('hashchange', route); route();
