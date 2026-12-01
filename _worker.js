// Klassroot server (Cloudflare Pages "_worker.js"). Keeps secrets and all money logic off the browser.
const E = new TextEncoder();
class Err extends Error { constructor(m, s = 400) { super(m); this.status = s; } }
const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const pick = (env, ...n) => { for (const k of n) for (const p of ['', 'VITE_', 'NEXT_PUBLIC_', 'PUBLIC_']) if (env[p + k]) return String(env[p + k]).trim(); return ''; };

function config(env) {
  let c = {};
  try { c = JSON.parse(env.FIREBASE_CONFIG || '{}'); } catch {}
  return {
    apiKey: pick(env, 'FIREBASE_API_KEY') || c.apiKey || '',
    authDomain: pick(env, 'FIREBASE_AUTH_DOMAIN') || c.authDomain || '',
    projectId: pick(env, 'FIREBASE_PROJECT_ID') || c.projectId || '',
    appId: pick(env, 'FIREBASE_APP_ID') || c.appId || '',
  };
}
function serviceAccount(env) {
  try { const s = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT || ''); if (s.client_email && s.private_key) return s; } catch {}
  if (env.FIREBASE_CLIENT_EMAIL && env.FIREBASE_PRIVATE_KEY) return { client_email: env.FIREBASE_CLIENT_EMAIL, private_key: env.FIREBASE_PRIVATE_KEY };
  return null;
}
const paystackKey = env => pick(env, 'PAYSTACK_SECRET_KEY', 'PAYSTACK_SECRET');
const pct = (v, d) => { const n = v === undefined || v === '' ? d : Number(v); return Number.isFinite(n) ? Math.min(90, Math.max(0, n)) : d; };

/* ---------- Firestore REST ---------- */
let cached = { token: '', exp: 0, who: '' };
const b64u = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function accessToken(env) {
  const sa = serviceAccount(env);
  if (!sa) throw new Err('Server is missing FIREBASE_SERVICE_ACCOUNT', 500);
  const now = Math.floor(Date.now() / 1000);
  if (cached.who === sa.client_email && cached.exp > now + 60) return cached.token;
  const pem = sa.private_key.replace(/\\n/g, '\n').replace(/-----[^-]+-----|\s/g, '');
  const key = await crypto.subtle.importKey('pkcs8', Uint8Array.from(atob(pem), c => c.charCodeAt(0)), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const part = o => b64u(E.encode(JSON.stringify(o)));
  const head = part({ alg: 'RS256', typ: 'JWT' }) + '.' + part({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/datastore', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 });
  const jwt = head + '.' + b64u(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, E.encode(head)));
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }) });
  const d = await r.json();
  if (!d.access_token) throw new Err('Could not sign in to Firebase with the service account', 500);
  cached = { token: d.access_token, exp: now + 3500, who: sa.client_email };
  return cached.token;
}
const enc = v => v === null || v === undefined ? { nullValue: null }
  : typeof v === 'boolean' ? { booleanValue: v }
  : typeof v === 'number' ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v })
  : typeof v === 'string' ? { stringValue: v }
  : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } }
  : { mapValue: { fields: encF(v) } };
const encF = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined).map(([k, v]) => [k, enc(v)]));
const dec = v => 'integerValue' in v ? Number(v.integerValue)
  : 'arrayValue' in v ? (v.arrayValue.values || []).map(dec)
  : 'mapValue' in v ? decF(v.mapValue.fields)
  : 'nullValue' in v ? null : Object.values(v)[0];
const decF = f => Object.fromEntries(Object.entries(f || {}).map(([k, v]) => [k, dec(v)]));
const doc = d => ({ ...decF(d.fields), id: d.name.split('/').pop() });

function database(env) {
  const root = `projects/${config(env).projectId}/databases/${env.FIRESTORE_DATABASE_ID || '(default)'}/documents`;
  const url = 'https://firestore.googleapis.com/v1/';
  async function call(path, body) {
    const r = await fetch(url + path, { method: body ? 'POST' : 'GET', headers: { authorization: 'Bearer ' + await accessToken(env), 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
    if (r.status === 404 && !body) return null;
    const d = await r.json();
    if (!r.ok) { const e = new Err('Database error. Please try again.', 500); e.code = r.status; console.log(JSON.stringify(d)); throw e; }
    return d;
  }
  const write = (path, data, create) => ({ update: { name: `${root}/${path}`, fields: encF((({ id, ...rest }) => rest)(data)) }, ...(create ? { currentDocument: { exists: false } } : {}) });
  const db = {
    async get(path, transaction) { const d = await call(`${root}/${path}${transaction ? '?transaction=' + encodeURIComponent(transaction) : ''}`); return d && doc(d); },
    async set(path, data) { await call(`${root}:commit`, { writes: [write(path, data)] }); return data; },
    async del(path) { await call(`${root}:commit`, { writes: [{ delete: `${root}/${path}` }] }); },
    async query(path, { where, order, limit = 300 } = {}) {
      const parts = path.split('/'), collectionId = parts.pop();
      const q = { from: [{ collectionId }], limit };
      if (where) q.where = { fieldFilter: { field: { fieldPath: where[0] }, op: 'EQUAL', value: enc(where[1]) } };
      if (order) q.orderBy = [{ field: { fieldPath: order }, direction: 'DESCENDING' }];
      const d = await call(`${[root, ...parts].join('/')}:runQuery`, { structuredQuery: q });
      return d.filter(x => x.document).map(x => doc(x.document));
    },
    // Atomic read-then-write. Reads must happen through t.get before the commit.
    async tx(fn) {
      for (let i = 0; ; i++) {
        const { transaction } = await call(`${root}:beginTransaction`, {});
        const writes = [];
        const out = await fn({
          get: p => db.get(p, transaction),
          set: (p, d) => writes.push(write(p, d)),
          create: (p, d) => writes.push(write(p, d, true)),
        });
        try { await call(`${root}:commit`, { writes, transaction }); return out; }
        catch (e) { if (e.code !== 409 || i >= 4) throw e; }
      }
    },
  };
  return db;
}

/* ---------- helpers ---------- */
const str = (v, max = 200, name) => { const s = String(v ?? '').trim().slice(0, max); if (name && !s) throw new Err(name + ' is required'); return s; };
const id = v => { const s = String(v ?? ''); if (!/^[A-Za-z0-9_-]{1,120}$/.test(s)) throw new Err('Invalid id'); return s; };
const link = v => { const s = str(v, 500); if (s && !/^https:\/\/[^\s"'<>]+$/.test(s)) throw new Err('Links must start with https://'); return s; };
const kobo = (naira, min, max) => { const k = Math.round(Number(naira) * 100); if (!Number.isFinite(k) || k < min * 100 || k > max * 100) throw new Err(`Amount must be between ₦${min} and ₦${max}`); return k; };
const newId = () => crypto.randomUUID().replace(/-/g, '').slice(0, 20);
const questions = list => (Array.isArray(list) ? list : []).slice(0, 100).map(q => {
  const options = (q.options || []).slice(0, 6).map(o => str(o, 300)).filter(Boolean);
  const answer = Number(q.answer);
  if (!str(q.q, 1000) || options.length < 2 || !Number.isInteger(answer) || answer < 0 || answer >= options.length) throw new Err('Each question needs text, 2 or more options and one correct answer');
  return { q: str(q.q, 1000), options, answer };
});
const hide = qs => (qs || []).map(({ q, options }) => ({ q, options }));
const grade = (qs, answers) => { const right = qs.filter((q, i) => Number(answers?.[i] ?? -1) === q.answer).length; return { right, total: qs.length, score: Math.round(100 * right / (qs.length || 1)) }; };
const newest = l => l.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

async function whoami(req, env) {
  const idToken = (req.headers.get('authorization') || '').replace(/^Bearer /, '');
  if (!idToken) throw new Err('Please sign in', 401);
  const r = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + config(env).apiKey, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idToken }) });
  const u = (await r.json()).users?.[0];
  if (!r.ok || !u || u.disabled) throw new Err('Your session has expired. Sign in again.', 401);
  const admins = String(env.ADMIN_EMAILS || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
  return { uid: u.localId, email: (u.email || '').toLowerCase(), verified: !!u.emailVerified, admin: !!u.emailVerified && admins.includes((u.email || '').toLowerCase()) };
}
async function paystack(env, path, body) {
  if (!paystackKey(env)) throw new Err('Server is missing PAYSTACK_SECRET_KEY', 500);
  const r = await fetch('https://api.paystack.co' + path, { method: body ? 'POST' : 'GET', headers: { authorization: 'Bearer ' + paystackKey(env), 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  const d = await r.json();
  if (!d.status) throw new Err(d.message || 'Paystack error', 502);
  return d.data;
}
// Credits a wallet once per Paystack reference, however many times it is called.
async function settle(env, db, reference) {
  const record = await db.get('kr_tx/' + id(reference));
  if (!record || record.type !== 'fund') throw new Err('Unknown payment', 404);
  if (record.status === 'success') return record;
  const p = await paystack(env, '/transaction/verify/' + encodeURIComponent(reference));
  if (p.status !== 'success') return record;
  if (p.amount !== record.amount || p.currency !== 'NGN') throw new Err('Payment amount does not match. Contact support.', 409);
  return db.tx(async t => {
    const tx = await t.get('kr_tx/' + reference);
    if (tx.status === 'success') return tx;
    const user = await t.get('kr_users/' + tx.uid);
    t.set('kr_users/' + tx.uid, { ...user, balance: user.balance + tx.amount });
    const done = { ...tx, status: 'success' };
    t.set('kr_tx/' + reference, done);
    return done;
  });
}
const history = (t, uid, type, amount, note) => t.create('kr_tx/' + newId(), { uid, type, amount, note, status: 'success', createdAt: Date.now() });

async function mustUser(db, me) { const u = await db.get('kr_users/' + me.uid); if (!u) throw new Err('Finish creating your profile', 409); return u; }
async function mustCourse(db, cid) { const c = await db.get('kr_courses/' + id(cid)); if (!c) throw new Err('Not found', 404); return c; }
async function mustEnrol(db, uid, cid) { const e = await db.get(`kr_enrol/${uid}_${id(cid)}`); if (!e) throw new Err('Enrol first', 403); return e; }
const canTeach = (me, u) => { if (!me.admin && u.role !== 'tutor') throw new Err('Only approved tutors can do this', 403); };
const isAdmin = me => { if (!me.admin) throw new Err('Admins only', 403); };
const card = ({ items, exam, meetingLink, ...c }) => ({ ...c, lessons: (items || []).length });
// Items unlock in order: everything before this one must be done.
function nextAllowed(course, enrol, itemId) {
  const i = course.items.findIndex(x => x.id === itemId);
  if (i < 0) throw new Err('Item not found', 404);
  if (course.items.slice(0, i).some(x => !enrol.done.includes(x.id))) throw new Err('Complete the earlier items first', 403);
  return course.items[i];
}
async function finishItem(db, uid, cid, itemId) {
  return db.tx(async t => {
    const e = await t.get(`kr_enrol/${uid}_${cid}`);
    if (!e.done.includes(itemId)) t.set(`kr_enrol/${uid}_${cid}`, { ...e, done: [...e.done, itemId] });
  });
}
async function roomAccess(db, uid, room) {
  const m = await db.get(`kr_users/${uid}/chats/${id(room)}`);
  if (!m) throw new Err('You are not in this chat', 403);
  return m;
}
async function openDm(db, me, myName, otherId) {
  const other = await db.get('kr_users/' + id(otherId));
  if (!other || other.id === me.uid) throw new Err('User not found', 404);
  const room = 'dm_' + [me.uid, other.id].sort().join('_');
  await db.set(`kr_users/${me.uid}/chats/${room}`, { name: other.name, type: 'dm' });
  await db.set(`kr_users/${other.id}/chats/${room}`, { name: myName, type: 'dm' });
  return { room, name: other.name };
}

/* ---------- API actions ---------- */
const actions = {
  async me({ db, me, env, b }) {
    let u = await db.get('kr_users/' + me.uid);
    if (!u) {
      const refCode = newId().slice(0, 8);
      let referredBy = '';
      if (/^[a-z0-9]{8}$/.test(b.ref || '')) referredBy = (await db.get('kr_refs/' + b.ref))?.uid || '';
      u = { name: str(b.name, 60) || me.email.split('@')[0], email: me.email, role: 'student', balance: 0, earnings: 0, refCode, referredBy, refPaid: false, createdAt: Date.now() };
      await db.tx(async t => {
        const existing = await t.get('kr_users/' + me.uid);
        if (existing) { u = existing; return; }
        t.set('kr_users/' + me.uid, u);
        t.set('kr_refs/' + refCode, { uid: me.uid });
        t.set('kr_emails/' + encodeURIComponent(me.email).replace(/%/g, '~'), { uid: me.uid });
      });
    }
    return { user: { ...u, id: me.uid }, admin: me.admin, verified: me.verified, application: await db.get('kr_applications/' + me.uid), referralPercent: pct(env.REFERRAL_PERCENT, 5), feePercent: pct(env.PLATFORM_FEE_PERCENT, 20) };
  },
  async catalog({ db, b }) {
    return { courses: newest((await db.query('kr_courses')).filter(c => c.published && c.kind === (b.kind === 'class' ? 'class' : 'course'))).map(card) };
  },
  async course({ db, me, b }) {
    const c = await mustCourse(db, b.courseId);
    const enrol = await db.get(`kr_enrol/${me.uid}_${c.id}`);
    const owner = c.tutorId === me.uid || me.admin;
    if (!c.published && !owner && !enrol) throw new Err('Not found', 404);
    if (owner && b.edit) return { course: c, owner };
    if (!enrol) return { course: { ...card(c), outline: c.items.map(({ type, title }) => ({ type, title })) }, owner };
    const subs = (await db.query('kr_subs', { where: ['uid', me.uid] })).filter(s => s.courseId === c.id);
    const items = c.items.map((it, i) => {
      const open = c.items.slice(0, i).every(x => enrol.done.includes(x.id));
      return open ? { ...it, questions: hide(it.questions), open, done: enrol.done.includes(it.id), submission: subs.find(s => s.itemId === it.id) || null } : { id: it.id, type: it.type, title: it.title, open, done: false };
    });
    return { course: { ...card(c), meetingLink: c.meetingLink, items, exam: hide(c.exam) }, enrol, owner };
  },
  async enrol({ db, me, env, b }) {
    const c = await mustCourse(db, b.courseId);
    await mustUser(db, me);
    if (!c.published) throw new Err('This is not open for enrolment');
    if (c.tutorId === me.uid) throw new Err('You teach this one');
    await db.tx(async t => {
      const key = `kr_enrol/${me.uid}_${c.id}`;
      if (await t.get(key)) return;
      const u = await t.get('kr_users/' + me.uid);
      if (u.balance < c.price) throw new Err('Not enough money in your wallet. Fund it first.', 402);
      const tutor = c.price ? await t.get('kr_users/' + c.tutorId) : null;
      const fee = Math.round(c.price * pct(env.PLATFORM_FEE_PERCENT, 20) / 100);
      // Referral reward comes out of the platform fee, on the first paid purchase only.
      let reward = 0, referrer = null;
      if (c.price && u.referredBy && !u.refPaid) {
        referrer = u.referredBy === c.tutorId ? tutor : await t.get('kr_users/' + u.referredBy);
        if (referrer) reward = Math.min(fee, Math.round(c.price * pct(env.REFERRAL_PERCENT, 5) / 100));
      }
      t.set('kr_users/' + me.uid, { ...u, balance: u.balance - c.price, refPaid: u.refPaid || !!c.price });
      if (c.price) {
        const share = c.price - fee;
        const bonus = reward && u.referredBy === c.tutorId ? reward : 0;
        t.set('kr_users/' + c.tutorId, { ...tutor, earnings: tutor.earnings + share + bonus });
        history(t, me.uid, 'purchase', -c.price, c.title);
        history(t, c.tutorId, 'sale', share, c.title);
        if (reward) {
          if (!bonus) t.set('kr_users/' + u.referredBy, { ...referrer, earnings: referrer.earnings + reward });
          history(t, u.referredBy, 'referral', reward, 'Referral reward');
        }
      }
      t.create(key, { uid: me.uid, courseId: c.id, title: c.title, kind: c.kind, done: [], certificate: '', createdAt: Date.now() });
    });
    return { ok: true };
  },
  async myLearning({ db, me }) { return { enrolments: newest(await db.query('kr_enrol', { where: ['uid', me.uid] })) }; },
  async completeLesson({ db, me, b }) {
    const c = await mustCourse(db, b.courseId), e = await mustEnrol(db, me.uid, c.id);
    if (nextAllowed(c, e, b.itemId).type !== 'lesson') throw new Err('Submit your answer for this item');
    await finishItem(db, me.uid, c.id, b.itemId);
    return { ok: true };
  },
  async submitItem({ db, me, b }) {
    const c = await mustCourse(db, b.courseId), e = await mustEnrol(db, me.uid, c.id), u = await mustUser(db, me);
    const it = nextAllowed(c, e, b.itemId);
    const sub = { uid: me.uid, name: u.name, courseId: c.id, courseTitle: c.title, tutorId: c.tutorId, itemId: it.id, itemTitle: it.title, type: it.type, createdAt: Date.now(), mark: '', feedback: '' };
    if (it.type === 'test') Object.assign(sub, { mark: String(grade(it.questions, b.answers).score), text: '' });
    else if (it.type === 'classwork' || it.type === 'homework') sub.text = str(b.text, 5000, 'Your answer');
    else throw new Err('Nothing to submit here');
    await db.set(`kr_subs/${me.uid}_${c.id}_${it.id}`, sub);
    await finishItem(db, me.uid, c.id, it.id);
    return { mark: sub.mark };
  },
  async takeExam({ db, me, b }) {
    const c = await mustCourse(db, b.courseId), e = await mustEnrol(db, me.uid, c.id), u = await mustUser(db, me);
    if (!c.exam.length) throw new Err('There is no exam for this course');
    if (c.items.some(x => !e.done.includes(x.id))) throw new Err('Finish all lessons before the exam', 403);
    const r = grade(c.exam, b.answers), passed = r.score >= c.passMark;
    if (passed && !e.certificate) {
      const certificate = 'KR' + newId().slice(0, 12).toUpperCase();
      await db.tx(async t => {
        const cur = await t.get(`kr_enrol/${me.uid}_${c.id}`);
        if (cur.certificate) return;
        t.set(`kr_enrol/${me.uid}_${c.id}`, { ...cur, certificate });
        t.create('kr_certs/' + certificate, { uid: me.uid, name: u.name, title: c.title, tutorName: c.tutorName, score: r.score, createdAt: Date.now() });
      });
    }
    return { ...r, passed, passMark: c.passMark };
  },

  /* tutors */
  async apply({ db, me, b }) {
    const u = await mustUser(db, me);
    if (u.role === 'tutor') throw new Err('You are already a tutor');
    await db.set('kr_applications/' + me.uid, { uid: me.uid, name: u.name, email: u.email, subjects: str(b.subjects, 200, 'Subjects'), about: str(b.about, 2000, 'About you'), phone: str(b.phone, 20, 'Phone'), status: 'pending', createdAt: Date.now() });
    return { ok: true };
  },
  async saveCourse({ db, me, b }) {
    const u = await mustUser(db, me); canTeach(me, u);
    const old = b.courseId ? await mustCourse(db, b.courseId) : null;
    if (old && old.tutorId !== me.uid && !me.admin) throw new Err('Not your course', 403);
    const items = (Array.isArray(b.items) ? b.items : []).slice(0, 100).map(it => {
      const type = ['lesson', 'classwork', 'test', 'homework'].includes(it.type) ? it.type : 'lesson';
      const out = { id: /^[a-z0-9]{8,20}$/.test(it.id || '') ? it.id : newId(), type, title: str(it.title, 150, 'Item title'), body: str(it.body, 8000), video: link(it.video), questions: type === 'test' ? questions(it.questions) : [] };
      if (type === 'test' && !out.questions.length) throw new Err('A test needs questions');
      return out;
    });
    if (new Set(items.map(i => i.id)).size !== items.length) throw new Err('Duplicate item ids');
    const c = {
      kind: old ? old.kind : (b.kind === 'class' ? 'class' : 'course'),
      title: str(b.title, 120, 'Title'), desc: str(b.desc, 3000, 'Description'),
      price: Number(b.price) ? kobo(b.price, 100, 1000000) : 0,
      schedule: str(b.schedule, 200), meetingLink: link(b.meetingLink),
      items, exam: questions(b.exam), passMark: Math.min(100, Math.max(1, Math.round(Number(b.passMark) || 50))),
      published: !!b.published, tutorId: old?.tutorId || me.uid, tutorName: old?.tutorName || u.name, createdAt: old?.createdAt || Date.now(),
    };
    const courseId = old?.id || newId();
    await db.set('kr_courses/' + courseId, c);
    return { courseId };
  },
  async teaching({ db, me }) {
    canTeach(me, await mustUser(db, me));
    return {
      courses: newest(await db.query('kr_courses', { where: ['tutorId', me.uid] })).map(card),
      submissions: newest((await db.query('kr_subs', { where: ['tutorId', me.uid] })).filter(s => s.type !== 'test')).slice(0, 100),
    };
  },
  async markWork({ db, me, b }) {
    const s = await db.get('kr_subs/' + id(b.subId));
    if (!s || (s.tutorId !== me.uid && !me.admin)) throw new Err('Not found', 404);
    await db.set('kr_subs/' + s.id, { ...s, mark: str(b.mark, 20, 'Mark'), feedback: str(b.feedback, 2000) });
    return { ok: true };
  },

  /* past questions and quizzes */
  async quizzes({ db }) { return { quizzes: newest(await db.query('kr_quizzes')).map(({ questions: q, ...x }) => ({ ...x, count: q.length })) }; },
  async saveQuiz({ db, me, b }) {
    const u = await mustUser(db, me); canTeach(me, u);
    const qs = questions(b.questions);
    if (!qs.length) throw new Err('Add at least one question');
    await db.set('kr_quizzes/' + newId(), { title: str(b.title, 150, 'Title'), body: ['WAEC', 'NECO', 'JAMB', 'Post-UTME', 'Quiz'].includes(b.body) ? b.body : 'Quiz', subject: str(b.subject, 60, 'Subject'), year: str(b.year, 10), questions: qs, by: me.uid, createdAt: Date.now() });
    return { ok: true };
  },
  async quiz({ db, b }) {
    const q = await db.get('kr_quizzes/' + id(b.quizId));
    if (!q) throw new Err('Not found', 404);
    const board = (await db.query('kr_attempts', { where: ['quizId', q.id], limit: 1000 })).sort((a, c) => c.score - a.score || a.createdAt - c.createdAt).slice(0, 10).map(({ name, score }) => ({ name, score }));
    return { quiz: { ...q, questions: hide(q.questions) }, board };
  },
  // The leaderboard keeps the FIRST attempt, because answers are shown after submitting.
  async submitQuiz({ db, me, b }) {
    const u = await mustUser(db, me), q = await db.get('kr_quizzes/' + id(b.quizId));
    if (!q) throw new Err('Not found', 404);
    const r = grade(q.questions, b.answers);
    await db.tx(async t => {
      const key = `kr_attempts/${q.id}_${me.uid}`;
      if (!await t.get(key)) t.create(key, { quizId: q.id, uid: me.uid, name: u.name, score: r.score, createdAt: Date.now() });
    });
    return { ...r, correct: q.questions.map(x => x.answer) };
  },
  async certificates({ db, me }) { return { certificates: newest(await db.query('kr_certs', { where: ['uid', me.uid] })) }; },

  /* wallet */
  async wallet({ db, me }) {
    return {
      user: await mustUser(db, me),
      history: newest(await db.query('kr_tx', { where: ['uid', me.uid], limit: 500 })).slice(0, 50),
      withdrawals: newest(await db.query('kr_withdrawals', { where: ['uid', me.uid] })),
    };
  },
  async fund({ db, me, env, b, origin }) {
    await mustUser(db, me);
    const amount = kobo(b.amount, 100, 500000), reference = 'kr_' + newId();
    await db.set('kr_tx/' + reference, { uid: me.uid, type: 'fund', amount, note: 'Wallet funding', status: 'pending', createdAt: Date.now() });
    const p = await paystack(env, '/transaction/initialize', { email: me.email, amount, currency: 'NGN', reference, callback_url: origin + '/' });
    return { url: p.authorization_url };
  },
  async verifyPayment({ db, me, env, b }) {
    const tx = await db.get('kr_tx/' + id(b.reference));
    if (!tx || tx.uid !== me.uid) throw new Err('Unknown payment', 404);
    return { status: (await settle(env, db, b.reference)).status };
  },
  async moveEarnings({ db, me, b }) {
    const amount = kobo(b.amount, 1, 10000000);
    await db.tx(async t => {
      const u = await t.get('kr_users/' + me.uid);
      if (!u || u.earnings < amount) throw new Err('Not enough earnings');
      t.set('kr_users/' + me.uid, { ...u, earnings: u.earnings - amount, balance: u.balance + amount });
      history(t, me.uid, 'transfer', amount, 'Earnings moved to wallet');
    });
    return { ok: true };
  },
  async withdraw({ db, me, b }) {
    if (!me.verified) throw new Err('Verify your email before withdrawing');
    const amount = kobo(b.amount, 1000, 1000000), bank = str(b.bank, 60, 'Bank'), account = str(b.account, 10), accountName = str(b.accountName, 80, 'Account name');
    if (!/^\d{10}$/.test(account)) throw new Err('Account number must be 10 digits');
    await db.tx(async t => {
      const u = await t.get('kr_users/' + me.uid);
      if (!u || u.earnings < amount) throw new Err('Not enough earnings');
      t.set('kr_users/' + me.uid, { ...u, earnings: u.earnings - amount });
      t.create('kr_withdrawals/' + newId(), { uid: me.uid, email: u.email, amount, bank, account, accountName, status: 'pending', createdAt: Date.now() });
      history(t, me.uid, 'withdrawal', -amount, 'Withdrawal requested');
    });
    return { ok: true };
  },

  /* chat and community */
  async chats({ db, me }) {
    return { chats: await db.query(`kr_users/${me.uid}/chats`), groups: newest(await db.query('kr_groups')) };
  },
  async startChat({ db, me, b }) {
    const u = await mustUser(db, me);
    let other = b.userId;
    if (!other) {
      const email = str(b.email, 120, 'Email').toLowerCase();
      other = (await db.get('kr_emails/' + encodeURIComponent(email).replace(/%/g, '~')))?.uid;
      if (!other) throw new Err('No Klassroot user has that email', 404);
    }
    return openDm(db, me, u.name, other);
  },
  async createGroup({ db, me, b }) {
    await mustUser(db, me);
    const name = str(b.name, 60, 'Group name'), gid = newId();
    await db.set('kr_groups/' + gid, { name, by: me.uid, createdAt: Date.now() });
    await db.set(`kr_users/${me.uid}/chats/g_${gid}`, { name, type: 'group' });
    return { room: 'g_' + gid, name };
  },
  async joinGroup({ db, me, b }) {
    await mustUser(db, me);
    const g = await db.get('kr_groups/' + id(b.groupId));
    if (!g) throw new Err('Group not found', 404);
    await db.set(`kr_users/${me.uid}/chats/g_${g.id}`, { name: g.name, type: 'group' });
    return { room: 'g_' + g.id, name: g.name };
  },
  async messages({ db, me, b }) {
    const m = await roomAccess(db, me.uid, b.room);
    return { name: m.name, messages: (await db.query(`kr_rooms/${m.id}/messages`, { order: 'createdAt', limit: 60 })).reverse() };
  },
  async send({ db, me, b }) {
    const u = await mustUser(db, me), m = await roomAccess(db, me.uid, b.room);
    await db.set(`kr_rooms/${m.id}/messages/${newId()}`, { uid: me.uid, name: u.name, text: str(b.text, 1000, 'Message'), createdAt: Date.now() });
    return { ok: true };
  },
  async news({ db }) { return { news: newest(await db.query('kr_news', { order: 'createdAt', limit: 30 })) }; },

  /* admin */
  async admin({ db, me }) {
    isAdmin(me);
    return {
      applications: newest(await db.query('kr_applications', { where: ['status', 'pending'] })),
      withdrawals: newest(await db.query('kr_withdrawals', { where: ['status', 'pending'] })),
      courses: newest(await db.query('kr_courses')).map(card),
    };
  },
  async review({ db, me, b }) {
    isAdmin(me);
    const uid = id(b.uid);
    await db.tx(async t => {
      const a = await t.get('kr_applications/' + uid), u = await t.get('kr_users/' + uid);
      if (!a || !u) throw new Err('Not found', 404);
      t.set('kr_applications/' + uid, { ...a, status: b.approve ? 'approved' : 'rejected' });
      if (b.approve) t.set('kr_users/' + uid, { ...u, role: 'tutor' });
    });
    return { ok: true };
  },
  async payout({ db, me, b }) {
    isAdmin(me);
    await db.tx(async t => {
      const w = await t.get('kr_withdrawals/' + id(b.withdrawalId));
      if (!w || w.status !== 'pending') throw new Err('Already handled');
      if (!b.paid) {
        const u = await t.get('kr_users/' + w.uid);
        t.set('kr_users/' + w.uid, { ...u, earnings: u.earnings + w.amount });
        history(t, w.uid, 'refund', w.amount, 'Withdrawal rejected');
      }
      t.set('kr_withdrawals/' + w.id, { ...w, status: b.paid ? 'paid' : 'rejected' });
    });
    return { ok: true };
  },
  async setPublished({ db, me, b }) {
    isAdmin(me);
    const c = await mustCourse(db, b.courseId);
    await db.set('kr_courses/' + c.id, { ...c, published: !!b.published });
    return { ok: true };
  },
  async postNews({ db, me, b }) {
    isAdmin(me);
    await db.set('kr_news/' + newId(), { title: str(b.title, 150, 'Title'), body: str(b.body, 5000, 'Body'), createdAt: Date.now() });
    return { ok: true };
  },
};

/* ---------- the web page ---------- */
const PAGE = [
  "<!doctype html>",
  "<html lang=\"en\">",
  "<head>",
  "<meta charset=\"utf-8\">",
  "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">",
  "<title>Klassroot: learn, teach and earn</title>",
  "<meta name=\"description\" content=\"Klassroot is a Nigerian learning platform: live classes, courses, exams, past questions and more.\">",
  "<meta name=\"theme-color\" content=\"#1d5bf0\">",
  "<style>",
  ":root{--blue:#1d5bf0;--navy:#0a2a8a;--gold:#ffc928;--green:#12a150;--ink:#14203a;--bg:#f5f7fc;--muted:#44506b}",
  "*{box-sizing:border-box}",
  "body{margin:0;font-family:system-ui,-apple-system,\"Segoe UI\",Roboto,sans-serif;color:var(--ink);background:var(--bg);line-height:1.5;overflow-wrap:anywhere}",
  ".hero{background:linear-gradient(135deg,var(--blue),var(--green));color:#fff;padding:56px 20px 72px;text-align:center}",
  ".logo{font-weight:900;font-size:1.6rem;letter-spacing:.5px}",
  "h1{font-size:clamp(1.9rem,6vw,3rem);margin:14px auto 10px;max-width:720px;line-height:1.15}",
  ".hero p{max-width:620px;margin:0 auto 26px;font-size:1.1rem}",
  ".btn{display:inline-block;background:var(--gold);color:#3a2b00;font:800 1rem inherit;font-family:inherit;border:0;padding:12px 22px;border-radius:999px;text-decoration:none;cursor:pointer}",
  ".btn.big{padding:16px 30px;font-size:1.1rem;box-shadow:0 6px 18px rgba(0,0,0,.18)}",
  ".btn.alt{background:#e7edff;color:var(--navy)}",
  ".btn.red{background:#ffe3e3;color:#8d1111}",
  ".btn:disabled{opacity:.5}",
  "main{max-width:980px;margin:0 auto 40px;padding:0 16px}",
  "main.landing{margin-top:-36px}",
  ".grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px}",
  ".card{background:#fff;border-radius:20px;padding:20px;box-shadow:0 4px 16px rgba(10,42,138,.08);margin-bottom:12px}",
  ".grid>.card{margin:0}",
  ".card h3{margin:0 0 6px;color:var(--navy)}",
  ".card p{margin:0 0 8px;font-size:.95rem;color:var(--muted)}",
  "h2{color:var(--navy);margin:26px 0 14px}",
  ".center{text-align:center}",
  "details{background:#fff;border-radius:14px;padding:14px 16px;margin-bottom:10px;box-shadow:0 2px 10px rgba(10,42,138,.06)}",
  "summary{font-weight:700;cursor:pointer}",
  "footer{text-align:center;padding:26px 16px 90px;color:#667;font-size:.9rem}",
  ".top{background:var(--navy);color:#fff;display:flex;justify-content:space-between;align-items:center;padding:12px 16px}",
  ".top a{color:#fff;text-decoration:none}",
  "nav{position:fixed;bottom:0;left:0;right:0;background:#fff;border-top:1px solid #dde3f2;display:flex;overflow-x:auto;z-index:5}",
  "nav a{flex:1;text-align:center;padding:12px 10px;text-decoration:none;color:var(--muted);font-size:.85rem;font-weight:700;white-space:nowrap}",
  "nav a.on{color:var(--blue);box-shadow:inset 0 3px var(--blue)}",
  "label{display:block;font-weight:700;font-size:.9rem;margin:10px 0 4px}",
  "input,select,textarea{width:100%;font:inherit;padding:11px 12px;border:1px solid #c9d2ea;border-radius:12px;background:#fff;color:var(--ink)}",
  "input[type=radio],input[type=checkbox]{width:auto;margin-right:8px}",
  "textarea{min-height:90px}",
  ".row{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:10px}",
  ".tag{display:inline-block;background:#e7f7ee;color:#0b6b34;border-radius:999px;padding:2px 10px;font-size:.78rem;font-weight:800}",
  ".money{font-size:1.8rem;font-weight:900;color:var(--navy)}",
  ".msg{background:#fff;border-radius:14px;padding:8px 12px;margin:6px 40px 6px 0;white-space:pre-wrap}",
  ".msg.mine{background:#dce7ff;margin:6px 0 6px 40px}",
  ".pre{white-space:pre-wrap}",
  "#toast{position:fixed;left:16px;right:16px;bottom:70px;max-width:480px;margin:auto;background:var(--ink);color:#fff;padding:12px 16px;border-radius:12px;display:none;z-index:9}",
  ":focus-visible{outline:3px solid var(--gold);outline-offset:2px}",
  "@media print{nav,.top,.noprint,footer{display:none!important}.cert{box-shadow:none;border:6px double var(--navy)}}",
  ".cert{text-align:center;padding:40px 20px}",
  "</style>",
  "</head>",
  "<body>",
  "<div id=\"app\"><p class=\"center\" style=\"padding:60px 20px\">Loading Klassroot…</p></div>",
  "<div id=\"toast\" role=\"status\"></div>",
  "",
  "<script type=\"module\">",
  "const FB = 'https://www.gstatic.com/firebasejs/12.18.0/';",
  "const app = document.getElementById('app');",
  "let auth, A, user = null, me = null, timer = null, pendingName = '';",
  "",
  "/* ---------- helpers ---------- */",
  "const h = s => String(s ?? '').replace(/[&<>\"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '\"': '&quot;', \"'\": '&#39;' }[c]));",
  "const naira = k => (k < 0 ? '-' : '') + '₦' + (Math.abs(k) / 100).toLocaleString('en-NG');",
  "const date = t => new Date(t).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' });",
  "const store = { get: k => { try { return localStorage.getItem(k) } catch { return null } }, set: (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k) } catch {} } };",
  "function toast(m) { const t = document.getElementById('toast'); t.textContent = m; t.style.display = 'block'; clearTimeout(t.t); t.t = setTimeout(() => t.style.display = 'none', 4500); }",
  "async function api(name, body = {}) {",
  "  const headers = { 'content-type': 'application/json' };",
  "  if (user) headers.authorization = 'Bearer ' + await user.getIdToken();",
  "  const r = await fetch('/api/' + name, { method: 'POST', headers, body: JSON.stringify(body) });",
  "  const d = await r.json().catch(() => ({ error: 'The server did not respond properly' }));",
  "  if (!r.ok) throw new Error(d.error || 'Request failed');",
  "  return d;",
  "}",
  "const field = (label, name, attrs = '', value = '') => `<label>${label}<input name=\"${name}\" value=\"${h(value)}\" ${attrs}></label>`;",
  "const area = (label, name, value = '', attrs = '') => `<label>${label}<textarea name=\"${name}\" ${attrs}>${h(value)}</textarea></label>`;",
  "const empty = t => `<div class=\"card\"><p>${t}</p></div>`;",
  "const values = f => Object.fromEntries(new FormData(f));",
  "// Forms: <form data-f=\"name\">. Buttons: <button data-a=\"name\" data-v=\"value\">.",
  "const forms = {}, clicks = {};",
  "",
  "/* ---------- question text format ---------- */",
  "function parseQ(text) {",
  "  return String(text || '').trim().split(/\\n\\s*\\n/).filter(Boolean).map((block, n) => {",
  "    const [q, ...opts] = block.split('\\n').map(s => s.trim()).filter(Boolean);",
  "    const answer = opts.findIndex(o => o.startsWith('*'));",
  "    if (opts.length < 2 || answer < 0 || opts.filter(o => o.startsWith('*')).length > 1) throw new Error(`Question ${n + 1}: give 2 or more options and put * before the one correct option`);",
  "    return { q, options: opts.map(o => o.replace(/^\\*\\s*/, '')), answer };",
  "  });",
  "}",
  "const textQ = qs => (qs || []).map(q => [q.q, ...q.options.map((o, i) => (i === q.answer ? '*' : '') + o)].join('\\n')).join('\\n\\n');",
  "const Q_HELP = 'One question per block, options on separate lines, * before the correct one, blank line between questions.';",
  "const paper = qs => qs.map((q, i) => `<fieldset style=\"border:0;padding:0;margin:14px 0\"><legend><b>${i + 1}. ${h(q.q)}</b></legend>${q.options.map((o, j) => `<label style=\"font-weight:400\"><input type=\"radio\" name=\"q${i}\" value=\"${j}\">${h(o)}</label>`).join('')}</fieldset>`).join('');",
  "const answersOf = (f, n) => { const v = values(f); return Array.from({ length: n }, (_, i) => v['q' + i] === undefined ? -1 : Number(v['q' + i])); };",
  "",
  "/* ---------- landing and sign in ---------- */",
  "const FEATURES = [",
  "  ['Live classes', 'Join classes taught by approved tutors, with lessons, classwork, tests and homework in order.'],",
  "  ['Courses &amp; certificates', 'Study at your own pace, take the exam and earn a certificate.'],",
  "  ['Past questions &amp; quizzes', 'Practise for WAEC, NECO, JAMB and Post-UTME, and compete in quizzes.'],",
  "  ['Wallet &amp; rewards', 'Fund your wallet, pay for classes and courses, and earn through referrals.'],",
  "  ['Tutors', 'Apply to teach, create classes and courses, and get paid into your wallet.'],",
  "  ['Chat &amp; community', 'Message tutors and friends, join groups and read the latest Klassroot news.']];",
  "function landing(notice = '') {",
  "  app.innerHTML = `<header class=\"hero\"><div class=\"logo\">KLASSROOT</div><h1>Learn, teach and earn, all in one place</h1>",
  "  <p>Live classes, courses, exams and past questions for Nigerian learners, with tutors, a wallet and a community.</p>",
  "  <button class=\"btn big\" data-a=\"showAuth\">Open Klassroot</button></header>",
  "  <main class=\"landing\">${notice}",
  "  <div id=\"auth\" class=\"card\" hidden style=\"max-width:440px;margin:0 auto 14px\">",
  "    <form data-f=\"signin\"><h3>Sign in or create an account</h3>",
  "      ${field('Full name (new accounts only)', 'name', 'maxlength=\"60\" autocomplete=\"name\"')}",
  "      ${field('Email', 'email', 'type=\"email\" required autocomplete=\"email\"')}",
  "      ${field('Password', 'password', 'type=\"password\" required minlength=\"6\" autocomplete=\"current-password\"')}",
  "      <div class=\"row\"><button class=\"btn\" name=\"mode\" value=\"in\">Sign in</button><button class=\"btn alt\" name=\"mode\" value=\"up\">Create account</button></div>",
  "      <div class=\"row\"><button type=\"button\" class=\"btn alt\" data-a=\"google\">Continue with Google</button><button type=\"button\" class=\"btn alt\" data-a=\"reset\">Forgot password</button></div>",
  "    </form></div>",
  "  <div class=\"grid\">${FEATURES.map(([t, d]) => `<div class=\"card\"><h3>${t}</h3><p>${d}</p></div>`).join('')}</div>",
  "  <h2 class=\"center\">Questions</h2>",
  "  <details><summary>Is Klassroot free to join?</summary><p>Yes. You can create an account for free and pay only for the classes and courses you choose.</p></details>",
  "  <details><summary>Does it work on my phone?</summary><p>Yes. Open it in your phone browser. It is made for Android phones and small screens.</p></details>",
  "  <details><summary>How do I start teaching?</summary><p>Sign in, go to the Teach section and apply. After approval you can create classes and courses.</p></details>",
  "  <h2 class=\"center\">Check a certificate</h2>",
  "  <form data-f=\"checkCert\" class=\"card\">${field('Certificate number', 'certificate', 'required')}<div class=\"row\"><button class=\"btn alt\">Check</button></div></form>",
  "  </main><footer>&copy; Klassroot</footer>`;",
  "}",
  "const showAuth = () => { const a = document.getElementById('auth'); a.hidden = false; a.scrollIntoView({ behavior: 'smooth' }); };",
  "clicks.showAuth = showAuth;",
  "forms.signin = async (v, f, btn) => {",
  "  if (!auth) throw new Error('Sign in is not set up yet');",
  "  if (btn?.value === 'up') {",
  "    if (!v.name.trim()) throw new Error('Enter your full name');",
  "    pendingName = v.name.trim();",
  "    const c = await A.createUserWithEmailAndPassword(auth, v.email, v.password);",
  "    A.sendEmailVerification(c.user).catch(() => {});",
  "  } else await A.signInWithEmailAndPassword(auth, v.email, v.password);",
  "};",
  "clicks.google = async () => { if (!auth) throw new Error('Sign in is not set up yet'); await A.signInWithPopup(auth, new A.GoogleAuthProvider()); };",
  "clicks.reset = async () => { const e = document.querySelector('[name=email]').value; if (!e) throw new Error('Type your email first'); await A.sendPasswordResetEmail(auth, e); toast('If that email has an account, a reset link has been sent.'); };",
  "forms.checkCert = v => { location.hash = '#/verify/' + encodeURIComponent(v.certificate.trim().toUpperCase()); };",
  "",
  "/* ---------- shell ---------- */",
  "function shell(body) {",
  "  const tabs = [['home', 'Home'], ['classes', 'Classes'], ['courses', 'Courses'], ['practice', 'Practice'], ['wallet', 'Wallet'], ['chat', 'Chat'], ['teach', 'Teach'], ...(me.admin ? [['admin', 'Admin']] : [])];",
  "  const cur = location.hash.split('/')[1] || 'home';",
  "  const scroll = document.querySelector('nav')?.scrollLeft || 0;",
  "  app.innerHTML = `<div class=\"top\"><a href=\"#/home\" class=\"logo\">KLASSROOT</a><button class=\"btn alt\" data-a=\"signout\">Sign out</button></div>",
  "  <main>${body}</main><footer>&copy; Klassroot</footer>",
  "  <nav>${tabs.map(([k, t]) => `<a href=\"#/${k}\" class=\"${k === cur ? 'on' : ''}\">${t}</a>`).join('')}</nav>`;",
  "  document.querySelector('nav').scrollLeft = scroll;",
  "}",
  "clicks.signout = async () => { await A.signOut(auth); location.hash = ''; };",
  "",
  "const pages = {};",
  "pages.home = async () => {",
  "  const [l, c, n] = await Promise.all([api('myLearning'), api('certificates'), api('news')]);",
  "  const link = location.origin + '/?ref=' + me.user.refCode;",
  "  return `<h2>Welcome, ${h(me.user.name)}</h2>",
  "  ${me.verified ? '' : `<div class=\"card noprint\"><p>Verify your email to be able to withdraw earnings.</p><button class=\"btn alt\" data-a=\"verifyEmail\">Send verification email</button></div>`}",
  "  <h2>My learning</h2>${l.enrolments.map(e => `<div class=\"card\"><h3>${h(e.title)}</h3><p>${e.done.length} item(s) completed ${e.certificate ? '· <span class=\"tag\">Certificate earned</span>' : ''}</p><a class=\"btn\" href=\"#/course/${h(e.courseId)}\">Continue</a></div>`).join('') || empty('Nothing yet. Browse <a href=\"#/classes\">classes</a> or <a href=\"#/courses\">courses</a>.')}",
  "  <h2>My certificates</h2>${c.certificates.map(x => `<div class=\"card\"><h3>${h(x.title)}</h3><a class=\"btn alt\" href=\"#/verify/${h(x.id)}\">View ${h(x.id)}</a></div>`).join('') || empty('Pass a course exam to earn one.')}",
  "  <h2>Invite and earn</h2><div class=\"card\"><p>You earn ${me.referralPercent}% of the first paid class or course bought by someone who joins with your link.</p><input readonly value=\"${h(link)}\" aria-label=\"Your referral link\"><div class=\"row\"><button class=\"btn\" data-a=\"copy\" data-v=\"${h(link)}\">Copy link</button></div></div>",
  "  <h2>Klassroot news</h2>${n.news.map(x => `<div class=\"card\"><h3>${h(x.title)}</h3><p class=\"pre\">${h(x.body)}</p><small>${date(x.createdAt)}</small></div>`).join('') || empty('No news yet.')}`;",
  "};",
  "clicks.copy = async v => { await navigator.clipboard.writeText(v); toast('Link copied'); };",
  "clicks.verifyEmail = async () => { await A.sendEmailVerification(user); toast('Check your email, open the link, then sign out and in again.'); };",
  "",
  "const listing = kind => async () => {",
  "  const { courses } = await api('catalog', { kind });",
  "  return `<h2>${kind === 'class' ? 'Live classes' : 'Courses'}</h2><div class=\"grid\">${courses.map(c => `<div class=\"card\"><h3>${h(c.title)}</h3><p>By ${h(c.tutorName)}${c.schedule ? ' · ' + h(c.schedule) : ''}</p><p>${h(c.desc.slice(0, 140))}</p><p><b>${c.price ? naira(c.price) : 'Free'}</b></p><a class=\"btn\" href=\"#/course/${h(c.id)}\">View</a></div>`).join('')}</div>${courses.length ? '' : empty('Nothing published yet.')}`;",
  "};",
  "pages.classes = listing('class');",
  "pages.courses = listing('course');",
  "",
  "let current = null;",
  "pages.course = async courseId => {",
  "  const { course: c, enrol, owner } = await api('course', { courseId });",
  "  current = c;",
  "  let out = `<h2>${h(c.title)}</h2><div class=\"card\"><p>By ${h(c.tutorName)} ${c.schedule ? '· ' + h(c.schedule) : ''}</p><p class=\"pre\">${h(c.desc)}</p>",
  "  <div class=\"row\">${owner ? `<a class=\"btn\" href=\"#/edit/${h(c.id)}\">Edit</a>` : `<button class=\"btn alt\" data-a=\"messageTutor\" data-v=\"${h(c.tutorId)}\">Message tutor</button>`}</div></div>`;",
  "  if (!enrol) return out + `<div class=\"card\"><h3>What you get</h3><ol>${c.outline.map(i => `<li>${h(i.title)} <span class=\"tag\">${h(i.type)}</span></li>`).join('') || '<li>Content coming soon</li>'}</ol>${owner ? '' : `<button class=\"btn\" data-a=\"enrol\" data-v=\"${h(c.id)}\">${c.price ? 'Pay ' + naira(c.price) + ' from wallet' : 'Enrol free'}</button>`}</div>`;",
  "  if (c.meetingLink) out += `<p><a class=\"btn big\" href=\"${h(c.meetingLink)}\" target=\"_blank\" rel=\"noopener\">Join live class</a></p>`;",
  "  out += c.items.map((it, n) => {",
  "    const head = `${n + 1}. ${h(it.title)} <span class=\"tag\">${h(it.type)}</span> ${it.done ? '✅' : it.open ? '' : '🔒'}`;",
  "    if (!it.open) return `<div class=\"card\"><h3>${head}</h3></div>`;",
  "    const s = it.submission;",
  "    let act = '';",
  "    if (it.type === 'lesson') act = it.done ? '' : `<button class=\"btn\" data-a=\"done\" data-v=\"${h(it.id)}\">Mark as done</button>`;",
  "    else if (it.type === 'test') act = (s ? `<p><b>Your last score: ${h(s.mark)}%</b></p>` : '') + `<form data-f=\"test\" data-id=\"${h(it.id)}\">${paper(it.questions)}<button class=\"btn\">Submit test</button></form>`;",
  "    else act = (s?.mark ? `<p><b>Mark: ${h(s.mark)}</b><br>${h(s.feedback)}</p>` : '') + `<form data-f=\"work\" data-id=\"${h(it.id)}\">${area('Your answer', 'text', s?.text || '', 'required maxlength=\"5000\"')}<div class=\"row\"><button class=\"btn\">Submit</button></div></form>`;",
  "    return `<details ${it.done ? '' : 'open'}><summary>${head}</summary><p class=\"pre\">${h(it.body)}</p>${it.video ? `<p><a href=\"${h(it.video)}\" target=\"_blank\" rel=\"noopener\">Open video or material</a></p>` : ''}${act}</details>`;",
  "  }).join('');",
  "  if (enrol.certificate) out += `<div class=\"card\"><h3>You passed 🎓</h3><a class=\"btn\" href=\"#/verify/${h(enrol.certificate)}\">View certificate</a></div>`;",
  "  else if (c.exam.length) out += c.items.every(i => i.done) ? `<form data-f=\"exam\" class=\"card\"><h3>Final exam</h3>${paper(c.exam)}<button class=\"btn\">Submit exam</button></form>` : empty('The final exam opens when you finish every item.');",
  "  return out;",
  "};",
  "clicks.enrol = async courseId => { if (current.price && !confirm(`Pay ${naira(current.price)} from your wallet?`)) return; await api('enrol', { courseId }); toast('You are enrolled'); await render(); };",
  "clicks.messageTutor = async userId => { const r = await api('startChat', { userId }); location.hash = '#/room/' + r.room; };",
  "clicks.done = async itemId => { await api('completeLesson', { courseId: current.id, itemId }); await render(); };",
  "forms.test = async (v, f) => { const it = current.items.find(i => i.id === f.dataset.id); const r = await api('submitItem', { courseId: current.id, itemId: it.id, answers: answersOf(f, it.questions.length) }); toast(`You scored ${r.mark}%`); await render(); };",
  "forms.work = async (v, f) => { await api('submitItem', { courseId: current.id, itemId: f.dataset.id, text: v.text }); toast('Submitted'); await render(); };",
  "forms.exam = async (v, f) => { const r = await api('takeExam', { courseId: current.id, answers: answersOf(f, current.exam.length) }); toast(r.passed ? `Passed with ${r.score}%` : `You scored ${r.score}%. Pass mark is ${r.passMark}%.`); if (r.passed) await render(); };",
  "",
  "pages.verify = async number => {",
  "  const { certificate: c } = await api('verifyCertificate', { certificate: number });",
  "  return `<div class=\"card cert\"><div class=\"logo\" style=\"color:var(--blue)\">KLASSROOT</div><h2>Certificate of completion</h2><p>This certifies that</p><h1>${h(c.name)}</h1><p>passed the exam for</p><h3>${h(c.title)}</h3><p>Score ${c.score}% · Tutor: ${h(c.tutorName)} · ${date(c.createdAt)}</p><p>Certificate number: <b>${h(c.id)}</b></p></div><div class=\"row noprint\"><button class=\"btn\" data-a=\"print\">Print or save PDF</button><a class=\"btn alt\" href=\"#/home\">Back</a></div>`;",
  "};",
  "clicks.print = () => print();",
  "",
  "let quizList = [];",
  "pages.practice = async () => {",
  "  quizList = (await api('quizzes')).quizzes;",
  "  return `<h2>Past questions and quizzes</h2><label>Show<select id=\"filter\">${['All', 'WAEC', 'NECO', 'JAMB', 'Post-UTME', 'Quiz'].map(x => `<option>${x}</option>`).join('')}</select></label><div id=\"quizzes\">${quizCards('All')}</div>`;",
  "};",
  "const quizCards = f => quizList.filter(q => f === 'All' || q.body === f).map(q => `<div class=\"card\"><h3>${h(q.title)}</h3><p><span class=\"tag\">${h(q.body)}</span> ${h(q.subject)} ${h(q.year)} · ${q.count} question(s)</p><a class=\"btn\" href=\"#/quiz/${h(q.id)}\">Start</a></div>`).join('') || empty('No questions here yet.');",
  "pages.quiz = async quizId => {",
  "  const { quiz, board } = await api('quiz', { quizId });",
  "  current = quiz;",
  "  return `<h2>${h(quiz.title)}</h2><form data-f=\"quiz\" class=\"card\">${paper(quiz.questions)}<button class=\"btn\">Submit answers</button></form>",
  "  <div class=\"card\"><h3>Leaderboard (first attempts)</h3><ol>${board.map(b => `<li>${h(b.name)}: ${b.score}%</li>`).join('') || '<li>Be the first</li>'}</ol></div>`;",
  "};",
  "forms.quiz = async (v, f) => {",
  "  const answers = answersOf(f, current.questions.length);",
  "  const r = await api('submitQuiz', { quizId: current.id, answers });",
  "  f.querySelectorAll('fieldset').forEach((s, i) => s.insertAdjacentHTML('beforeend', `<p><b>${answers[i] === r.correct[i] ? '✅ Correct' : '❌ Correct answer: ' + h(current.questions[i].options[r.correct[i]])}</b></p>`));",
  "  f.querySelector('button').outerHTML = `<p class=\"money\">${r.right}/${r.total} (${r.score}%)</p>`;",
  "};",
  "",
  "pages.wallet = async () => {",
  "  const w = await api('wallet');",
  "  return `<h2>Wallet</h2><div class=\"grid\"><div class=\"card\"><p>Spending balance</p><div class=\"money\">${naira(w.user.balance)}</div></div><div class=\"card\"><p>Earnings (can be withdrawn)</p><div class=\"money\">${naira(w.user.earnings)}</div></div></div>",
  "  <form data-f=\"fund\" class=\"card\" style=\"margin-top:12px\"><h3>Fund wallet</h3>${field('Amount (₦)', 'amount', 'type=\"number\" min=\"100\" max=\"500000\" required')}<div class=\"row\"><button class=\"btn\">Pay with Paystack</button></div></form>",
  "  <details><summary>Move earnings to spending balance</summary><form data-f=\"move\">${field('Amount (₦)', 'amount', 'type=\"number\" min=\"1\" required')}<div class=\"row\"><button class=\"btn\">Move</button></div></form></details>",
  "  <details><summary>Withdraw earnings to bank</summary><form data-f=\"withdraw\">${field('Amount (₦, minimum 1,000)', 'amount', 'type=\"number\" min=\"1000\" required')}${field('Bank name', 'bank', 'required')}${field('Account number', 'account', 'inputmode=\"numeric\" pattern=\"[0-9]{10}\" required')}${field('Account name', 'accountName', 'required')}<div class=\"row\"><button class=\"btn\">Request withdrawal</button></div></form></details>",
  "  ${w.withdrawals.length ? '<h2>Withdrawals</h2>' + w.withdrawals.map(x => `<div class=\"card\"><p>${naira(x.amount)} to ${h(x.bank)} · <span class=\"tag\">${h(x.status)}</span> · ${date(x.createdAt)}</p></div>`).join('') : ''}",
  "  <h2>History</h2>${w.history.map(t => `<div class=\"card\"><p><b>${naira(t.amount)}</b> · ${h(t.type)} · ${h(t.note)} · ${date(t.createdAt)} ${t.status === 'pending' ? `<button class=\"btn alt\" data-a=\"recheck\" data-v=\"${h(t.id)}\">Check payment</button>` : ''}</p></div>`).join('') || empty('No transactions yet.')}`;",
  "};",
  "forms.fund = async v => { const { url } = await api('fund', v); location.href = url; };",
  "forms.move = async v => { await api('moveEarnings', v); toast('Moved'); await render(); };",
  "forms.withdraw = async v => { await api('withdraw', v); toast('Request sent'); await render(); };",
  "clicks.recheck = async reference => { const r = await api('verifyPayment', { reference }); toast(r.status === 'success' ? 'Payment confirmed' : 'Payment not completed'); await render(); };",
  "",
  "pages.chat = async () => {",
  "  const { chats, groups } = await api('chats');",
  "  const mine = new Set(chats.map(c => c.id));",
  "  return `<h2>Chats</h2>${chats.map(c => `<div class=\"card\"><a href=\"#/room/${h(c.id)}\"><b>${h(c.name)}</b></a> <span class=\"tag\">${c.type === 'group' ? 'group' : 'direct'}</span></div>`).join('') || empty('No chats yet.')}",
  "  <form data-f=\"friend\" class=\"card\">${field('Message a friend (their email)', 'email', 'type=\"email\" required')}<div class=\"row\"><button class=\"btn\">Start chat</button></div></form>",
  "  <h2>Groups</h2>${groups.filter(g => !mine.has('g_' + g.id)).map(g => `<div class=\"card\"><b>${h(g.name)}</b> <button class=\"btn alt\" data-a=\"join\" data-v=\"${h(g.id)}\">Join</button></div>`).join('')}",
  "  <form data-f=\"group\" class=\"card\">${field('Create a group', 'name', 'required maxlength=\"60\"')}<div class=\"row\"><button class=\"btn\">Create</button></div></form>`;",
  "};",
  "const openRoom = r => { location.hash = '#/room/' + r.room; };",
  "forms.friend = async v => openRoom(await api('startChat', v));",
  "forms.group = async v => openRoom(await api('createGroup', v));",
  "clicks.join = async groupId => openRoom(await api('joinGroup', { groupId }));",
  "let room = '';",
  "const bubbles = list => list.map(m => `<div class=\"msg ${m.uid === me.user.id ? 'mine' : ''}\"><small><b>${h(m.name)}</b></small><br>${h(m.text)}</div>`).join('') || empty('Say hello.');",
  "pages.room = async r => {",
  "  room = r;",
  "  const d = await api('messages', { room });",
  "  clearInterval(timer);",
  "  timer = setInterval(() => { if (!document.hidden) refreshRoom().catch(() => {}); }, 8000);",
  "  return `<h2>${h(d.name)}</h2><div id=\"msgs\">${bubbles(d.messages)}</div><form data-f=\"send\" class=\"row\"><input name=\"text\" required maxlength=\"1000\" aria-label=\"Message\" placeholder=\"Type a message\" style=\"flex:1;width:auto\"><button class=\"btn\">Send</button></form>`;",
  "};",
  "async function refreshRoom() { const r = room, d = await api('messages', { room: r }), box = document.getElementById('msgs'); if (box && r === room) box.innerHTML = bubbles(d.messages); }",
  "forms.send = async (v, f) => { await api('send', { room, text: v.text }); f.reset(); await refreshRoom(); };",
  "",
  "pages.teach = async () => {",
  "  if (me.user.role !== 'tutor' && !me.admin) {",
  "    const a = me.application;",
  "    if (a?.status === 'pending') return `<h2>Teach on Klassroot</h2>${empty('Your application is waiting for review.')}`;",
  "    return `<h2>Teach on Klassroot</h2>${a?.status === 'rejected' ? empty('Your last application was not approved. You can apply again.') : ''}<form data-f=\"apply\" class=\"card\">${field('Subjects you teach', 'subjects', 'required')}${field('Phone number', 'phone', 'type=\"tel\" required')}${area('About you and your qualifications', 'about', '', 'required')}<div class=\"row\"><button class=\"btn\">Apply</button></div></form>`;",
  "  }",
  "  const t = await api('teaching');",
  "  return `<h2>My classes and courses</h2><p>You receive ${100 - me.feePercent}% of each sale as earnings.</p><div class=\"row\"><a class=\"btn\" href=\"#/edit/new-class\">New live class</a><a class=\"btn\" href=\"#/edit/new-course\">New course</a></div><br>",
  "  ${t.courses.map(c => `<div class=\"card\"><h3>${h(c.title)}</h3><p>${h(c.kind)} · ${c.price ? naira(c.price) : 'Free'} · <span class=\"tag\">${c.published ? 'published' : 'draft'}</span></p><a class=\"btn alt\" href=\"#/edit/${h(c.id)}\">Edit</a></div>`).join('')}",
  "  <details><summary>Add past questions or a quiz</summary><form data-f=\"addQuiz\">${field('Title', 'title', 'required')}<label>Type<select name=\"body\">${['WAEC', 'NECO', 'JAMB', 'Post-UTME', 'Quiz'].map(x => `<option>${x}</option>`).join('')}</select></label>${field('Subject', 'subject', 'required')}${field('Year (optional)', 'year')}<p>${Q_HELP}</p>${area('Questions', 'questions', '', 'required rows=\"10\" placeholder=\"What is 2 + 2?&#10;3&#10;*4&#10;5\"')}<div class=\"row\"><button class=\"btn\">Publish questions</button></div></form></details>",
  "  <h2>Student work</h2>${t.submissions.map(s => `<div class=\"card\"><h3>${h(s.name)}: ${h(s.itemTitle)}</h3><p>${h(s.courseTitle)} · ${h(s.type)}</p><p class=\"pre\">${h(s.text)}</p><form data-f=\"mark\" data-id=\"${h(s.id)}\">${field('Mark', 'mark', 'required maxlength=\"20\"', s.mark)}${area('Feedback', 'feedback', s.feedback)}<div class=\"row\"><button class=\"btn alt\">Save mark</button></div></form></div>`).join('') || empty('No submissions yet.')}`;",
  "};",
  "forms.apply = async v => { await api('apply', v); me = await api('me'); await render(); };",
  "forms.addQuiz = async (v, f) => { await api('saveQuiz', { ...v, questions: parseQ(v.questions) }); f.reset(); toast('Published'); };",
  "forms.mark = async (v, f) => { await api('markWork', { subId: f.dataset.id, ...v }); toast('Saved'); };",
  "",
  "const itemBox = (it = {}) => `<div class=\"card item\" data-id=\"${h(it.id)}\"><label>Type<select data-k=\"type\">${['lesson', 'classwork', 'test', 'homework'].map(t => `<option ${it.type === t ? 'selected' : ''}>${t}</option>`).join('')}</select></label>",
  "<label>Title<input data-k=\"title\" value=\"${h(it.title)}\" required></label><label>Notes or instructions<textarea data-k=\"body\">${h(it.body)}</textarea></label>",
  "<label>Video or material link (https, optional)<input data-k=\"video\" type=\"url\" value=\"${h(it.video)}\"></label><label>Test questions (tests only)<textarea data-k=\"questions\" placeholder=\"${h(Q_HELP)}\">${h(textQ(it.questions))}</textarea></label>",
  "<div class=\"row\"><button type=\"button\" class=\"btn alt\" data-a=\"up\">Move up</button><button type=\"button\" class=\"btn red\" data-a=\"remove\">Remove</button></div></div>`;",
  "let editing = {};",
  "pages.edit = async key => {",
  "  const isNew = key.startsWith('new-');",
  "  const c = isNew ? { kind: key.slice(4), items: [], exam: [], passMark: 50, published: true } : (await api('course', { courseId: key, edit: true })).course;",
  "  if (!c.exam) throw new Error('You cannot edit this');",
  "  editing = { courseId: isNew ? '' : key, kind: c.kind };",
  "  return `<h2>${isNew ? 'New' : 'Edit'} ${c.kind === 'class' ? 'live class' : 'course'}</h2><form data-f=\"save\">",
  "  <div class=\"card\">${field('Title', 'title', 'required maxlength=\"120\"', c.title)}${area('Description', 'desc', c.desc, 'required')}${field('Price in ₦ (0 for free, otherwise 100 or more)', 'price', 'type=\"number\" min=\"0\" required', (c.price || 0) / 100)}",
  "  ${c.kind === 'class' ? field('Class days and time', 'schedule', 'placeholder=\"Mondays 5pm\"', c.schedule) + field('Live meeting link (Google Meet, Zoom...)', 'meetingLink', 'type=\"url\"', c.meetingLink) : ''}</div>",
  "  <h2>Lessons, classwork, tests and homework</h2><div id=\"items\">${c.items.map(itemBox).join('')}</div><button type=\"button\" class=\"btn alt\" data-a=\"addItem\">Add item</button>",
  "  <div class=\"card\" style=\"margin-top:14px\"><h3>Final exam (gives a certificate)</h3><p>${Q_HELP}</p>${area('Exam questions (optional)', 'exam', textQ(c.exam), 'rows=\"8\"')}${field('Pass mark (%)', 'passMark', 'type=\"number\" min=\"1\" max=\"100\"', c.passMark)}<label><input type=\"checkbox\" name=\"published\" ${c.published ? 'checked' : ''}>Published (students can see it)</label></div>",
  "  <button class=\"btn big\">Save</button></form>`;",
  "};",
  "clicks.addItem = () => document.getElementById('items').insertAdjacentHTML('beforeend', itemBox());",
  "clicks.remove = (_, el) => { if (confirm('Remove this item?')) el.closest('.item').remove(); };",
  "clicks.up = (_, el) => { const i = el.closest('.item'); if (i.previousElementSibling) i.previousElementSibling.before(i); };",
  "forms.save = async v => {",
  "  const items = [...document.querySelectorAll('.item')].map(box => {",
  "    const it = { id: box.dataset.id };",
  "    box.querySelectorAll('[data-k]').forEach(x => it[x.dataset.k] = x.value);",
  "    it.questions = it.type === 'test' ? parseQ(it.questions) : [];",
  "    return it;",
  "  });",
  "  const r = await api('saveCourse', { ...editing, ...v, items, exam: parseQ(v.exam), published: !!v.published });",
  "  toast('Saved'); location.hash = '#/course/' + r.courseId;",
  "};",
  "",
  "pages.admin = async () => {",
  "  const a = await api('admin');",
  "  return `<h2>Tutor applications</h2>${a.applications.map(x => `<div class=\"card\"><h3>${h(x.name)}</h3><p>${h(x.email)} · ${h(x.phone)} · ${h(x.subjects)}</p><p class=\"pre\">${h(x.about)}</p><div class=\"row\"><button class=\"btn\" data-a=\"approve\" data-v=\"${h(x.uid)}\">Approve</button><button class=\"btn red\" data-a=\"reject\" data-v=\"${h(x.uid)}\">Reject</button></div></div>`).join('') || empty('None waiting.')}",
  "  <h2>Withdrawal requests</h2><p>Send the money from your bank or Paystack dashboard first, then tap “I have paid”.</p>${a.withdrawals.map(w => `<div class=\"card\"><h3>${naira(w.amount)}</h3><p>${h(w.bank)} · ${h(w.account)} · ${h(w.accountName)}<br>${h(w.email)}</p><div class=\"row\"><button class=\"btn\" data-a=\"paid\" data-v=\"${h(w.id)}\">I have paid</button><button class=\"btn red\" data-a=\"refuse\" data-v=\"${h(w.id)}\">Reject and refund</button></div></div>`).join('') || empty('None waiting.')}",
  "  <h2>Post news</h2><form data-f=\"news\" class=\"card\">${field('Title', 'title', 'required')}${area('Story', 'body', '', 'required')}<div class=\"row\"><button class=\"btn\">Publish</button></div></form>",
  "  <h2>All classes and courses</h2>${a.courses.map(c => `<div class=\"card\"><b>${h(c.title)}</b> by ${h(c.tutorName)} <button class=\"btn alt\" data-a=\"${c.published ? 'hide' : 'show'}\" data-v=\"${h(c.id)}\">${c.published ? 'Unpublish' : 'Publish'}</button></div>`).join('') || empty('None yet.')}`;",
  "};",
  "const act = async (name, body) => { await api(name, body); await render(); };",
  "clicks.approve = uid => act('review', { uid, approve: true });",
  "clicks.reject = uid => act('review', { uid, approve: false });",
  "clicks.paid = withdrawalId => confirm('Have you sent this money?') && act('payout', { withdrawalId, paid: true });",
  "clicks.refuse = withdrawalId => confirm('Reject and return the money?') && act('payout', { withdrawalId, paid: false });",
  "clicks.hide = courseId => act('setPublished', { courseId, published: false });",
  "clicks.show = courseId => act('setPublished', { courseId, published: true });",
  "forms.news = async (v, f) => { await api('postNews', v); f.reset(); toast('News published'); };",
  "",
  "/* ---------- router and events ---------- */",
  "let turn = 0;",
  "async function render() {",
  "  clearInterval(timer);",
  "  const mine = ++turn;",
  "  const [, page = 'home', arg] = location.hash.split('/');",
  "  if (!user || !me) {",
  "    if (page === 'verify' && arg) {",
  "      try { const body = await pages.verify(decodeURIComponent(arg)); if (mine === turn) app.innerHTML = `<main style=\"margin-top:20px\">${body}</main>`; }",
  "      catch (e) { toast(e.message); landing(); }",
  "    } else landing();",
  "    return;",
  "  }",
  "  try {",
  "    const body = await (pages[page] || pages.home)(arg && decodeURIComponent(arg));",
  "    if (mine === turn) shell(body);",
  "  } catch (e) {",
  "    if (mine === turn) shell(`<div class=\"card\"><h3>Could not load this page</h3><p>${h(e.message)}</p><a class=\"btn\" href=\"#/home\">Go home</a></div>`);",
  "  }",
  "}",
  "async function run(fn, button) {",
  "  if (button) button.disabled = true;",
  "  try { await fn(); }",
  "  catch (e) { toast(String(e.message).replace('Firebase: ', '')); }",
  "  finally { if (button) button.disabled = false; }",
  "}",
  "document.addEventListener('submit', e => {",
  "  const f = e.target, name = f.dataset.f;",
  "  if (!forms[name]) return;",
  "  e.preventDefault();",
  "  const v = values(f), btn = e.submitter;",
  "  run(() => forms[name](v, f, btn), btn);",
  "});",
  "document.addEventListener('click', e => {",
  "  const b = e.target.closest('[data-a]');",
  "  if (b) run(() => clicks[b.dataset.a](b.dataset.v, b), b);",
  "});",
  "document.addEventListener('change', e => { if (e.target.id === 'filter') document.getElementById('quizzes').innerHTML = quizCards(e.target.value); });",
  "addEventListener('hashchange', () => { scrollTo(0, 0); render(); });",
  "",
  "/* ---------- start ---------- */",
  "(async () => {",
  "  const params = new URLSearchParams(location.search);",
  "  if (/^[a-z0-9]{8}$/.test(params.get('ref') || '')) store.set('kr_ref', params.get('ref'));",
  "  if (params.get('reference')) store.set('kr_pay', params.get('reference'));",
  "  if (location.search) history.replaceState(null, '', location.pathname + location.hash);",
  "  try {",
  "    const r = await fetch('/api/config');",
  "    const cfg = await r.json();",
  "    const f = cfg.firebase;",
  "    if (!f.apiKey || !f.authDomain || !f.projectId) throw new Error('Missing settings: ' + cfg.missing.join(', '));",
  "    if (cfg.missing.length) console.warn('Missing server settings:', cfg.missing);",
  "    const [{ initializeApp }, authLib] = await Promise.all([import(FB + 'firebase-app.js'), import(FB + 'firebase-auth.js')]);",
  "    A = authLib;",
  "    auth = A.getAuth(initializeApp(f));",
  "  } catch (e) {",
  "    console.error(e);",
  "    landing(`<div class=\"card\"><h3>Setup not finished</h3><p>Sign in is unavailable. Check that _worker.js was uploaded with this page and that the Cloudflare variables are set.</p><p>${h(e.message.startsWith('Missing') ? e.message : '')}</p></div>`);",
  "    return;",
  "  }",
  "  A.onAuthStateChanged(auth, async u => {",
  "    user = u; me = null;",
  "    if (!u) return render();",
  "    try {",
  "      if (pendingName) await A.updateProfile(u, { displayName: pendingName });",
  "      me = await api('me', { name: pendingName || u.displayName || '', ref: store.get('kr_ref') || '' });",
  "      pendingName = ''; store.set('kr_ref', '');",
  "      const ref = store.get('kr_pay');",
  "      if (ref) {",
  "        store.set('kr_pay', '');",
  "        try { const p = await api('verifyPayment', { reference: ref }); toast(p.status === 'success' ? 'Payment confirmed. Your wallet is funded.' : 'Payment not completed yet.'); location.hash = '#/wallet'; }",
  "        catch (e) { toast(e.message); }",
  "      }",
  "      await render();",
  "    } catch (e) {",
  "      toast(e.message);",
  "      landing(`<div class=\"card\"><h3>Could not open your account</h3><p>${h(e.message)}</p><button class=\"btn alt\" data-a=\"signout\">Sign out</button></div>`);",
  "    }",
  "  });",
  "})();",
  "</script>",
  "</body>",
  "</html>",
  "",
].join('\n');

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) {
      if (url.pathname === '/favicon.ico') return new Response(null, { status: 404 });
      return new Response(PAGE, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' } });
    }
    try {
      const name = url.pathname.slice(5);
      if (name === 'config') {
        const c = config(env);
        const missing = [!c.apiKey && 'FIREBASE_API_KEY', !c.authDomain && 'FIREBASE_AUTH_DOMAIN', !c.projectId && 'FIREBASE_PROJECT_ID', !serviceAccount(env) && 'FIREBASE_SERVICE_ACCOUNT', !paystackKey(env) && 'PAYSTACK_SECRET_KEY'].filter(Boolean);
        return json({ firebase: c, missing });
      }
      const db = database(env);
      if (name === 'paystack-webhook' && req.method === 'POST') {
        const raw = await req.text();
        const key = await crypto.subtle.importKey('raw', E.encode(paystackKey(env)), { name: 'HMAC', hash: 'SHA-512' }, false, ['verify']);
        const sig = req.headers.get('x-paystack-signature') || '';
        const bytes = Uint8Array.from(sig.match(/[0-9a-f]{2}/gi) || [], h => parseInt(h, 16));
        if (!await crypto.subtle.verify('HMAC', key, bytes, E.encode(raw))) return json({ error: 'Bad signature' }, 401);
        const event = JSON.parse(raw);
        // Ignore payments that belong to other apps on the same Paystack account.
        if (event.event === 'charge.success' && String(event.data.reference).startsWith('kr_')) await settle(env, db, event.data.reference);
        return json({ ok: true });
      }
      if (req.method !== 'POST') throw new Err('Use POST', 405);
      const b = await req.json().catch(() => ({}));
      if (name === 'verifyCertificate') {
        const c = await db.get('kr_certs/' + id(b.certificate));
        if (!c) throw new Err('No certificate with that number', 404);
        const { uid, ...pub } = c;
        return json({ certificate: pub });
      }
      if (!Object.hasOwn(actions, name)) throw new Err('Not found', 404);
      return json(await actions[name]({ db, env, b, me: await whoami(req, env), origin: url.origin }));
    } catch (e) {
      if (!(e instanceof Err)) console.log(e.stack || e);
      return json({ error: e instanceof Err ? e.message : 'Something went wrong' }, e.status || 500);
    }
  },
};
