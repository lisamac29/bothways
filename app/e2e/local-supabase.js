// A small stand-in for Supabase, so the two-partner tests never touch the live database.
// It loads the real migrations into a local Postgres and answers the few calls the app makes, running each one as
// the signed-in person, so the real row-level security and triggers apply. There is no realtime: the app falls
// back to re-reading every 3 seconds. Needs `psql` and a local Postgres where PGUSER is a superuser.
const { execFileSync, spawn } = require('child_process');
const http = require('http'), path = require('path'), crypto = require('crypto');
const PORT = 8135, DB = 'bothways_e2e', sqlDir = path.join(__dirname, '../supabase');
exports.API = `http://localhost:${PORT}`;
const links = {}; // email -> the newest sign-in link "sent" to it
const testers = new Set();

const psqlSync = (db, ...args) => execFileSync('psql', ['-X', '-q', '-v', 'ON_ERROR_STOP=1', '-d', db, ...args], { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
/** Runs SQL with :'v0', :'v1'... filled in from vars, as `user` if given. Rejects with the database's message. */
const query = (sql, vars = [], user = null) => new Promise((resolve, reject) => {
  const p = spawn('psql', ['-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-d', DB, ...vars.flatMap((v, i) => ['-v', `v${i}=${v}`]), '-v', `uid=${user ?? ''}`]);
  let out = '', err = ''; p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (err += d));
  p.on('close', (c) => (c ? reject(new Error((err.match(/ERROR:\s+(.*)/) || [0, err])[1])) : resolve(out.trim())));
  p.stdin.end(user ? `begin; set local role authenticated; set local "request.jwt.claim.sub" = :'uid';\n${sql};\ncommit;` : `${sql};`);
});
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const token = (id) => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: id, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}.c2lnbmF0dXJl`;
const userOf = (req) => { try { return JSON.parse(Buffer.from(req.headers.authorization.split('.')[1], 'base64url')).sub ?? null; } catch { return null; } };
const ident = (s) => { if (!/^[a-z_]+$/.test(s)) throw new Error('bad name ' + s); return s; };

async function answer(req, url, body) {
  const at = url.pathname;
  if (at === '/auth/v1/otp') {
    const email = body.email.toLowerCase();
    try {
      await query("insert into auth.users (id, email) select gen_random_uuid(), :'v0' where not exists (select 1 from auth.users where email = :'v0')", [email]);
    } catch { return [500, { code: 500, error_code: 'unexpected_failure', msg: 'Database error saving new user' }]; }
    links[email] = { to: url.searchParams.get('redirect_to') };
    return [200, {}];
  }
  const me = userOf(req);
  if (at === '/auth/v1/user') {
    const email = me && await query("select email from auth.users where id = :'v0'", [me]);
    return email ? [200, { id: me, aud: 'authenticated', role: 'authenticated', email, is_anonymous: false, app_metadata: {}, user_metadata: {} }] : [403, { msg: 'no user' }];
  }
  if (at === '/auth/v1/logout') return [204];
  if (at.startsWith('/rest/v1/rpc/')) {
    const keys = Object.keys(body ?? {});
    const args = keys.map((k, i) => `${ident(k)} => :'v${i}'`).join(', ');
    const out = await query(`select to_json(public.${ident(at.slice(13))}(${args}))`, keys.map((k) => (typeof body[k] === 'object' ? JSON.stringify(body[k]) : String(body[k]))), me);
    return [200, out ? JSON.parse(out) : null];
  }
  const table = ident(at.replace('/rest/v1/', ''));
  if (req.method === 'GET') {
    const cols = url.searchParams.get('select').split(',').map((c) => ident(c.trim())).join(', ');
    const where = [...url.searchParams].filter(([k]) => k !== 'select' && k !== 'limit');
    const rows = JSON.parse(await query(`select coalesce(json_agg(t), '[]') from (select ${cols} from public.${table} where ${where.map(([k], i) => `${ident(k)} = :'v${i}'`).join(' and ')}) t`, where.map(([, v]) => v.replace(/^eq\./, '')), me));
    if (!/pgrst\.object/.test(req.headers.accept ?? '')) return [200, rows];
    return rows.length === 1 ? [200, rows[0]] : [406, { code: 'PGRST116', message: 'no rows' }];
  }
  const keys = Object.keys(body).map(ident);
  await query(`insert into public.${table} (${keys}) select ${keys} from json_populate_record(null::public.${table}, :'v0') on conflict (user_id) do update set ${keys.map((k) => `${k} = excluded.${k}`)}`, [JSON.stringify(body)], me);
  return [201];
}

exports.start = async () => {
  psqlSync('postgres', '-c', `drop database if exists ${DB}`, '-c', `create database ${DB}`);
  try { psqlSync('postgres', '-c', 'create role anon nologin', '-c', 'create role authenticated nologin'); } catch { /* already there */ }
  // The stub's own create role lines fail harmlessly when the roles exist, so don't stop on them.
  execFileSync('psql', ['-X', '-q', '-d', DB, '-f', `${sqlDir}/tests/local-auth-stub.sql`], { stdio: 'ignore' });
  for (const f of ['0001_init', '0003_testers']) psqlSync(DB, '-f', `${sqlDir}/migrations/${f}.sql`);
  psqlSync(DB, '-c', 'grant select, insert, update on public.consents to authenticated'); // Supabase's default
  http.createServer((req, res) => {
    let raw = ''; req.on('data', (d) => (raw += d));
    req.on('end', async () => {
      res.setHeader('access-control-allow-origin', '*'); res.setHeader('access-control-allow-headers', '*, authorization'); res.setHeader('access-control-allow-methods', '*');
      if (req.method === 'OPTIONS') return res.writeHead(204).end();
      let status, out;
      try { [status, out] = await answer(req, new URL(req.url, exports.API), raw ? JSON.parse(raw) : null); } catch (e) { status = 400; out = { code: 'P0001', message: e.message }; }
      res.writeHead(status, { 'content-type': 'application/json' }).end(out === undefined ? '' : JSON.stringify(out));
    });
  }).listen(PORT);
};
exports.addTester = async (email) => { if (!testers.has(email)) { testers.add(email); await query("insert into private.testers values (:'v0')", [email]); } };
/** Opens the newest emailed link for this address: confirms it, and returns where the browser lands. */
exports.openLink = async (email) => {
  const link = links[email];
  if (!link) throw new Error('No sign-in email was sent to ' + email);
  delete links[email];
  const id = await query("update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now()) where email = :'v0' returning id", [email]);
  return `${link.to}#access_token=${token(id)}&expires_in=3600&refresh_token=${crypto.randomUUID()}&token_type=bearer&type=magiclink`;
};
exports.query = query;

let n = 0;
exports.count = () => n;
/** Signs this page in through the real email screen, as a new tester. */
exports.signIn = async (page) => {
  const email = `tester${++n}@example.com`;
  await exports.addTester(email);
  await page.getByLabel('Your email').fill(email, { timeout: 20000 });
  await page.getByRole('button', { name: 'Email me a sign-in link' }).click();
  await page.getByText('Check your email').waitFor({ timeout: 20000 });
  const link = await exports.openLink(email);
  await page.goto('about:blank'); // only the part after # differs, so a plain goto wouldn't reload
  await page.goto(link);
  await page.getByLabel('Your first name').waitFor({ timeout: 20000 });
  return email;
};
