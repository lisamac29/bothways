// End-to-end test: two partners in two separate browsers against a LOCAL copy of the database.
// Usage: EXPO_PUBLIC_SUPABASE_URL=http://localhost:8135 npx expo export --platform web && PGUSER=postgres node e2e/live-two-partner.js   (needs Playwright)

const { chromium } = require('playwright');
const local = require('./local-supabase');
const http=require('http'),fs=require('fs'),path=require('path');
const PORT=8133;
const WEB_DIR=process.env.WEB_DIR || 'dist';
// BASE matches expo.experiments.baseUrl in app.json (the GitHub Pages path).
const BASE=process.env.BASE ?? '/bothways';
// Serve like GitHub Pages: files under BASE, and 404.html (a copy of index.html) for anything else.
http.createServer((q,r)=>{const u=q.url.split('?')[0];let p=u.startsWith(BASE+'/')||u===BASE?path.join(WEB_DIR,u.slice(BASE.length)):null;let code=200;if(!p||!fs.existsSync(p)||fs.statSync(p).isDirectory()){p=path.join(WEB_DIR,'index.html');code=u===BASE||u===BASE+'/'?200:404;}r.writeHead(code,{'content-type':p.endsWith('.js')?'text/javascript':'text/html'});fs.createReadStream(p).pipe(r)}).listen(PORT);
const results=[]; const ok=(name, pass, extra='')=>{results.push([pass?'PASS':'FAIL',name,extra]); console.log(pass?'PASS':'FAIL', name, extra);};
(async () => {
  await local.start();
  const b = await chromium.launch();
  const errs=[];
  // Consent is two ticks on the welcome and join screens, recorded when the person continues.
  const consent = async (p) => {
    const open = p.getByRole('checkbox', { checked: false });
    while (await open.count()) { await open.first().click(); await p.waitForTimeout(150); }
  };
  const mk = async (url='/', agree=true) => { const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage(); p.on('pageerror', e => errs.push(e.message)); await p.route('https://www.google.com/**', r => r.fulfill({ contentType: 'text/html', body: '<title>weather today</title>search results' })); await p.goto('http://localhost:'+PORT+BASE+(url==='/'||url==='signed-out'?'/':url)); await p.waitForTimeout(1500); if (url !== 'signed-out') await local.signIn(p); return p; };
  const tap = async (p, t, opts={}) => { if (t === 'Start a new couple' || t === 'Link our phones') await consent(p); await p.getByRole('button', { name: t, exact: !!opts.exact }).first().click({ timeout: 15000 }); await p.waitForTimeout(opts.wait ?? 1200); };
  const fill = (p, l, v) => p.getByLabel(l, { exact: false }).first().fill(v);
  const see = async (p, t, ms=12000) => { try { await p.getByText(t, { exact: false }).first().waitFor({ timeout: ms }); return true; } catch { return false; } };
  const answer = async (p, flagAfraid=false) => { for (let i=0;i<5;i++) await p.getByRole('button', { name: (flagAfraid && i===1) ? 'Yes' : 'No', exact: true }).nth(i).click(); await p.getByRole('button', { name: 'Yes', exact: true }).nth(5).click(); };
  const body = (p) => p.locator('body').innerText();

  // ---------- Consent ----------
  const S = await mk('signed-out', false);
  ok('Signed out, only the email sign-in screen shows', await see(S, 'Email me a sign-in link') && !await S.getByRole('button', { name: 'Start a new couple' }).count());
  await fill(S, 'Your email', 'stranger@example.com'); await tap(S, 'Email me a sign-in link');
  ok('An address that is not on the list is refused', await see(S, 'isn’t on the list yet'));
  ok('No account was made for it', await local.query("select count(*) from auth.users where email = 'stranger@example.com'") === '0');
  await S.goto('about:blank'); await S.goto('http://localhost:'+PORT+BASE+'/join?code=ABC234#error=access_denied&error_code=otp_expired');
  ok('A used or expired link says so', await see(S, 'expired or was already used'));
  const P0 = await mk('/', false);
  ok('The sign-in tokens are gone from the address bar', !/access_token/.test(P0.url()), P0.url());
  ok('First screen asks for a name and two ticks, nothing more', await P0.getByRole('checkbox').count() === 2 && await see(P0, 'Start a new couple'));
  ok('Exit button is on the first screen', await P0.getByRole('button', { name: 'Quick exit' }).count() > 0);
  await fill(P0, 'Your first name', 'TestP0');
  const boxes = await P0.getByRole('checkbox').all();
  await boxes[0].click();
  ok('Cannot start until both boxes are ticked', await P0.getByRole('button', { name: 'Start a new couple' }).isDisabled());
  await tap(P0, 'Privacy policy', { exact: true });
  ok('Privacy policy opens', await see(P0, 'Access, correction and complaints'));
  await P0.getByRole('button', { name: 'Back', exact: true }).last().click(); await P0.waitForTimeout(800);
  ok('Ticks are kept after reading the policy', (await P0.getByRole('checkbox', { checked: true }).count()) === 1);
  await boxes[1].click();
  await P0.getByRole('button', { name: 'Start a new couple' }).click(); await P0.waitForTimeout(2500);
  ok('Agreeing and starting goes straight to the invite', await see(P0, 'Invite your partner'));
  await P0.reload(); await P0.waitForTimeout(4000);
  ok('Consent is remembered after a reload', await see(P0, 'Invite your partner'));

  // ---------- Scenario 1: full conversation ----------
  const A = await mk();
  await fill(A, 'Your first name', 'TestSam'); await tap(A, 'Start a new couple');
  const code = (await A.locator('text=/^[A-Z2-9]{6}$/').first().textContent()).trim();
  ok('A creates couple and gets a code', /^[A-Z2-9]{6}$/.test(code), code);
  ok('Share invite button shown', await A.getByRole('button',{name:'Share invite'}).count() > 0);
  await A.context().grantPermissions(['clipboard-read','clipboard-write']);
  await tap(A, 'Share invite');
  const clip = await A.evaluate(() => navigator.clipboard.readText()).catch(() => '');
  ok('Invite is copied with a web link to this site', clip.includes('http://localhost:'+PORT+BASE+'/join?code='+code), clip.slice(-80));
  const B0 = await mk();
  await tap(B0, 'I have a code'); await fill(B0, 'Your first name', 'TestAlex'); await fill(B0, 'Code', 'ZZZZZZ'); await tap(B0, 'Link our phones');
  ok('Wrong code is rejected with a message', await see(B0, 'doesn’t match'));
  const B = await mk('/join?code=' + code.toLowerCase());
  ok('Invite link prefills the code', (await B.getByLabel('Code').inputValue()) === code);
  const bEmail = `tester${local.count()}@example.com`;
  await fill(B, 'Your first name', 'TestAlex'); await tap(B, 'Link our phones');
  ok('A moves on as soon as B joins, without refreshing', await see(A, 'what’s the problem for you'));
  const C = await mk();
  await tap(C, 'I have a code'); await fill(C, 'Your first name', 'TestEve'); await fill(C, 'Code', code); await tap(C, 'Link our phones');
  ok('A third person cannot join a full couple', await see(C, 'already has two partners'));
  ok('Both reach "What\'s the problem?"', await see(A, 'what’s the problem for you') && await see(B, 'what’s the problem for you'));
  await fill(A, 'The problem, as I see it', 'You never help after dinner');
  ok('Harsh wording gets help to say it another way', await see(A, 'Try it this way'));
  await fill(A, 'One recent time it happened', 'I washed up alone on Tuesday'); await tap(A, 'tired', { exact: true });
  await tap(A, 'Use this wording');
  ok('New wording applied', (await A.getByLabel('The problem, as I see it').inputValue()) === 'When I washed up alone on Tuesday, I felt tired.');
  await tap(A, 'Share with');
  await fill(B, 'The problem, as I see it', 'Reminders the moment I sit down'); await tap(B, 'Share with');
  ok('Each sees both views of the problem', await see(A, 'Reminders the moment I sit down') && await see(B, 'I washed up alone on Tuesday'));
  await tap(B, 'Start with mine'); await fill(B, 'Give it a short name', 'Evenings at home'); await tap(B, 'Suggest this name');
  ok('A is asked to accept B\'s topic', await see(A, 'would like to talk about'));
  await tap(A, 'OK, let');
  for (const [p, tag] of [[A, 'A'], [B, 'B']]) {
    await fill(p, 'What happened?', 'SECRET-FACT-' + tag); await fill(p, 'How did you feel', 'SECRET-FEEL-' + tag);
    await fill(p, 'What matters to you', 'SECRET-NEED-' + tag); await fill(p, 'specific thing', 'SECRET-ASK-' + tag);
    await fill(p, 'is there a worry', 'SECRET-FEAR-' + tag); await fill(p, 'what do you tend to do', 'PATTERN-' + tag);
    await fill(p, 'One thing you appreciate', 'APPRECIATE-' + tag);
    await tap(p, 'prepared');
  }
  // simultaneous ready taps
  await Promise.all([A.getByRole('button',{name:'I’m ready'}).click(), B.getByRole('button',{name:'I’m ready'}).click()]);
  ok('Simultaneous "ready" taps both count', await see(A, 'Start with something good', 15000) && await see(B, 'Start with something good', 15000));
  ok('Appreciation shared both ways', await see(A, 'APPRECIATE-B') && await see(B, 'APPRECIATE-A'));
  await Promise.all([A.getByRole('button',{name:'We’ve shared these'}).click(), B.getByRole('button',{name:'We’ve shared these'}).click()]);
  ok('Simultaneous "shared" taps both count', await see(A, 'You have the floor', 15000));
  ok('B is told to listen', await see(B, 'Just listen'));
  ok('A sees own opener built from prep', await see(A, 'SECRET-FEEL-A'));
  ok('A sees own private worry prompt', await see(A, 'SECRET-FEAR-A'));
  const bText = await body(B);
  ok('B never sees A\'s private prep', !/SECRET-(FACT|FEEL|NEED|ASK|FEAR)-A/.test(bText));
  await tap(B, 'repair phrase'); await tap(B, 'Can we slow down');
  ok('Repair phrase shows on the other phone', await see(A, 'Can we slow down a little'));
  await tap(A, 'Park it for later'); await fill(A, 'Topic to park', 'Who books holidays'); await tap(A, 'Park it', { exact: true });
  ok('Parked topic count shows on the other phone', await see(B, '(1 parked)'));
  await tap(A, 'said it');
  await fill(B, 'What I heard', 'You feel tired'); await tap(B, 'Check with');
  ok('Speaker sees the paraphrase', await see(A, 'You feel tired'));
  await tap(A, 'Not quite');
  ok('"Not quite" sends the speaker back to clarify', await see(A, 'Try saying the part they missed'));
  await tap(A, 'said it'); await fill(B, 'What I heard', 'You feel tired and unseen'); await tap(B, 'Check with'); await tap(A, 'Yes, that');
  ok('Listener gets the consider step', await see(B, 'consider TestSam’s side'));
  ok('Speaker waits while listener considers', await see(A, 'taking a moment to consider'));
  // timeout
  await tap(B, 'Pause'); await tap(B, '20 minutes');
  ok('Pause stops both phones', await see(A, 'called a break') && await see(B, 'You called a break'));
  ok('Skip-timer is hidden in live mode', await A.getByRole('button',{name:'Skip the timer'}).count() === 0);
  await tap(A, 'calm and ready');
  ok('One partner back is not enough', await see(A, 'Waiting for TestAlex to be ready'));
  await tap(B, 'calm and ready');
  ok('Both back resumes where they were', await see(B, 'consider TestSam’s side'));
  await tap(B, 'considered');
  await tap(B, 'said it'); await fill(A, 'What I heard', 'You want downtime'); await tap(A, 'Check with'); await tap(B, 'Yes, that'); await tap(A, 'considered');
  ok('Shared pattern shows both "tend to" answers', await see(A, 'PATTERN-A') && await see(A, 'PATTERN-B'));
  await tap(A, 'That’s us'); await tap(B, 'That’s us');
  await fill(A, 'I will', 'Say it early'); await tap(A, 'Add my step'); await fill(B, 'I will', 'Dishes by 8'); await tap(B, 'Add my step');
  await A.getByRole('button', { name: /How okay.* 2/ }).click(); await A.getByRole('button', { name: /How heard.* 4/ }).click(); await tap(A, 'Finish');
  ok('A low rating points to a counsellor', await see(A, 'That one was hard'));
  ok('Summary shows both steps and the parked topic', await see(A, 'Dishes by 8') && await see(A, 'Who books holidays'));
  ok('A sees B still debriefing', await see(A, 'still doing their debrief'));
  await B.getByRole('button', { name: /How okay.* 4/ }).click(); await B.getByRole('button', { name: /How heard.* 5/ }).click(); await tap(B, 'Finish');
  await B.reload(); await B.waitForTimeout(5000);
  ok('Reloading keeps B signed in on the summary', await see(B, 'Nice work'));
  ok('No save-your-phone card once signed in by email', !await B.getByText('Save your account').count());
  await tap(A, 'Start another conversation');
  ok('New conversation starts at "What\'s the problem?" on both', await see(A, 'what’s the problem for you') && await see(B, 'what’s the problem for you'));
  // sign out and back in on another browser
  await B.getByRole('button',{name:'Support and settings'}).click(); await B.waitForTimeout(500);
  ok('Settings shows who is signed in', await see(B, 'Signed in as ' + bEmail));
  await tap(B, 'Sign out');
  ok('Signing out returns to the sign-in screen', await see(B, 'Email me a sign-in link'));
  await fill(B, 'Your email', bEmail); await tap(B, 'Email me a sign-in link'); await see(B, 'Check your email');
  await B.goto('about:blank'); await B.goto(await local.openLink(bEmail));
  ok('Signing in again returns to the same conversation', await see(B, 'what’s the problem for you'));
  // leave
  await A.getByRole('button',{name:'Support and settings'}).click(); await A.waitForTimeout(800);
  ok('Settings shows support lines', await see(A, '1800RESPECT'));
  await tap(A, 'Leave and delete my account'); await tap(A, 'Yes, delete my account and data', { wait: 3000 });
  ok('After deleting, A is signed out', await see(A, 'Email me a sign-in link'));
  ok('B sees that joint conversations have ended', await see(B, 'Joint conversations have ended', 15000));
  
  await B.getByRole('button',{name:'Support and settings'}).click(); await B.waitForTimeout(800);
  await tap(B, 'Leave and delete my account'); await tap(B, 'Yes, delete my account and data', { wait: 3000 });
  ok('B is signed out after leaving', await see(B, 'Email me a sign-in link'));

  // ---------- Scenario 2: no safety questions; quick exit ----------
  const A2 = await mk(), B2 = await mk();
  ok('The first screen points anyone afraid of their partner to support', await see(A2, '1800RESPECT on 1800 737 732'));
  await fill(A2, 'Your first name', 'TestSam2'); await tap(A2, 'Start a new couple');
  const code2 = (await A2.locator('text=/^[A-Z2-9]{6}$/').first().textContent()).trim();
  await tap(B2, 'I have a code'); await fill(B2, 'Your first name', 'TestAlex2'); await fill(B2, 'Code', code2); await tap(B2, 'Link our phones');
  ok('Once B joins, both go straight to the problem, with no questions', await see(A2, 'what’s the problem for you', 15000) && await see(B2, 'what’s the problem for you'));
  ok('No safety questions anywhere in the start', !/afraid of your partner\?|physically hurt/i.test(await body(B2)));
  await B2.getByRole('button', { name: 'Quick exit' }).first().click();
  await B2.waitForURL(/google\.com/, { timeout: 8000 }).catch(() => {});
  ok('Quick exit replaces the page with a weather search', B2.url().includes('google.com/search?q=weather'), B2.url());
  await B2.goBack().catch(() => {}); await B2.waitForTimeout(1500);
  ok('Back does not return to Bothways', !B2.url().includes(BASE), B2.url());
  await B2.goto('http://localhost:'+PORT+BASE+'/'); await B2.waitForTimeout(4000);
  ok('Reopening the site returns to the same place', await see(B2, 'what’s the problem for you'));

  for (const p of [A2, B2, P0]) { await p.getByRole('button',{name:'Support and settings'}).click(); await p.waitForTimeout(800); await tap(p, /^(Leave and delete my account|Delete my account)$/); await tap(p, 'Yes, delete my account and data', { wait: 3000 }); }

  console.log('\nPAGE ERRORS:', errs.length ? errs : 'none');
  console.log(`\nSUMMARY ${results.filter(r=>r[0]==='PASS').length}/${results.length} passed`);
  
  await b.close(); process.exit(0);
})().catch(e => { console.log('CRASH', e.message.split('\n').slice(0,3).join(' | ')); console.log(`SUMMARY ${results.filter(r=>r[0]==='PASS').length}/${results.length} passed before crash`); process.exit(1); });
