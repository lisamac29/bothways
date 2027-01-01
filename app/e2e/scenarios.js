// Plays the made-up couples in scenarios.json through the web app as both partners, and saves what each phone showed.
// It uses the LIVE database: each couple makes two guest accounts, and deletes them at the end.
// Supabase limits new guest accounts per hour from one address, so avoid running all ten more than once an hour.
// Usage: npx expo export --platform web && npm run scenarios -- [ids...]     (needs Playwright)
//   APP_URL=https://... plays them on a hosted copy instead of ./dist. OUT=folder sets where results go.
const { chromium } = require('playwright'); const fs=require('fs'),http=require('http'),path=require('path');
const ids=process.argv.slice(2), OUT=process.env.OUT||'/tmp/bothways-scenarios', PORT=8134, BASE='/bothways';
const URL_=process.env.APP_URL||`http://localhost:${PORT}${BASE}/`;
if(!process.env.APP_URL)http.createServer((q,res)=>{const u=q.url.split('?')[0];let p=path.join('dist',u.replace(BASE,''));if(!fs.existsSync(p)||fs.statSync(p).isDirectory())p='dist/index.html';res.writeHead(200,{'content-type':p.endsWith('.js')?'text/javascript':'text/html'});fs.createReadStream(p).pipe(res);}).listen(PORT);
const all=JSON.parse(fs.readFileSync(__dirname+'/scenarios.json')).filter(s=>!ids.length||ids.includes(String(s.id)));
fs.mkdirSync(OUT,{recursive:true});
async function play(br,s){
  const log=[]; const rec=(k,v)=>log.push([k,v]); const pages={};
  const T=20000;
  const tap=(p,t)=>p.getByRole('button',{name:t}).first().click({timeout:T});
  const see=(p,t)=>p.getByText(t,{exact:false}).first().waitFor({timeout:T});
  const fill=(p,l,v)=>p.getByLabel(l,{exact:false}).first().fill(v,{timeout:T});
  const text=async p=>(await p.locator('body').innerText()).replace(/\n+/g,'\n');
  const shot=(p,n)=>p.screenshot({path:`${OUT}/${s.id}-${n}.png`,fullPage:true});
  // Records the advice shown under a box, if any.
  const ADVICE=/[^\n]*(can land as an attack|argument about the exceptions|more than one problem|may land as blame|sits under it|easier to say yes)[^\n]*/g;
  const hint=async(p,k)=>{await p.waitForTimeout(150);rec(k,((await text(p)).match(ADVICE)||['(no advice)']).join(' / '));};
  const note=async(p,k)=>rec('support note '+k,await p.getByText('1800RESPECT on 1800 737 732').count()>0);
  const reword=async(p,r)=>{const w=s[r].reworded;if(!w||!await p.getByText('Try it this way').count())return;
    await fill(p,'One recent time it happened',w.happened);for(const f of w.feelings)await tap(p,f);await fill(p,'I was hoping for',w.hope);
    await shot(p,`reword-${r}`);await tap(p,'Use this wording');rec(`problem ${r} suggestion`,await p.getByLabel('The problem, as I see it').inputValue());await hint(p,`problem ${r} advice after`);};
  const mk=async()=>{const c=await br.newContext({viewport:{width:390,height:844}});const p=await c.newPage();p.on('pageerror',e=>rec('PAGEERROR',e.message));await p.goto(URL_);await p.getByLabel('Your first name').waitFor({timeout:T}).catch(()=>{});return p;};
  const consent=async p=>{const o=p.getByRole('checkbox',{checked:false});while(await o.count()){await o.first().click();await p.waitForTimeout(100);}};
  try{
    const A=pages.A=await mk(),B=pages.B=await mk(); const P={A,B};
    await fill(A,'Your first name',s.a);await consent(A);await tap(A,'Start a new couple');
    const code=(await A.locator('text=/^[A-Z2-9]{6}$/').first().textContent({timeout:T})).trim();rec('code',code);
    await tap(B,'I have a code');await fill(B,'Your first name',s.b);await fill(B,'Code',code);await consent(B);await tap(B,'Link our phones');
    for(const r of 'AB'){await see(P[r],'what’s the problem for you');await fill(P[r],'The problem, as I see it',s[r].problem);await hint(P[r],`problem ${r} advice`);await note(P[r],`problem ${r}`);await reword(P[r],r);await shot(P[r],`problem-${r}`);await tap(P[r],'Share with');}
    const pk=P[s.pick],ot=P[s.pick==='A'?'B':'A'];
    await see(pk,'How you each see it');rec('both views',await text(pk));await tap(pk,'Start with mine');const nm=pk.getByLabel('Give it a short name');rec('suggested name',await nm.inputValue());if(!await nm.inputValue())await nm.fill(s.topicName||'How we talk to each other');await shot(pk,'name');await tap(pk,'Suggest this name');
    await see(ot,'would like to talk about');rec('topic offered',await text(ot));await shot(ot,'topic');await tap(ot,'OK, let');
    for(const r of 'AB'){const p=P[r],d=s[r];await see(p,'Get ready privately');
      await fill(p,'What happened?',d.fact);await hint(p,`fact ${r} advice`);
      await fill(p,'How did you feel',d.feel);await fill(p,'What matters to you',d.need);await fill(p,'specific thing',d.request);
      await fill(p,'is there a worry',d.fear);await fill(p,'what do you tend to do',d.pattern);await fill(p,'One thing you appreciate',d.appreciate);
      await hint(p,`prep ${r} advice`);await note(p,`prep ${r}`);const t=await text(p);rec(`opener ${r}`,(t.match(/Your gentle opener\n([^\n]*)/)||[])[1]);await shot(p,`prep-${r}`);await tap(p,'prepared');}
    for(const r of 'AB')await tap(P[r],/I’m ready/);
    await see(A,'Start with something good');await see(B,'Start with something good');rec('appreciate A',await text(A));await shot(A,'appreciate');
    for(const r of 'AB')await tap(P[r],/shared these/);
    const turn=async(sp,li,para,miss)=>{await see(sp,'You have the floor');await see(li,'Just listen');rec('floor speaker',await text(sp));await shot(sp,'floor-'+(sp===A?'A':'B'));
      if(miss){await tap(sp,'said it');await fill(li,'What I heard',miss);await hint(li,'paraphrase hint');await tap(li,'Check with');await see(sp,'Is that what you meant');await tap(sp,'Not quite');await see(sp,'the part they missed');
        await tap(li,'repair phrase');await tap(li,'feeling defensive');await see(sp,'Can you say that more gently');rec('repair on speaker',await text(sp));await shot(sp,'repair');
        await tap(sp,'Pause');await tap(sp,'20 minutes');await see(li,'called a break');rec('pause',await text(li));await tap(li,'calm and ready');await tap(sp,'calm and ready');await see(sp,'You have the floor');}
      await tap(sp,'said it');await fill(li,'What I heard',para);await tap(li,'Check with');await see(sp,'Is that what you meant');rec('check',await text(sp));await tap(sp,'Yes, that');await tap(li,'considered');};
    await turn(A,B,s.paraB,s.missB);await turn(B,A,s.paraA);
    await see(A,'Name the pattern');await see(B,'Name the pattern');rec('pattern',await text(A));await shot(A,'pattern');
    for(const r of 'AB')await tap(P[r],/That’s us/);
    for(const r of 'AB'){await fill(P[r],'I will',s['agree'+r]);await hint(P[r],`agree ${r} hint`);await note(P[r],`agree ${r}`);await shot(P[r],`agree-${r}`);await tap(P[r],'Add my step');}
    let i=0;for(const r of 'AB'){const p=P[r];await see(p,'Private debrief');await p.getByRole('button',{name:new RegExp('How okay.* '+s.rate[i++])}).click();await p.getByRole('button',{name:new RegExp('How heard.* '+s.rate[i++])}).click();await tap(p,'Finish');await see(p,'Coming up');rec('summary '+r,await text(p));await shot(p,'summary-'+r);}
    rec('result','finished');
  }catch(e){rec('result','STOPPED '+e.message.split('\n').slice(0,4).join(' | '));for(const k in pages)rec('at '+k,await text(pages[k]).catch(()=>''));}
  for(const k in pages){const p=pages[k];try{await tap(p,'Support and settings');await tap(p,/^(Leave and delete my account|Delete my account)$/);await tap(p,'Yes, delete my account');await see(p,'Start a new couple');rec('deleted '+k,true);}catch(e){rec('deleted '+k,'FAILED '+e.message.split('\n')[0]);}}
  fs.writeFileSync(`${OUT}/${s.id}.json`,JSON.stringify(log,null,1));
  console.log(s.id,s.title,'|',log.find(l=>l[0]==='result')[1],'|',log.filter(l=>l[0].startsWith('deleted')).map(l=>l[1]).join(),'|',log.filter(l=>l[0]==='PAGEERROR').length,'errors');
}
(async()=>{const br=await chromium.launch();const q=[...all];await Promise.all(Array.from({length:5},async()=>{while(q.length)await play(br,q.shift());}));await br.close();process.exit(0);})();
