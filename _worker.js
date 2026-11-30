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

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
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
