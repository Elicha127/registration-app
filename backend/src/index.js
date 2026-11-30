import C from './config.js';

const enc = new TextEncoder();
const PAGE = 25;
const COOKIE = '__Host-session';
const COLS = "id, event_code||'-'||printf('%04d',id) AS number, last_name, first_name, phone_norm, email, gender, church, days, is_adventist, religion, wants_study, gift, created_at";

const json = (d, s = 200, h = {}) =>
  new Response(JSON.stringify(d), {
    status: s,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...h },
  });

// ---------- Sécurité : HMAC, session, origine ----------
const b64u = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function hmac(secret, data) {
  const k = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64u(await crypto.subtle.sign('HMAC', k, enc.encode(data)));
}
// Compare deux textes via leur HMAC : durée indépendante du contenu
const same = async (a, b, key) => (await hmac(key, a)) === (await hmac(key, b));

async function makeToken(env) {
  const p = b64u(enc.encode(JSON.stringify({ exp: Date.now() + 8 * 3600e3 })));
  return p + '.' + (await hmac(env.SESSION_SECRET, p));
}
async function isAdmin(req, env) {
  if (!env.SESSION_SECRET) return false;
  const m = (req.headers.get('cookie') || '').match(/(?:^|; )__Host-session=([^;]+)/);
  if (!m) return false;
  const [p, sig] = m[1].split('.');
  if (!p || !sig || !(await same(sig, await hmac(env.SESSION_SECRET, p), env.SESSION_SECRET))) return false;
  try { return JSON.parse(atob(p.replace(/-/g, '+').replace(/_/g, '/'))).exp > Date.now(); } catch { return false; }
}
// Anti-CSRF : même origine + en-tête personnalisé sur toute requête qui modifie
const sameOrigin = (req, url) => req.headers.get('origin') === url.origin && req.headers.get('x-requested-with') === 'fetch';
const limited = async (rl, key) => rl && !(await rl.limit({ key })).success;

// ---------- Validation (toujours côté serveur) ----------
function clean(b) {
  const e = {}, v = {};
  const s = (x, max) => String(x ?? '').normalize('NFC').replace(/\s+/g, ' ').trim().slice(0, max);
  const nameRe = /^[\p{L}][\p{L} '’-]{1,59}$/u;
  v.last_name = s(b.last_name, 60);
  v.first_name = s(b.first_name, 60);
  if (!nameRe.test(v.last_name)) e.last_name = 'Nom invalide (2 à 60 lettres).';
  if (!nameRe.test(v.first_name)) e.first_name = 'Prénom invalide (2 à 60 lettres).';
  // Branchement : adventiste ou non
  v.adventist = b.adventist === 'oui' ? 1 : b.adventist === 'non' ? 0 : null;
  if (v.adventist === null) e.adventist = 'Veuillez répondre.';
  v.church = ''; v.religion = ''; v.study = null; v.gift = '';
  if (v.adventist === 1) {
    v.church = s(b.church, 80);
    if (v.church.length < 2) e.church = 'Indiquez votre église de provenance.';
  }
  if (v.adventist === 0) {
    v.religion = s(b.religion, 60);
    v.study = b.study === 'oui' ? 1 : b.study === 'non' ? 0 : null;
    if (v.study === null) e.study = 'Veuillez répondre.';
    v.gift = (C.gifts || []).includes(b.gift) ? b.gift : '';
  }
  // Le téléphone n’est demandé que pour les adventistes et les non-adventistes qui acceptent l’étude
  const needPhone = v.adventist === 1 || v.study === 1;
  v.phone_norm = '';
  if (needPhone) {
    let p = s(b.phone, 30).replace(/[\s().-]/g, '');
    if (p.startsWith('00')) p = '+' + p.slice(2);
    if (!p.startsWith('+')) p = C.defaultCountryCode + p;
    if (!/^\+\d{8,15}$/.test(p)) e.phone = 'Numéro de téléphone invalide.';
    v.phone_norm = p;
  }
  v.email = s(b.email, 254).toLowerCase();
  if (v.email ? !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.email) : C.requireEmail) e.email = 'Adresse e-mail invalide.';
  v.gender = C.showGender && ['M', 'F'].includes(b.gender) ? b.gender : '';
  const got = Array.isArray(b.days) ? b.days : [];
  v.days = C.showDays ? (C.days || []).filter((d) => got.includes(d)).join(', ') : '';
  if (!needPhone) { v.email = ''; delete e.email; }
  return { e, v };
}

async function turnstile(token, secret, ip) {
  if (!token || !secret) return false;
  const f = new FormData();
  f.append('secret', secret);
  f.append('response', String(token));
  if (ip !== 'local') f.append('remoteip', ip);
  const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: f });
  return (await r.json()).success === true;
}

// ---------- Routes publiques ----------
async function register(req, env, url, ip) {
  if (!sameOrigin(req, url)) return json({ ok: false, error: 'Requête refusée.' }, 403);
  if (await limited(env.RL_REGISTER, ip)) return json({ ok: false, error: 'Trop de tentatives, réessayez dans une minute.' }, 429);
  if (!(req.headers.get('content-type') || '').includes('application/json')) return json({ ok: false, error: 'Format invalide.' }, 415);
  const raw = await req.text();
  if (raw.length > 4096) return json({ ok: false, error: 'Requête trop volumineuse.' }, 413);
  let b;
  try { b = JSON.parse(raw); } catch { return json({ ok: false, error: 'JSON invalide.' }, 400); }
  if (!b || typeof b !== 'object') return json({ ok: false, error: 'JSON invalide.' }, 400);
  const { e, v } = clean(b);
  if (Object.keys(e).length) return json({ ok: false, errors: e }, 422);
  if (!(await turnstile(b.ts, env.TURNSTILE_SECRET, ip))) return json({ ok: false, error: 'Vérification anti-robot échouée. Rechargez la page.' }, 403);
  try {
    const r = await env.DB.prepare('INSERT INTO registrations (event_code,last_name,first_name,phone_norm,email,gender,church,days,is_adventist,religion,wants_study,gift) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12)')
      .bind(C.code, v.last_name, v.first_name, v.phone_norm || null, v.email || null, v.gender || null, v.church || null, v.days || null, v.adventist, v.religion || null, v.study, v.gift || null).run();
    return json({ ok: true, number: `${C.code}-${String(r.meta.last_row_id).padStart(4, '0')}` }, 201);
  } catch (err) {
    if (/UNIQUE/i.test(String(err.message))) return json({ ok: false, error: 'Ce numéro de téléphone est déjà inscrit.' }, 409);
    throw err;
  }
}

async function login(req, env, url, ip) {
  if (!sameOrigin(req, url)) return json({ ok: false, error: 'Requête refusée.' }, 403);
  if (await limited(env.RL_LOGIN, ip)) return json({ ok: false, error: 'Trop de tentatives, patientez une minute.' }, 429);
  if (!env.ADMIN_PASSWORD || !env.SESSION_SECRET) { console.error('Secrets manquants'); return json({ ok: false, error: 'Configuration manquante.' }, 500); }
  let b = {};
  try { b = await req.json(); } catch { /* corps invalide */ }
  if (!(await same(String(b.password || ''), env.ADMIN_PASSWORD, env.SESSION_SECRET))) return json({ ok: false, error: 'Mot de passe incorrect.' }, 401);
  return json({ ok: true }, 200, { 'set-cookie': `${COOKIE}=${await makeToken(env)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=28800` });
}

// ---------- Routes administrateur (session obligatoire) ----------
function where(url) {
  const q = (url.searchParams.get('q') || '').trim().slice(0, 60);
  const g = url.searchParams.get('gender') || '';
  let sql = 'event_code=?1';
  const p = [C.code];
  if (q) {
    sql += " AND (last_name LIKE ?2 ESCAPE '\\' OR first_name LIKE ?2 ESCAPE '\\' OR phone_norm LIKE ?2 ESCAPE '\\')";
    p.push('%' + q.replace(/[\\%_]/g, '\\$&') + '%');
  }
  if (['M', 'F'].includes(g)) { sql += ` AND gender=?${p.length + 1}`; p.push(g); }
  return { sql, p };
}

async function admin(env, url, p, m) {
  const db = env.DB;
  if (p === '/api/admin/logout' && m === 'POST') return json({ ok: true }, 200, { 'set-cookie': `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0` });
  if (p === '/api/admin/stats' && m === 'GET') {
    const [t, d, c, g] = await db.batch([
      db.prepare('SELECT COUNT(*) n FROM registrations WHERE event_code=?1').bind(C.code),
      db.prepare('SELECT substr(created_at,1,10) day, COUNT(*) n FROM registrations WHERE event_code=?1 GROUP BY day ORDER BY day DESC LIMIT 14').bind(C.code),
      db.prepare("SELECT COALESCE(NULLIF(church,''),'Non précisée') church, COUNT(*) n FROM registrations WHERE event_code=?1 AND church IS NOT NULL GROUP BY 1 ORDER BY n DESC LIMIT 10").bind(C.code),
      db.prepare('SELECT SUM(is_adventist=1) a, SUM(is_adventist=0) n, SUM(wants_study=1) s FROM registrations WHERE event_code=?1').bind(C.code),
    ]);
    return json({ ok: true, total: t.results[0].n, days: d.results, churches: c.results, split: g.results[0] });
  }
  const q = where(url);
  if (p === '/api/admin/registrations' && m === 'GET') {
    const page = Math.max(1, parseInt(url.searchParams.get('page')) || 1);
    const [t, l] = await db.batch([
      db.prepare(`SELECT COUNT(*) n FROM registrations WHERE ${q.sql}`).bind(...q.p),
      db.prepare(`SELECT ${COLS} FROM registrations WHERE ${q.sql} ORDER BY id DESC LIMIT ${PAGE} OFFSET ?${q.p.length + 1}`).bind(...q.p, (page - 1) * PAGE),
    ]);
    return json({ ok: true, total: t.results[0].n, page, pageSize: PAGE, rows: l.results });
  }
  if (p === '/api/admin/export' && m === 'GET') {
    const r = await db.prepare(`SELECT ${COLS} FROM registrations WHERE ${q.sql} ORDER BY id LIMIT 5000`).bind(...q.p).all();
    return json({ ok: true, code: C.code, rows: r.results });
  }
  const one = p.match(/^\/api\/admin\/registrations\/(\d+)$/);
  if (one) {
    const id = Number(one[1]);
    if (m === 'GET') {
      const r = await db.prepare(`SELECT ${COLS} FROM registrations WHERE id=?1 AND event_code=?2`).bind(id, C.code).first();
      return r ? json({ ok: true, row: r }) : json({ ok: false, error: 'Introuvable.' }, 404);
    }
    if (m === 'DELETE') {
      await db.prepare('DELETE FROM registrations WHERE id=?1 AND event_code=?2').bind(id, C.code).run();
      return json({ ok: true });
    }
  }
  return json({ ok: false, error: 'Introuvable.' }, 404);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url), p = url.pathname, m = req.method;
    const ip = req.headers.get('cf-connecting-ip') || 'local';
    try {
      if (p === '/api/config' && m === 'GET') return json({ ...C, siteKey: env.TURNSTILE_SITEKEY });
      if (p === '/api/register' && m === 'POST') return await register(req, env, url, ip);
      if (p === '/api/admin/login' && m === 'POST') return await login(req, env, url, ip);
      if (p.startsWith('/api/admin/')) {
        if (!(await isAdmin(req, env))) return json({ ok: false, error: 'Non autorisé.' }, 401);
        if (m !== 'GET' && !sameOrigin(req, url)) return json({ ok: false, error: 'Requête refusée.' }, 403);
        return await admin(env, url, p, m);
      }
    } catch (err) {
      console.error(err);
      return json({ ok: false, error: 'Erreur serveur.' }, 500);
    }
    return json({ ok: false, error: 'Introuvable.' }, 404);
  },
};
