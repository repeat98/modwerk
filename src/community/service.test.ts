/// <reference types="node" />
import { DatabaseSync } from 'node:sqlite'
import type { SQLInputValue } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { USAGE_CONSENT_VERSION } from '../legal/policy'
import { cleanupUsage } from '../../server/usage'
import { handleApi } from '../../server/api'
import { handleCommunity } from '../../server/transport'
import { digest } from '../../server/security'
import { signGithubPayload } from '../../server/github'
import { notificationLines } from './notification-text'
import { COMMUNITY_MODULES } from './modules'
import { PAUSED_MODULE_IDS, isBetaModule } from '../catalog/availability'
// Paused modules that nobody can download, beta access or not.
const PAUSED = PAUSED_MODULE_IDS.filter(id => !isBetaModule(id))
import type { Database, Statement, Env } from '../../server/platform'
const databases:DatabaseSync[]=[]
function adapter(db:DatabaseSync):Database{
 function statement(sql:string,values:SQLInputValue[]=[]):Statement{return {
  bind(...args){return statement(sql,args as SQLInputValue[])},
  async first<T>(){return (db.prepare(sql).get(...values) as T|undefined)??null},
  async all<T>(){return {results:db.prepare(sql).all(...values) as T[]}},
  async run(){return {meta:{changes:Number(db.prepare(sql).run(...values).changes)}}}
 }}
 return {prepare:statement,async batch(items){db.exec('BEGIN');try{const result=[];for(const item of items)result.push(await item.run());db.exec('COMMIT');return result}catch(error){db.exec('ROLLBACK');throw error}}}
}
async function fixture(){
 const db=new DatabaseSync(':memory:');databases.push(db);db.exec(readFileSync(new URL('../../migrations/0001_community.sql',import.meta.url),'utf8'));db.exec(readFileSync(new URL('../../migrations/0003_module_publications.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('../../migrations/0004_sign_in_grants.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('../../migrations/0005_configuration_choosers.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('../../migrations/0006_configuration_versions.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('../../migrations/0007_guest_only_admin.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('../../migrations/0008_private_usage.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('../../migrations/0009_module_downloads.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('../../migrations/0042_usage_breakdowns.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('../../migrations/0083_usage_machine_coverage.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('../../migrations/0104_usage_model_cycles.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('../../migrations/0051_support_and_hourly_usage.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('../../migrations/0052_module_first_download.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('../../migrations/0011_forum_accounts.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('../../migrations/0012_better_auth.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('../../migrations/0066_beta_testers.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('../../migrations/0067_configuration_reports.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('../../migrations/0054_discord_invitation.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('../../migrations/0061_page_traffic.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('../../migrations/0010_issue_reports.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('../../migrations/0013_issue_privacy.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('../../migrations/0015_forum_machines.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('../../migrations/0016_module_maintainers.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('../../migrations/0020_issue_forum_threads.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('../../migrations/0014_account_requests.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('../../migrations/0113_module_bookmarks.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('../../migrations/0023_module_forum_threads.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('../../migrations/0027_forum_organization.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('../../migrations/0024_activity_notifications.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('../../migrations/0025_github_issue_tracking.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('../../migrations/0031_announcements.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('../../migrations/0057_announcement_visibility.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('../../migrations/0018_account_policy.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('../../migrations/0032_web_push.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('../../migrations/0034_module_update_notifications.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('../../migrations/0037_profile_pictures.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('../../migrations/0038_direct_messages.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('../../migrations/0041_issue_closed_at.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('../../migrations/0060_module_working_reports.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('../../migrations/0068_report_triage.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('../../migrations/0021_social_onboarding.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('../../migrations/0063_github_actions.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('../../migrations/0072_octatrack_diagnostics.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('../../migrations/0089_octatrack_count_daily.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('../../migrations/0087_shared_read_cache.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('../../migrations/0097_site_count_daily.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('../../migrations/0112_developer_member_links.sql',import.meta.url),'utf8'))
 const env:Env={DB:adapter(db),APP_URL:'https://octamod.test',ADMIN_KEY_SHA256:await digest(adminKey)}
 const objects=new Map<string,ArrayBuffer>()
 env.MEDIA={async put(key,bytes){objects.set(key,bytes)},async get(key){const bytes=objects.get(key);return bytes?{body:new ReadableStream({start(controller){controller.enqueue(new Uint8Array(bytes));controller.close()}})}:null},async delete(key){objects.delete(key)}}
 const tokens={author:'a'.repeat(64),other:'b'.repeat(64)}
 for(const [role,name] of [['author','Author guest'],['other','Another guest']] as const){
  db.prepare('INSERT INTO users(id,display_name,username,email_verified) VALUES(?,?,?,1)').run(role,name,role)
  db.prepare('INSERT INTO sessions(token_hash,user_id,expires) VALUES(?,?,?)').run(await digest(tokens[role]),role,Math.floor(Date.now()/1000)+600)
 }
 async function call(path:string,method='GET',body?:unknown,auth='',origin=env.APP_URL!,admin=''){
  // Usage calls in this helper represent a visitor who explicitly opted in.
  const headers:Record<string,string>={Origin:origin};if(path.startsWith('/usage/'))headers['X-Octamod-Usage-Consent']=USAGE_CONSENT_VERSION;if(auth)headers.Cookie=auth;if(admin)headers['X-Octamod-Admin']=admin
  if(body!==undefined)headers['Content-Type']='application/json'
  return handleApi(new Request(env.APP_URL+'/api'+path,{method,headers,body:body!==undefined?JSON.stringify(body):undefined}),env)
 }
 async function openAdmin(key=adminKey){return call('/auth/admin','POST',{key})}
 const admin=(await (await openAdmin()).json()).token as string
 return {db,env,call,tokens,admin,openAdmin}
}
const adminKey='e'.repeat(64)
const issueContext={model:'mk2',flash:'flashed',os:'1.40C',modules:[{id:'recorder-loop-fix',version:'0.1.0'}],keepStockFx2:true,build:'c'.repeat(64)}
const otLog=readFileSync(new URL('../../sdk/runtime/logging/tests/expected.log',import.meta.url),'utf8')
const issue=(extra:Record<string,unknown>={})=>({title:'Knob issue',steps:'Load recorder-loop-fix, turn knob A',expected:'Sweep',actual:'Freeze',displayName:'Listener',context:issueContext,log:otLog,...extra})
afterEach(()=>{vi.useRealTimers();for(const db of databases.splice(0))db.close()})
const details={moduleId:'new-filter',title:'New filter',repositoryUrl:'https://github.com/sambanks/example/tree/main/modules/filter',description:'Original filter',usage:'Choose the filter',testReportUrl:'https://github.com/sambanks/example/blob/main/TESTS.md',stressNotes:'Eight tracks under stress',qualityNotes:'Emulator only; hardware untested',resourceNotes:'100 words; CPU not measured',license:'Original code, MIT; own capture',rightsConfirmed:true}
describe('community access and review',()=>{
 it('counts outstanding work across all three admin queues', async () => {
  const { call, db, admin } = await fixture()
  const counts = async () => (await call('/admin/overview', 'GET', undefined, '', undefined, admin)).json()
  expect(await counts()).toMatchObject({ issues: 0, forum: 0, requests: 0 })
  db.exec(`
    INSERT INTO issues(id,module_id,author_login,reporter_id,title,body) VALUES('issue','mod','author','other','Title','Body');
    INSERT INTO forum_threads(id,user_id,title,category) VALUES('thread','author','Title','general');
    INSERT INTO forum_posts(id,thread_id,user_id,body) VALUES('post','thread','author','Body');
    INSERT INTO forum_reports(id,post_id,user_id,reason) VALUES('report','post','other','Reason');
    INSERT INTO forum_shouts(id,user_id,body) VALUES('shout','author','Body');
    INSERT INTO forum_shout_reports(id,shout_id,user_id,reason) VALUES('shout-report','shout','other','Reason');
    INSERT INTO conversations(id,pair_key) VALUES('dm','author:other');
    INSERT INTO conversation_members(conversation_id,user_id) VALUES('dm','author'),('dm','other');
    INSERT INTO message_reports(id,conversation_id,user_id,reason) VALUES('dm-report','dm','other','Reason');
    INSERT INTO account_removal_requests(id,user_id,status) VALUES('new','author','requested'),('active','other','reviewing');
  `)
  expect(await counts()).toMatchObject({ issues: 1, forum: 3, requests: 2 })
  db.exec(`
    UPDATE issues SET status='closed';
    UPDATE forum_reports SET resolved=1;
    UPDATE message_reports SET resolved=1;
    UPDATE account_removal_requests SET status='completed' WHERE id='active';
    UPDATE account_removal_requests SET status='cancelled' WHERE id='new';
  `)
  expect(await counts()).toMatchObject({ issues: 0, forum: 1, requests: 0 })
  const ids = async (path: string) => {
    const result = await call(path, 'GET', undefined, '', undefined, admin)
    expect(result.status).toBe(200)
    return (await result.json() as { id: string }[]).map(item => item.id).sort()
  }
  expect(await ids('/admin/forum/reports?view=pending')).toEqual(['shout-report'])
  expect(await ids('/admin/forum/reports?view=reviewed')).toEqual(['dm-report', 'report'])
  expect(await ids('/admin/account-requests?view=active')).toEqual([])
  expect(await ids('/admin/account-requests?view=archive')).toEqual(['active', 'new'])
 })
 it('does not grant publication to historical reports during migration',()=>{
  const db=new DatabaseSync(':memory:');databases.push(db)
  db.exec("CREATE TABLE issues(id TEXT PRIMARY KEY,context_json TEXT,github_url TEXT); INSERT INTO issues VALUES('private',NULL,NULL),('structured','{}',NULL),('published','{}','https://github.com/repeat98/octamod/issues/1')")
  db.exec(readFileSync(new URL('../../migrations/0013_issue_privacy.sql',import.meta.url),'utf8'))
  expect(db.prepare('SELECT id,public_sharing FROM issues ORDER BY id').all()).toEqual([{id:'private',public_sharing:0},{id:'published',public_sharing:0},{id:'structured',public_sharing:0}])
  expect(db.prepare("SELECT github_url FROM issues WHERE id='published'").get()).toEqual({github_url:'https://github.com/repeat98/octamod/issues/1'})
 })
 it('accepts module contributions through PRs only, including authors and admins',async()=>{
  const {call,db,tokens,admin}=await fixture()
  for(const path of ['/submissions','/submissions/test/media','/submissions/test/submit','/review/test','/repository/import','/repository/media']){
   for(const session of ['', 'octamod_session='+tokens.author])expect((await call(path,'POST',details,session)).status).toBe(410)
   expect((await call(path,'POST',details,'',undefined,admin)).status).toBe(410)
  }
  expect(db.prepare('SELECT COUNT(*) AS count FROM submissions').get()).toEqual({count:0})
  expect((await call('/submissions','POST',details,'','https://elsewhere.test')).status).toBe(403)
 })
 it('preserves existing publications when obsolete approval endpoints are called and keeps withdrawal private',async()=>{
  const {call,db,tokens,admin:token}=await fixture(),author='octamod_session='+tokens.author
  const asAdmin=(path:string,method='GET',body?:unknown)=>call(path,method,body,'',undefined,token)
  for(const path of ['/admin/overview','/admin/history','/admin/issues','/admin/comments']){expect((await call(path)).status).toBe(403);expect((await call(path,'GET',undefined,author)).status).toBe(403);expect((await call(path,'GET',undefined,'',undefined,'f'.repeat(64))).status).toBe(403)}
  db.prepare("INSERT INTO submissions(id,owner_id,module_id,title,repository_url,description,usage,test_report_url,stress_notes,quality_notes,resource_notes,license,rights_confirmed,status) VALUES('approved','author','new-filter','Version one','https://github.com/author/repo','Original filter','Usage','https://github.com/author/repo','Stress evidence','Quality evidence','Measured resources','MIT',1,'approved')").run()
  db.prepare("INSERT INTO module_publications(module_id,submission_id) VALUES('new-filter','approved')").run()
  expect((await asAdmin('/review/new-version','POST',{decision:'approved',evidenceVerified:true,note:'Attempted bypass'})).status).toBe(410)
  expect((await (await call('/catalog')).json())[0].title).toBe('Version one')
  expect((await call('/admin/modules/new-filter/withdraw','POST',{note:'Rights concern'},author)).status).toBe(403)
  expect((await asAdmin('/admin/modules/new-filter/withdraw','POST',{note:'Rights concern'})).status).toBe(200)
  expect(await (await call('/catalog')).json()).toEqual([])
  expect((await (await asAdmin('/admin/history')).json()).map((item:{action:string;actor:string})=>[item.action,item.actor])).toEqual([['withdrawn','Octamod administrator']])
 })
 it('accepts member comments and ratings, preserving ownership',async()=>{
  const {call,tokens}=await fixture(),session='octamod_session='+tokens.author;const posted=await call('/modules/recorder-loop-fix/comments','POST',{body:'Useful module'},session);expect(posted.status).toBe(200)
  expect((await call('/modules/recorder-loop-fix/rating','POST',{value:5},session)).status).toBe(200)
  expect((await call('/modules/recorder-loop-fix/rating','POST',{value:3},session)).status).toBe(200)
  const page=await (await call('/modules/recorder-loop-fix','GET',undefined,session)).json()
  expect(page.ratings).toEqual({average:3,count:1});expect(page.comments[0].author).toBe('Author guest');expect(page.comments[0].canDelete).toBe(true);expect(JSON.stringify(page)).not.toContain('email')
  expect((await call('/modules/recorder-loop-fix/rating','POST',{value:6},session)).status).toBe(400)
  expect((await call('/modules/recorder-loop-fix/like','POST',{liked:true},session)).status).toBe(200)
  expect((await call('/modules/recorder-loop-fix/like','POST',{liked:true},session)).status).toBe(200)
  expect((await (await call('/modules/recorder-loop-fix','GET',undefined,session)).json()).likes).toBe(1)
  expect((await call('/submissions','POST',details,session)).status).toBe(410)
  expect((await call('/modules/remix-miniverb/comments','POST',{body:'Guest remix discussion'},session)).status).toBe(404)
  expect((await call('/modules/remix-miniverb/rating','POST',{value:4},session)).status).toBe(200)
  expect((await call('/auth/email','POST',{email:'unused@example.test'})).status).toBe(404)
  const own=await (await call('/auth/session','GET',undefined,session)).json()
  expect(own).toEqual({available:true,emailAvailable:false,forumMedia:true,registrationAvailable:false,ssoProviders:[],admin:false,user:{id:own.user.id,avatar:null,displayName:'Author guest',username:'author',verified:true,betaTester:false}})
 })
 it('keeps previously uploaded private media restricted without offering new upload routes',async()=>{
  const {call,db,env,tokens}=await fixture(),auth='octamod_session='+tokens.author,other='octamod_session='+tokens.other
  db.prepare("INSERT INTO submissions(id,owner_id,module_id,title,repository_url,description,usage,test_report_url,stress_notes,quality_notes,resource_notes,license,status) VALUES('legacy','author','new-filter','Legacy','https://github.com/author/repo','Original','Usage','https://github.com/author/repo','Stress','Quality','Resources','MIT','draft')").run()
  db.prepare("INSERT INTO media(id,submission_id,kind,mime,caption,capture_type,object_key,bytes) VALUES('preview','legacy','image','image/png','Test','emulator','legacy/preview',32)").run()
  await env.MEDIA!.put('legacy/preview',new Uint8Array(32).buffer)
  expect((await call('/media/preview')).status).toBe(404)
  expect((await call('/media/preview','GET',undefined,other)).status).toBe(404)
  expect((await call('/media/preview','GET',undefined,auth)).status).toBe(200)
  expect((await call('/submissions/legacy/media','POST',{},auth)).status).toBe(410)
 })
 it('keeps report copies and logs restricted to the verified reporter and administrator',async()=>{
  const {call,tokens,admin}=await fixture()
  const result=await call('/modules/recorder-loop-fix/issues','POST',issue(),'octamod_session='+tokens.other);expect(result.status).toBe(201);expect(await result.json()).toMatchObject({author:'sambanks',github:'none'})
  const reporter='octamod_session='+tokens.other,other='octamod_session='+tokens.author,author='octamod_session='+tokens.author
  for(const session of ['',other,author,reporter])expect((await call('/admin/issues','GET',undefined,session)).status).toBe(403)
  expect((await call('/issues','GET',undefined,reporter)).status).toBe(404)
  expect(await (await call('/issues/mine')).json()).toEqual([])
  expect(await (await call('/issues/mine','GET',undefined,other)).json()).toEqual([])
  const mine=await (await call('/issues/mine','GET',undefined,reporter)).json();expect(mine).toHaveLength(1);expect(mine[0]).toMatchObject({author_login:'sambanks',status:'open'})
  const inbox=await (await call('/admin/issues','GET',undefined,'',undefined,admin)).json();expect(inbox).toHaveLength(1);expect(inbox[0].reporter).toBe('Another guest')
  expect(inbox[0]).toMatchObject({context:{...issueContext,modules:[{id:'repitch',version:'0.1.0'},{id:'miniverb',version:'0.1.2'}]},github_state:'none',log:{records:259,dropped:44}});expect(inbox[0].body).toContain('Load recorder-loop-fix, turn knob A')
  for(const session of ['',reporter])expect((await call('/admin/issues/'+inbox[0].id+'/log','GET',undefined,session)).status).toBe(403)
  const log=await call('/admin/issues/'+inbox[0].id+'/log','GET',undefined,'',undefined,admin);expect(log.status).toBe(200);expect(await log.text()).toBe(otLog)
  expect((await call('/admin/issues/'+inbox[0].id,'PATCH',{status:'closed'},reporter)).status).toBe(403)
  expect((await call('/admin/issues/'+inbox[0].id,'PATCH',{status:'closed'},'',undefined,admin)).status).toBe(200)
  expect((await (await call('/issues/mine','GET',undefined,reporter)).json())[0].status).toBe('closed')
 })
 it('accepts reports without a log or reproduction steps, checks a given reason, and accepts only the log format',async()=>{
  const {call,db,tokens}=await fixture()
  const status=async(body:Record<string,unknown>)=>(await call('/modules/recorder-loop-fix/issues','POST',body,'octamod_session='+tokens.other)).status
  expect(await status({title:'Old form',body:'Free text'})).toBe(400)
  expect(await status(issue({log:undefined,logMissing:{reason:'other',note:'no'}}))).toBe(400)
  expect(await status(issue({log:undefined,logMissing:{reason:'not-flashed'}}))).toBe(400)
  expect(await status(issue({log:'\u007fELF firmware'}))).toBe(400)
  expect(await status(issue({log:otLog.replace('# os=1.40C\n','')}))).toBe(400)
  expect(await status(issue({log:42}))).toBe(400)
  expect(await status(issue({context:{...issueContext,build:'not-a-hash'}}))).toBe(400)
  expect(await status(issue({context:{...issueContext,model:'mk3'}}))).toBe(400)
  expect(await status(issue({actual:''}))).toBe(400)
  expect(await status(issue({title:' '}))).toBe(400)
  expect(db.prepare('SELECT COUNT(*) AS count FROM issues').get()).toEqual({count:0})
  expect(await status(issue({log:undefined,logMissing:{reason:'device-does-not-boot',note:'Blank screen'}}))).toBe(201)
  expect(db.prepare('SELECT log_missing,log_missing_note FROM issues').get()).toEqual({log_missing:'device-does-not-boot',log_missing_note:'Blank screen'})
  expect(await status(issue({log:undefined,steps:undefined,expected:''}))).toBe(201)
  expect(db.prepare('SELECT log_missing,body FROM issues ORDER BY rowid DESC LIMIT 1').get()).toEqual({log_missing:null,body:expect.stringMatching(/^Actual:\n/)})
  expect(db.prepare('SELECT COUNT(*) AS count FROM issue_logs').get()).toEqual({count:0})
 })
 it('keeps private reports off GitHub, tracks public ones as GitHub issues and relays GitHub activity to the reporter',async()=>{
  const {call,db,env,admin,tokens}=await fixture()
  Object.assign(env,{GITHUB_TOKEN:'github_pat_test',GITHUB_REPOSITORY:'repeat98/octamod',GITHUB_WEBHOOK_SECRET:'hook-secret'})
  const requests:{url:string;method:string;body:Record<string,unknown>;auth:string|null}[]=[]
  let failNext=true,number=40
  vi.stubGlobal('fetch',async(input:string,init:RequestInit)=>{
   requests.push({url:String(input),method:String(init.method),body:JSON.parse(String(init.body)),auth:new Headers(init.headers).get('Authorization')})
   if(failNext){failNext=false;return Response.json({message:'Bad credentials'},{status:401})}
   return Response.json({number:++number,html_url:'https://github.com/repeat98/octamod/issues/'+number},{status:init.method==='POST'?201:200})
  })
  try{
   const reporter='octamod_session='+tokens.other
   // A private report never reaches GitHub, not even through an administrator retry.
   const saved=await call('/modules/recorder-loop-fix/issues','POST',issue(),reporter)
   expect(saved.status).toBe(201);expect(await saved.json()).toMatchObject({github:'none',githubUrl:null})
   const privateId=String(db.prepare('SELECT id FROM issues').get()!.id)
   expect((await call('/admin/issues/'+privateId+'/github','POST',{},'',undefined,admin)).status).toBe(400)
   expect(requests).toHaveLength(0)
   expect(await (await call('/modules/recorder-loop-fix/issues')).json()).toEqual({tracker:'github',issues:[],openCount:0,closedCount:0,confirmedCount:0,needsInfoCount:0,hasMore:false,allUrl:'https://github.com/repeat98/octamod/issues?q='+encodeURIComponent('is:issue is:open label:"module:recorder-loop-fix"')})
   // A public report becomes a GitHub issue straight away and gets no forum thread of its own.
   const published=await call('/modules/recorder-loop-fix/issues','POST',issue({visibility:'forum',steps:'Ping @someone about #12 <img src=x>'}),reporter)
   expect(published.status).toBe(201)
   const result=await published.json();expect(result).toMatchObject({forumThreadId:null,github:'failed',githubUrl:null})
   expect(db.prepare("SELECT COUNT(*) AS count FROM forum_threads WHERE category='issues'").get()).toEqual({count:0})
   const created=requests[0];expect(created).toMatchObject({url:'https://api.github.com/repos/repeat98/octamod/issues',method:'POST',auth:'Bearer github_pat_test'})
   expect(created.body.title).toBe('[recorder-loop-fix] Knob issue');expect(created.body.labels).toEqual(['issue-report','module:recorder-loop-fix'])
   const markdown=String(created.body.body)
   expect(markdown).toContain('by [other](https://octamod.test/forum/profile/other/)');expect(markdown).not.toContain('@sambanks');expect(markdown).toContain('| Module version | Not recorded |') // the configuration comes from the attached log, which does not list recorder-loop-fix
   expect(markdown).toContain('@\u200bsomeone');expect(markdown).toContain('#\u200b12');expect(markdown).not.toContain('<img')
   expect(markdown).not.toContain('#developer/report/');expect(markdown).toContain('Everything the reporter submitted is in this issue.')
   // The reporter agreed to publish the configuration, build fingerprint and log on GitHub.
   for(const published of ['c'.repeat(64),'<details><summary>OCTAMOD.LOG</summary>','# OCTAMOD-LOG','repitch'])expect(markdown).toContain(published)
   const [row]=await (await call('/admin/issues?status=all','GET',undefined,'',undefined,admin)).json();expect(row).toMatchObject({id:result.id,github_state:'failed',github_error:'GitHub answered 401: Bad credentials.'})
   expect((await call('/admin/issues/'+row.id+'/github','POST',{},reporter)).status).toBe(403)
   const retried=await (await call('/admin/issues/'+row.id+'/github','POST',{},'',undefined,admin)).json();expect(retried).toEqual({state:'synced',url:'https://github.com/repeat98/octamod/issues/41'})
   expect(await (await call('/admin/issues/'+row.id+'/github','POST',{},'',undefined,admin)).json()).toEqual({state:'synced'});expect(requests).toHaveLength(2)
   const publicReports=await (await call('/modules/recorder-loop-fix/issues')).json()
   expect(publicReports).toMatchObject({openCount:1,closedCount:0,hasMore:false})
   expect(publicReports.issues).toEqual([expect.objectContaining({title:'Knob issue',url:'https://github.com/repeat98/octamod/issues/41',number:41,status:'open',reporter:'other',details:expect.objectContaining({steps:'Ping @someone about #12 <img src=x>',expected:'Sweep',actual:'Freeze'})})])
   for(const secret of ['context_json','reporter_id','OCTAMOD-LOG','c'.repeat(64)])expect(JSON.stringify(publicReports)).not.toContain(secret)
   // GitHub activity: only correctly signed deliveries for this repository and a mirrored issue count.
   let delivery=0
   const hook=async(payload:unknown,{event='issues',signature,id}:{event?:string;signature?:string;id?:string}={})=>{const body=new TextEncoder().encode(JSON.stringify(payload)).buffer as ArrayBuffer;return handleApi(new Request(env.APP_URL+'/api/github/webhook',{method:'POST',headers:{'Content-Type':'application/json','X-GitHub-Event':event,'X-GitHub-Delivery':id??'delivery-'+ ++delivery,'X-Hub-Signature-256':signature??await signGithubPayload('hook-secret',body)},body}),env)}
   const repository={full_name:'repeat98/octamod'},closed={action:'closed',issue:{number:41,state_reason:'completed'},sender:{login:'sambanks'},repository}
   expect((await hook(closed,{signature:'sha256='+'0'.repeat(64)})).status).toBe(401)
   expect(await (await hook({...closed,repository:{full_name:'someone/else'}})).json()).toEqual({ok:true,handled:false})
   expect(await (await hook({...closed,issue:{number:7}})).json()).toEqual({ok:true,handled:false})
   expect(await (await hook({zen:'hi'},{event:'ping'})).json()).toEqual({ok:true,handled:false})
   const comment={action:'created',issue:{number:41},comment:{body:'Thanks, I can reproduce this on 1.40C.',user:{login:'sambanks',type:'User'}},repository}
   expect(await (await hook(comment,{event:'issue_comment',id:'comment-1'})).json()).toEqual({ok:true,handled:true})
   // A redelivery and a bot comment notify nobody.
   await hook(comment,{event:'issue_comment',id:'comment-1'})
   expect(await (await hook({...comment,comment:{body:'CI passed',user:{login:'ci-bot',type:'Bot'}}},{event:'issue_comment'})).json()).toEqual({ok:true,handled:false})
   expect((await (await call('/issues/mine','GET',undefined,reporter)).json()).find((item:{id:string})=>item.id===row.id).status).toBe('open')
   expect(await (await hook(closed,{id:'close-1'})).json()).toEqual({ok:true,handled:true})
   expect((await (await call('/issues/mine','GET',undefined,reporter)).json()).find((item:{id:string})=>item.id===row.id).status).toBe('closed')
   expect(await (await call('/modules/recorder-loop-fix/issues')).json()).toMatchObject({openCount:0,closedCount:1,issues:[]})
   expect(await (await call('/modules/recorder-loop-fix/issues?status=closed')).json()).toMatchObject({openCount:0,closedCount:1,issues:[{id:row.id,status:'closed',title:'Knob issue'}]})
   const {items}=await (await call('/notifications','GET',undefined,reporter)).json()
   expect(items).toMatchObject([{kind:'issue_resolved',github_actor:'sambanks',title:'Knob issue',url:'https://github.com/repeat98/octamod/issues/41'},{kind:'issue_comment',excerpt:'Thanks, I can reproduce this on 1.40C.'}])
   expect(notificationLines(items).map(line=>[line.text,line.href])).toEqual([
    ['@sambanks on GitHub marked your bug report “Knob issue” as fixed','#account/report/'+row.id],
    ['@sambanks on GitHub replied to your bug report “Knob issue”','#account/report/'+row.id],
   ])
   // Reopening from the admin inbox reopens the GitHub issue too.
   expect(await (await call('/admin/issues/'+row.id,'PATCH',{status:'open'},'',undefined,admin)).json()).toEqual({ok:true,github:'synced'})
   expect(requests.at(-1)).toMatchObject({url:'https://api.github.com/repos/repeat98/octamod/issues/41',method:'PATCH',body:{state:'open'}})
   expect(db.prepare('SELECT status FROM issues WHERE id=?').get(row.id)).toEqual({status:'open'})
   // Replaying the old close after a reopen must neither change status nor notify again.
   await hook(closed,{id:'close-1'})
   expect(db.prepare('SELECT status FROM issues WHERE id=?').get(row.id)).toEqual({status:'open'})
   expect((await (await call('/notifications','GET',undefined,reporter)).json()).items).toHaveLength(3)
   await call('/admin/issues/'+row.id,'PATCH',{status:'closed'},'',undefined,admin)
   const beforeEcho=(await (await call('/notifications','GET',undefined,reporter)).json()).items.length
   await hook(closed,{id:'local-change-echo'})
   expect((await (await call('/notifications','GET',undefined,reporter)).json()).items).toHaveLength(beforeEcho)
   await call('/admin/issues/'+row.id,'PATCH',{status:'open'},'',undefined,admin)
   await hook(closed,{id:'local-change-echo'})
   expect(db.prepare('SELECT status FROM issues WHERE id=?').get(row.id)).toEqual({status:'open'})
  }finally{vi.unstubAllGlobals()}
 })
 it('paginates public module reports with complete counts and keeps private and hidden reports out',async()=>{
  const {call,db,env}=await fixture()
  Object.assign(env,{GITHUB_TOKEN:'github_pat_test',GITHUB_REPOSITORY:'repeat98/octamod'})
  const description={device:'Octatrack MKII',version:'0.1.0',steps:'1. Load the module\n2. Turn the knob',expected:'Sweep',actual:'Freeze'}
  for(let index=0;index<13;index++)db.prepare("INSERT INTO issues(id,module_id,author_login,reporter_id,title,body,status,github_number,github_url,public_json,context_json) VALUES(?,'recorder-loop-fix','sambanks','other',?,'PRIVATE REPORT BODY',?,?,?,?,'PRIVATE CONFIGURATION')")
   .run('public-'+index,'Report '+index,index===12?'closed':'open',index+1,'https://github.com/repeat98/octamod/issues/'+(index+1),JSON.stringify(description))
  db.prepare("INSERT INTO issues(id,module_id,author_login,reporter_id,title,body) VALUES('private','recorder-loop-fix','sambanks','other','PRIVATE TITLE','PRIVATE REPORT BODY')").run()
  db.prepare("INSERT INTO issues(id,module_id,author_login,reporter_id,title,body,github_url,public_json) VALUES('other-module','miniverb','repeat98','other','OTHER MODULE','PRIVATE REPORT BODY','https://github.com/repeat98/octamod/issues/99',?)").run(JSON.stringify(description))
  const first=await (await call('/modules/recorder-loop-fix/issues')).json()
  expect(first).toMatchObject({openCount:12,closedCount:1,hasMore:true})
  expect(first.issues).toHaveLength(10)
  expect(first.issues[0]).toMatchObject({id:'public-11',details:description,reporter:'other',status:'open'})
  for(const secret of ['PRIVATE','OTHER MODULE','context_json','reporter_id'])expect(JSON.stringify(first)).not.toContain(secret)
  const second=await (await call('/modules/recorder-loop-fix/issues?page=1')).json()
  expect(second).toMatchObject({openCount:12,closedCount:1,hasMore:false})
  expect(second.issues.map((item:{id:string})=>item.id)).toEqual(['public-1','public-0'])
  expect(await (await call('/modules/recorder-loop-fix/issues?status=closed')).json()).toMatchObject({openCount:12,closedCount:1,hasMore:false,issues:[{id:'public-12',status:'closed'}],allUrl:'https://github.com/repeat98/octamod/issues?q='+encodeURIComponent('is:issue is:closed label:"module:recorder-loop-fix"')})
  delete env.GITHUB_TOKEN
  for(const [id,hidden] of [['visible',0],['hidden',1]] as const){
   db.prepare("INSERT INTO forum_threads(id,user_id,title,category,module_id,hidden) VALUES(?,'other',?,'issues','recorder-loop-fix',?)").run(id,id,hidden)
   db.prepare("INSERT INTO issues(id,module_id,author_login,reporter_id,title,body,forum_thread_id,public_json) VALUES(?,'recorder-loop-fix','sambanks','other',?,'PRIVATE REPORT BODY',?,?)").run(id+'-report',id,id,JSON.stringify(description))
  }
  const forumReports=await (await call('/modules/recorder-loop-fix/issues')).json()
  expect(forumReports).toMatchObject({tracker:'forum',openCount:13,closedCount:1,allUrl:null,hasMore:true})
  expect(forumReports.issues[0]).toMatchObject({id:'visible-report',url:'#forum/thread/visible',details:description,number:null})
  expect(JSON.stringify(forumReports)).not.toContain('hidden-report')
  db.prepare("UPDATE issues SET status='closed' WHERE module_id='recorder-loop-fix'").run()
  expect(await (await call('/modules/recorder-loop-fix/issues')).json()).toMatchObject({openCount:0,closedCount:14,hasMore:false,issues:[]})
  for(const query of ['?status=all','?page=-1','?page=1.5','?page=nope','?page=10001'])expect((await call('/modules/recorder-loop-fix/issues'+query)).status).toBe(400)
 })
 it('retires account-bound cloud configuration copies; configurations stay on the device',async()=>{
  const {call,tokens}=await fixture(),auth='octamod_session='+tokens.author
  const config={id:'one',name:'Live',moduleIds:['recorder-loop-fix'],moduleVersions:{'recorder-loop-fix':'0.0.9'},revision:0}
  expect((await call('/configurations','PUT',config,auth)).status).toBe(410)
  expect((await call('/configurations','GET',undefined,auth)).status).toBe(410)
  expect((await call('/configurations/one','DELETE',undefined,auth)).status).toBe(410)
 })
})

describe('separate administrator access',()=>{
 it('fails closed until a key is configured and never treats a guest session as administrator',async()=>{
  const {env,call,admin,tokens,db}=await fixture()
  expect((await (await call('/auth/session','GET',undefined,'',undefined,admin)).json()).admin).toBe(true)
  expect((await (await call('/auth/session','GET',undefined,'octamod_session='+tokens.author)).json()).admin).toBe(false)
  expect(db.prepare("SELECT COUNT(*) AS count FROM sessions WHERE user_id='administrator'").get()).toEqual({count:0})
  env.ADMIN_KEY_SHA256=undefined
  expect((await call('/admin/overview','GET',undefined,'',undefined,admin)).status).toBe(403)
  expect((await call('/auth/admin','POST',{key:adminKey})).status).toBe(503)
  env.ADMIN_KEY_SHA256='not-a-digest'
  expect((await call('/admin/overview','GET',undefined,'',undefined,admin)).status).toBe(403)
 })
 it('rejects wrong keys, throttles guessing, and revokes sessions on sign-out or key rotation',async()=>{
  const {env,call,admin,openAdmin}=await fixture()
  expect((await call('/admin/overview','GET',undefined,'',undefined,admin)).status).toBe(200)
  expect((await openAdmin('f'.repeat(64))).status).toBe(403)
  expect((await openAdmin('short')).status).toBe(403)
  expect((await call('/auth/admin','POST',{key:adminKey},'','https://elsewhere.test')).status).toBe(403)
  const second=(await (await openAdmin()).json()).token as string
  expect((await openAdmin('f'.repeat(64))).status).toBe(403)
  expect((await openAdmin()).status).toBe(429)
  expect((await call('/auth/admin','DELETE',undefined,'',undefined,second)).status).toBe(200)
  expect((await call('/admin/overview','GET',undefined,'',undefined,second)).status).toBe(403)
  expect((await call('/admin/overview','GET',undefined,'',undefined,admin)).status).toBe(200)
  env.ADMIN_KEY_SHA256=await digest('d'.repeat(64))
  expect((await call('/admin/overview','GET',undefined,'',undefined,admin)).status).toBe(403)
 })
 it('lets the administrator moderate guest comments without a guest identity',async()=>{
  const {call,admin,tokens}=await fixture(),guest='octamod_session='+tokens.author
  await call('/modules/recorder-loop-fix/comments','POST',{body:'Spam'},guest)
  const [comment]=await (await call('/admin/comments','GET',undefined,'',undefined,admin)).json() as {id:string}[]
  expect((await (await call('/modules/recorder-loop-fix','GET',undefined,'',undefined,admin)).json()).comments[0].canDelete).toBe(true)
  expect((await (await call('/modules/recorder-loop-fix')).json()).comments[0].canDelete).toBe(false)
  expect((await call('/comments/'+comment.id,'DELETE')).status).toBe(401)
  expect((await call('/comments/'+comment.id,'DELETE',undefined,'',undefined,admin)).status).toBe(200)
  expect((await (await call('/modules/recorder-loop-fix','GET',undefined,guest)).json()).comments).toEqual([])
 })
})

describe('GitHub Pages and separate backend',()=>{
 it('allows exactly the configured origin and bounded preflights, including errors',async()=>{
  const {env}=await fixture();env.APP_URL='https://octamod.github.io/octamod/'
  const allowed='https://octamod.github.io',backend='https://community.workers.dev'
  const preflight=await handleCommunity(new Request(backend+'/api/submissions',{method:'OPTIONS',headers:{Origin:allowed,'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'Authorization, Content-Type, X-Octamod-Admin'}}),env)
  expect(preflight.status).toBe(204);expect(preflight.headers.get('access-control-allow-origin')).toBe(allowed)
  expect(preflight.headers.get('access-control-allow-credentials')).toBeNull()
  const deniedHeaders:Record<string,string>[]=[{Origin:'https://evil.test','Access-Control-Request-Method':'POST'},{Origin:allowed,'Access-Control-Request-Method':'TRACE'},{Origin:allowed,'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'X-Unsafe'}]
  for(const headers of deniedHeaders)expect((await handleCommunity(new Request(backend+'/api/submissions',{method:'OPTIONS',headers}),env)).status).toBe(403)
  const error=await handleCommunity(new Request(backend+'/api/submissions',{method:'POST',headers:{Origin:allowed}}),env)
  expect(error.status).toBe(410);expect(error.headers.get('access-control-allow-origin')).toBe(allowed)
  expect((await handleCommunity(new Request(backend+'/api/auth/session',{headers:{Origin:'https://evil.test'}}),env)).status).toBe(403)
 })
 it('keeps guest ownership across domains without cookies and revokes bearer sessions',async()=>{
  const {env,tokens}=await fixture();env.SESSION_TRANSPORT='bearer'
  const endpoint='https://community.workers.dev/api'
  async function call(path:string,method='GET',body?:unknown,session=''){
   const headers=new Headers({Origin:new URL(env.APP_URL!).origin})
   if(session)headers.set('Authorization','Bearer '+session)
   if(body!==undefined)headers.set('Content-Type','application/json')
   return handleCommunity(new Request(endpoint+path,{method,headers,body:body!==undefined?JSON.stringify(body):undefined}),env)
  }
  const session=tokens.author
  const result=await call('/modules/recorder-loop-fix/comments','POST',{body:'Cross-domain member'},session)
  expect(session).toMatch(/^[a-f0-9]{64}$/);expect(result.headers.get('set-cookie')).toBeNull()
  expect(result.headers.get('access-control-expose-headers')).toBe('X-Octamod-Session, X-Modwerk-Developer, Server-Timing')
  const mine=await (await call('/modules/recorder-loop-fix','GET',undefined,session)).json();expect(mine.comments[0].canDelete).toBe(true)
  expect((await call('/submissions','POST',details,session)).status).toBe(410)
  const logout=await call('/auth/logout','POST',{},session);expect(logout.headers.get('X-Octamod-Session')).toBe('')
  expect((await (await call('/auth/session','GET',undefined,session)).json()).user).toBeNull()
 })
 it('keeps retired GitHub sign-in routes disabled and omits GitHub identity',async()=>{
  const {env}=await fixture();env.SESSION_TRANSPORT='bearer';env.APP_URL='https://octamod.github.io/octamod/'
  const endpoint='https://community.workers.dev/api',headers={Origin:'https://octamod.github.io','Content-Type':'application/json'}
  for(const path of ['/auth/github','/auth/github/callback','/auth/complete'])for(const method of ['GET','POST']){
   const result=await handleCommunity(new Request(endpoint+path,{method,headers,body:method==='POST'?'{}':undefined}),env)
   expect(result.status).toBe(410);expect(result.headers.get('location')).toBeNull();expect(result.headers.get('set-cookie')).toBeNull()
  }
  const session=await (await handleCommunity(new Request(endpoint+'/auth/session',{headers}),env)).text()
  expect(session).not.toMatch(/github/i)
 })
})

const usageEvent=(event='page_view',visitor='11111111-1111-4111-8111-111111111111',eventId=crypto.randomUUID())=>({event,visitor,eventId})
describe('administrator insights',()=>{
 it('denies guests and invalid administrators and returns empty aggregates without private identities',async()=>{
  const {call,admin,tokens}=await fixture()
  for(const auth of ['', 'octamod_session='+tokens.author])expect((await call('/admin/insights','GET',undefined,auth)).status).toBe(403)
  expect((await call('/admin/insights','GET',undefined,'',undefined,'f'.repeat(64))).status).toBe(403)
  expect((await call('/community/insights')).status).toBe(404)
  const result=await call('/admin/insights','GET',undefined,'',undefined,admin)
  expect(result.headers.get('cache-control')).toBe('no-store')
  const insights=await result.json()
  expect(insights.totals).toEqual({openIssues:0,closedIssues:0,comments:0,likes:0,ratings:0,downloads:0,published:0,mediaBytes:0})
  expect(insights.issueAges).toEqual({underWeek:0,weekToMonth:0,overMonth:0,oldest:null})
  expect(insights.modules.find((module:{moduleId:string})=>module.moduleId==='miniverb')).toMatchObject({ratings:0,ratingAverage:null,comments:0,downloads:0})
  expect(JSON.stringify(insights)).not.toContain('Author guest')
 })
 it('avoids join multiplication, ages only open reports and retains withdrawn module history',async()=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(new Date('2026-10-03T12:00:00Z'))
  const {call,admin,db}=await fixture()
  for(const [id,module,date,status] of [['fresh','miniverb','2026-10-03 11:00:00','open'],['week','miniverb','2026-09-26 12:00:00','open'],['almost-week','miniverb','2026-09-26 12:01:00','open'],['month','removed-module','2026-09-03 12:00:00','open'],['closed','miniverb','2026-08-01 12:00:00','closed']])db.prepare("INSERT INTO issues(id,module_id,author_login,reporter_id,title,body,created_at,status) VALUES(?,?,'author','author','Private report title','Private report body',?,?)").run(id,module,date,status)
  await call('/modules/miniverb')
  for(const id of ['one','two'])db.prepare("INSERT INTO forum_posts(id,thread_id,user_id,body) VALUES(?,'module-miniverb','author','A comment body')").run(id)
  for(const user of ['author','other']){db.prepare("INSERT INTO module_bookmarks(module_id,user_id) VALUES('miniverb',?)").run(user);db.prepare("INSERT INTO ratings(module_id,user_id,value) VALUES('miniverb',?,?)").run(user,user==='author'?5:4)}
  db.prepare("INSERT INTO module_downloads(module_id,downloads) VALUES('miniverb',8)").run()
  const result=await (await call('/admin/insights','GET',undefined,'',undefined,admin)).json()
  expect(result.totals).toMatchObject({openIssues:4,closedIssues:1,comments:2,likes:2,ratings:2,downloads:8})
  expect(result.issueAges).toEqual({underWeek:2,weekToMonth:1,overMonth:1,oldest:'2026-09-03 12:00:00'})
  expect(result.modules.find((module:{moduleId:string})=>module.moduleId==='miniverb')).toMatchObject({comments:2,likes:2,ratings:2,ratingAverage:4.5,openIssues:3,downloads:8})
  expect(result.modules.find((module:{moduleId:string})=>module.moduleId==='removed-module')).toMatchObject({available:false,openIssues:1})
  for(const privateValue of ['Private report','A comment body','Author guest','reporter_id','user_id'])expect(JSON.stringify(result)).not.toContain(privateValue)
  await call('/admin/issues/month','PATCH',{status:'closed'},'',undefined,admin)
  const updated=await (await call('/admin/insights','GET',undefined,'',undefined,admin)).json()
  expect(updated.issueAges.overMonth).toBe(0);expect(updated.totals.openIssues).toBe(3)
 })
 it('filters the private issue inbox before its limit and validates status with bound module IDs',async()=>{
  const {call,admin,db}=await fixture()
  for(let index=0;index<201;index++)db.prepare("INSERT INTO issues(id,module_id,author_login,reporter_id,title,body,status,created_at) VALUES(?,'recorder-loop-fix','author','author','Other report','Details','closed','2026-10-03 12:00:00')").run('other-'+index)
  db.prepare("INSERT INTO issues(id,module_id,author_login,reporter_id,title,body,created_at) VALUES('wanted','miniverb','author','author','Older open report','Details','2026-09-01 12:00:00')").run()
  const path='/admin/issues?moduleId=miniverb&status=open'
  expect((await call(path)).status).toBe(403)
  expect((await (await call(path,'GET',undefined,'',undefined,admin)).json()).map((issue:{id:string})=>issue.id)).toEqual(['wanted'])
  expect((await (await call('/admin/issues?moduleId='+encodeURIComponent("miniverb' OR 1=1 --"),'GET',undefined,'',undefined,admin)).json())).toEqual([])
  expect((await call('/admin/issues?status=invalid','GET',undefined,'',undefined,admin)).status).toBe(400)
 })
 it('compares completed UTC windows and refuses partial collection or expired history',async()=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(new Date('2026-10-03T12:00:00Z'))
  const {call,admin,db}=await fixture()
  db.prepare("INSERT INTO usage_meta(key,value) VALUES('collection_started','2026-08-01T12:00:00Z')").run()
  for(const date of ['2026-09-20','2026-09-21','2026-09-26','2026-09-27','2026-10-02','2026-10-03'])db.prepare('INSERT INTO usage_daily(day,visitors) VALUES(?,1)').run(date)
  const stats=async(days:number)=>(await call('/admin/statistics?days='+days,'GET',undefined,'',undefined,admin)).json()
  const week=await stats(7)
  expect(week.from).toBe('2026-09-27');expect(week.to).toBe('2026-10-03')
  expect(week.comparison).toMatchObject({from:'2026-09-21',to:'2026-09-26',unavailableReason:null})
  expect(week.comparison.rows.map((row:{day:string})=>row.day)).toEqual(['2026-09-21','2026-09-26'])
  expect((await stats(30)).comparison).toMatchObject({from:'2026-08-06',to:'2026-09-03',unavailableReason:null,rows:[]})
  expect((await stats(90)).comparison).toMatchObject({unavailableReason:'retention',rows:[]})
  db.prepare("UPDATE usage_meta SET value='2026-09-21T00:01:00Z'").run()
  expect((await stats(7)).comparison).toMatchObject({unavailableReason:'collection',rows:[]})
  db.prepare("UPDATE usage_meta SET value='2026-09-20T23:59:00Z'").run()
  expect((await stats(7)).comparison.unavailableReason).toBeNull()
 })
})

describe('private aggregate usage statistics',()=>{
 it('returns retained install outcomes with independent guide and sync coverage',async()=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(new Date('2026-11-21T12:00:00Z'))
  const {call,db,admin}=await fixture()
  db.exec(`INSERT INTO octatrack_count_daily VALUES ('2026-11-11','base_guide_opened','',8),('2026-11-12','base_first_connection','',4),
    ('2026-11-12','base_file_downloaded','',7),('2026-11-12','base_usb_update_done','',3);
    INSERT INTO octatrack_beta_daily VALUES ('2026-10-22','usb_sync_kept',99),('2026-11-05','usb_sync_started',3),
    ('2026-11-12','usb_sync_kept',6),('2026-11-12','usb_sync_failed',2);`)
  const read=async(days:number)=>(await(await call('/admin/statistics?days='+days,'GET',undefined,'',undefined,admin)).json())
  const wide=await read(90)
  expect(wide.installActivity.guideFrom).toBe('2026-11-11')
  expect(wide.installActivity.syncFrom).toBe('2026-11-05')
  expect(wide.installActivity.counts).toHaveLength(3)
  expect(wide.installActivity.counts).toEqual(expect.arrayContaining([
    {day:'2026-11-12',event:'base_first_connection',count:4},{day:'2026-11-12',event:'base_usb_update_done',count:3},
    {day:'2026-11-12',event:'usb_sync_kept',count:6}
  ]))
  expect(wide.siteCounts).toEqual([])
  expect((await read(7)).installActivity).toEqual({...wide.installActivity,counts:[]})
 })
 it('counts events once, deduplicates daily visitors, and keeps summaries behind administrator authorization',async()=>{
  const {call,db,admin,tokens}=await fixture(),first=usageEvent()
  expect((await call('/usage/events','POST',first)).status).toBe(200)
  expect((await call('/usage/events','POST',first)).status).toBe(200)
  for(const event of ['configuration_started','build_succeeded','firmware_download_requested','configuration_exported'])expect((await call('/usage/events','POST',usageEvent(event))).status).toBe(200)
  expect((await call('/usage/events','POST',usageEvent('page_view','22222222-2222-4222-8222-222222222222'))).status).toBe(200)
  for(const auth of ['', 'octamod_session='+tokens.author])expect((await call('/admin/statistics','GET',undefined,auth)).status).toBe(403)
  expect((await call('/usage/events','GET')).status).toBe(404)
  const response=await call('/admin/statistics?days=7','GET',undefined,'',undefined,admin)
  expect(response.headers.get('cache-control')).toBe('no-store')
  const result=await response.json();expect(result.rows).toHaveLength(1)
  expect(result.rows[0]).toMatchObject({visitors:2,page_views:2,configurations:1,builds:1,downloads:1,exports:1})
  expect(result.collectionStarted).toMatch(/^\d{4}-\d{2}-\d{2}T/)
  expect(JSON.stringify(db.prepare('SELECT * FROM usage_visitors').all())).not.toContain(first.visitor)
  expect(JSON.stringify(db.prepare('SELECT * FROM usage_events').all())).not.toContain(first.eventId)
  expect(db.prepare("SELECT COUNT(*) AS n FROM users WHERE id<>'modwerk'").get()).toEqual({n:3}) // No visitor accounts are created.
  expect((await call('/admin/statistics?days=365','GET',undefined,'',undefined,admin)).status).toBe(400)
  expect((await handleApi(new Request('https://octamod.test/api/admin/statistics',{headers:{'X-Octamod-Admin':admin}}),{DB:adapter(db),APP_URL:'https://octamod.test'})).status).toBe(403)
 })
 it('rolls back a failed count and allows an unchanged event to be safely retried',async()=>{
  const {call,db}=await fixture(),event=usageEvent()
  const tables=['usage_events','usage_visitors','usage_daily','usage_meta']
  const before=tables.map(table=>db.prepare('SELECT COUNT(*) AS n FROM '+table).get())
  db.exec("CREATE TRIGGER fail_usage_count BEFORE INSERT ON usage_daily BEGIN SELECT RAISE(ABORT,'Synthetic failure'); END")
  expect((await call('/usage/events','POST',event)).status).toBe(500)
  tables.forEach((table,index)=>expect(db.prepare('SELECT COUNT(*) AS n FROM '+table).get()).toEqual(before[index]))
  db.exec('DROP TRIGGER fail_usage_count')
  expect((await call('/usage/events','POST',event)).status).toBe(200)
  expect((await call('/usage/events','POST',{...event,event:'build_succeeded'})).status).toBe(200)
  expect(db.prepare('SELECT visitors,page_views,builds FROM usage_daily').get()).toEqual({visitors:1,page_views:1,builds:0})
 })
 it('refuses firmware, configuration content, extra fields, invalid events and other origins without recording them',async()=>{
  const {call,db,env}=await fixture()
  for(const body of [{...usageEvent(),firmware:'not accepted'},{...usageEvent(),moduleIds:['miniverb']},{...usageEvent(),email:'not collected'},usageEvent('arbitrary_event'),{...usageEvent(),visitor:'stable-user-name'}])expect((await call('/usage/events','POST',body)).status).toBe(400)
  expect((await call('/usage/events','POST',{...usageEvent(),firmware:'x'.repeat(1024)})).status).toBe(413)
  expect((await call('/usage/events','POST',usageEvent(),'','https://elsewhere.test')).status).toBe(403)
  expect((await handleApi(new Request('https://octamod.test/api/usage/events',{method:'POST',headers:{Origin:env.APP_URL!,'Content-Type':'application/octet-stream','X-Octamod-Usage-Consent':USAGE_CONSENT_VERSION},body:'ELEK'}),env)).status).toBe(415)
  expect(db.prepare('SELECT COUNT(*) AS n FROM usage_daily').get()).toEqual({n:0})
 })
 it('honors browser privacy headers and fails closed when usage is not configured',async()=>{
  const {env,db}=await fixture()
  for(const header of ['DNT','Sec-GPC'])expect((await handleCommunity(new Request('https://octamod.test/api/usage/events',{method:'POST',headers:{Origin:env.APP_URL!,'Content-Type':'application/json',[header]:'1'},body:JSON.stringify(usageEvent())}),env)).status).toBe(204)
  expect(db.prepare('SELECT COUNT(*) AS n FROM usage_events').get()).toEqual({n:0})
  expect((await handleCommunity(new Request('https://octamod.test/api/usage/events',{method:'POST',headers:{Origin:env.APP_URL!,'Content-Type':'application/json','X-Octamod-Usage-Consent':USAGE_CONSENT_VERSION},body:JSON.stringify(usageEvent())}),{...env,ADMIN_KEY_SHA256:undefined})).status).toBe(503)
 })
 it('changes server visitor hashes every UTC day and preserves independent daily counts',async()=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(new Date('2026-10-01T23:59:00Z'))
  const {call,db}=await fixture(),event=usageEvent()
  expect((await call('/usage/events','POST',event)).status).toBe(200)
  vi.setSystemTime(new Date('2026-10-02T00:01:00Z'))
  expect((await call('/usage/events','POST',event)).status).toBe(200)
  const visitors=db.prepare('SELECT visitor_hash FROM usage_visitors ORDER BY day').all();expect(visitors).toHaveLength(2);expect(visitors[0]).not.toEqual(visitors[1])
  expect(db.prepare('SELECT visitors,page_views FROM usage_daily ORDER BY day').all()).toEqual([{visitors:1,page_views:1},{visitors:1,page_views:1}])
 })
 it('expires short-lived markers, keeps 90 aggregate days and reports absent historical coverage honestly',async()=>{
  const {call,db,env,admin}=await fixture()
  const empty=await (await call('/admin/statistics','GET',undefined,'',undefined,admin)).json();expect(empty.collectionStarted).toBeNull();expect(empty.rows).toEqual([])
  for(const date of ['2026-07-03','2026-07-04','2026-09-29','2026-09-30']){
   db.prepare('INSERT INTO usage_daily(day,visitors) VALUES(?,1)').run(date)
   db.prepare('INSERT INTO usage_visitors(day,visitor_hash) VALUES(?,?)').run(date,'a'.repeat(64))
   db.prepare('INSERT INTO usage_events(day,event_hash) VALUES(?,?)').run(date,'b'.repeat(64))
  }
  await cleanupUsage(env.DB!,new Date('2026-10-01T12:00:00Z'))
  expect(db.prepare('SELECT day FROM usage_daily ORDER BY day').all()).toEqual([{day:'2026-07-04'},{day:'2026-09-29'},{day:'2026-09-30'}])
  expect(db.prepare('SELECT day FROM usage_visitors').all()).toEqual([{day:'2026-09-30'}]);expect(db.prepare('SELECT day FROM usage_events').all()).toEqual([{day:'2026-09-30'}])
 })
 it('limits event bursts without accepting further counts',async()=>{
  const {call,db}=await fixture()
  for(let i=0;i<200;i++)expect((await call('/usage/events','POST',usageEvent())).status).toBe(200)
  expect((await call('/usage/events','POST',usageEvent())).status).toBe(429)
  expect(db.prepare('SELECT visitors,page_views FROM usage_daily').get()).toEqual({visitors:1,page_views:200})
 },15000) // 201 requests through the service; past 5 s on a busy CI runner
 it('limits one address however many visitor IDs it sends',async()=>{
  const {call,db}=await fixture()
  expect((await call('/usage/events','POST',usageEvent('page_view',crypto.randomUUID()))).status).toBe(200)
  db.exec('UPDATE rate_limits SET count=300') // this address's hour is used up
  expect((await call('/usage/events','POST',usageEvent('page_view',crypto.randomUUID()))).status).toBe(429)
  expect((await call('/usage/module-downloads','POST',{...moduleDownload(),visitor:crypto.randomUUID()})).status).toBe(429)
  expect(db.prepare('SELECT page_views FROM usage_daily').get()).toEqual({page_views:1})
  expect(db.prepare('SELECT COUNT(*) AS n FROM module_downloads').get()).toEqual({n:0})
 })
})

describe('page-level traffic',()=>{
 it('counts both collectors, deduplicates changed-page retries and keeps legacy unnamed views',async()=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(new Date('2026-10-08T12:00:00Z'))
  const {call,db,admin}=await fixture(),event={...usageEvent(),page:'forum'}
  for(const body of [event,event,{...event,page:'faq'}])expect((await call('/usage/events','POST',body)).status).toBe(200)
  expect((await call('/usage/count','POST',{event:'page_view',page:'forum'})).status).toBe(200)
  expect((await call('/usage/count','POST',{event:'page_view',page:'module:miniverb'})).status).toBe(200)
  expect((await call('/usage/count','POST',{event:'page_view'})).status).toBe(200)
  const result=await (await call('/admin/statistics?days=7','GET',undefined,'',undefined,admin)).json()
  expect(result.pagesStarted).toBe('2026-10-08T12:00:00.000Z')
  expect(result.pages).toEqual([{day:'2026-10-08',page:'forum',views:2},{day:'2026-10-08',page:'module:miniverb',views:1}])
  expect(result.rows[0].page_views).toBe(4)
  expect(Object.keys(db.prepare('SELECT * FROM usage_page_daily').get()!)).toEqual(['day','page','views'])
  expect((await call('/admin/statistics')).status).toBe(403)
 })
 it('rejects arbitrary pages and page fields on other events before counting',async()=>{
  const {call,db}=await fixture()
  for(const path of ['/usage/events','/usage/count'])for(const extra of [
   {page:'__proto__'}, {page:'account/verify/private-token'}, {page:'forum?search=secret'}, {page:'module:unknown'},
   {page:null}, {page:'forum',event:'build_succeeded'}, {page:'forum',device:'octatrack'}, {page:'forum',url:'private'}
  ])expect((await call(path,'POST',{...(path.endsWith('/events')?usageEvent():{event:'page_view'}),...extra})).status).toBe(400)
  expect(db.prepare('SELECT * FROM usage_page_daily').all()).toEqual([])
  expect(db.prepare('SELECT * FROM usage_daily').all()).toEqual([])
 })
 it('rolls back both totals and permits a retry when the page write fails',async()=>{
  const {call,db}=await fixture(),event={...usageEvent(),page:'forum'}
  db.exec("CREATE TRIGGER fail_page_count BEFORE INSERT ON usage_page_daily BEGIN SELECT RAISE(ABORT,'Synthetic page failure'); END")
  for(const path of ['/usage/events','/usage/count'])expect((await call(path,'POST',path.endsWith('/events')?event:{event:'page_view',page:'forum'})).status).toBe(500)
  for(const table of ['usage_daily','usage_hourly','usage_events','usage_visitors','usage_page_daily'])expect(db.prepare('SELECT COUNT(*) AS n FROM '+table).get()).toEqual({n:0})
  expect(db.prepare("SELECT value FROM usage_meta WHERE key='pages_started'").get()).toBeUndefined()
  db.exec('DROP TRIGGER fail_page_count')
  expect((await call('/usage/events','POST',event)).status).toBe(200)
  expect(db.prepare('SELECT views FROM usage_page_daily').get()).toEqual({views:1})
 })
 it('filters page history to 7/30/90 days, expires it after 90 and honors browser privacy',async()=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(new Date('2026-10-08T12:00:00Z'))
  const {call,db,env,admin}=await fixture()
  for(const day of ['2026-07-10','2026-07-11','2026-09-09','2026-10-02','2026-10-08'])db.prepare('INSERT INTO usage_page_daily(day,page,views) VALUES(?,?,1)').run(day,'forum')
  for(const [days,length] of [[7,2],[30,3],[90,4]])expect((await (await call('/admin/statistics?days='+days,'GET',undefined,'',undefined,admin)).json()).pages).toHaveLength(length)
  await cleanupUsage(env.DB!)
  expect(db.prepare('SELECT COUNT(*) AS n FROM usage_page_daily').get()).toEqual({n:4})
  for(const path of ['/usage/events','/usage/count'])for(const header of ['DNT','Sec-GPC'])expect((await handleCommunity(new Request(env.APP_URL+'/api'+path,{method:'POST',headers:{Origin:env.APP_URL!,'Content-Type':'application/json',[header]:'1'},body:JSON.stringify({...usageEvent(),page:'faq'})}),env)).status).toBe(204)
  expect(db.prepare("SELECT * FROM usage_page_daily WHERE page='faq'").all()).toEqual([])
 })
})

describe('identifier-free usage counts',()=>{
 it('adds daily and module totals without consent and estimates unique visitors from a salted daily digest',async()=>{
  const {env,db}=await fixture()
  const count=(body:unknown,headers:Record<string,string>={},ip='192.0.2.7')=>handleCommunity(new Request('https://octamod.test/api/usage/count',{method:'POST',headers:{Origin:env.APP_URL!,'Content-Type':'application/json','CF-Connecting-IP':ip,'User-Agent':'Synthetic Browser/1.0',...headers},body:JSON.stringify(body)}),env)
  for(const event of ['page_view','page_view','build_succeeded'])expect((await count({event})).status).toBe(200)
  expect((await count({event:'module_download',moduleId:'miniverb'})).status).toBe(200)
  const today=new Date().toISOString().slice(0,10)
  expect(db.prepare('SELECT visitors,page_views,builds FROM usage_daily WHERE day=?').get(today)).toEqual({visitors:1,page_views:2,builds:1})
  expect((await count({event:'page_view'},{'User-Agent':'Another Browser/2.0'})).status).toBe(200)
  expect((await count({event:'page_view'},{},'192.0.2.8')).status).toBe(200)
  expect(db.prepare('SELECT visitors,page_views FROM usage_daily WHERE day=?').get(today)).toEqual({visitors:3,page_views:4})
  expect(db.prepare("SELECT downloads FROM module_downloads WHERE module_id='miniverb'").get()).toEqual({downloads:1})
  for(const table of ['usage_events','module_download_events'])expect(db.prepare('SELECT count(*) AS count FROM '+table).get()).toEqual({count:0})
  const stored=JSON.stringify([db.prepare('SELECT * FROM usage_visitors').all(),db.prepare('SELECT key FROM rate_limits').all()])
  for(const value of ['192.0.2.7','192.0.2.8','Synthetic','Another'])expect(stored).not.toContain(value)
  expect(db.prepare("SELECT count(*) AS count FROM usage_meta WHERE key=?").get('visitor-salt:'+today)).toEqual({count:1})
  db.prepare("INSERT INTO usage_meta(key,value) VALUES('visitor-salt:2000-01-01','old')").run()
  await cleanupUsage(env.DB!)
  expect(db.prepare("SELECT key FROM usage_meta WHERE key LIKE 'visitor-salt:%'").all()).toEqual([{key:'visitor-salt:'+today}])
  for(const body of [{event:'page_view',visitor:'11111111-1111-4111-8111-111111111111'},{event:'page_view',eventId:crypto.randomUUID()},{event:'arbitrary'},{event:'module_download',moduleId:'not-a-module'},{event:'page_view',moduleId:'miniverb'},{event:'module_download'},[]])expect((await count(body)).status).toBe(400)
  for(const header of ['DNT','Sec-GPC'])expect((await count({event:'page_view'},{[header]:'1'})).status).toBe(204)
  expect(db.prepare('SELECT page_views FROM usage_daily WHERE day=?').get(today)).toEqual({page_views:4})
  for(let i=0;i<300;i++)expect((await count({event:'page_view'},{},'198.51.100.9')).status).toBe(200)
  expect((await count({event:'page_view'},{},'198.51.100.9')).status).toBe(429)
  expect((await count({event:'page_view'},{},'198.51.100.10')).status).toBe(200)
 })
})

const moduleDownload=(moduleId='miniverb',eventId=crypto.randomUUID())=>({moduleId,eventId,visitor:'11111111-1111-4111-8111-111111111111'})
describe('public module popularity',()=>{
 it('includes every machine and keeps Digi likes, ratings and both download paths separate',async()=>{
  const {db,call,tokens,admin}=await fixture()
  const summary=await (await call('/community/summary')).json()
  for(const module of COMMUNITY_MODULES)expect(summary.find((item:{module_id:string})=>item.module_id===module.id)).toMatchObject({count:0,likes:0,downloads:0})
  const digi=COMMUNITY_MODULES.filter(module=>module.machine!=='octatrack')
  for(const [index,module] of digi.entries()){
   db.exec('DELETE FROM rate_limits') // one member likes and rates every Digi module; the hourly limit is not under test here
   const auth='octamod_session='+tokens.author,value=index%5+1  // ratings are 1-5, whatever the number of modules
   expect((await call('/modules/'+module.id+'/like','POST',{liked:true},auth)).status).toBe(200)
   expect((await call('/modules/'+module.id+'/rating','POST',{value},auth)).status).toBe(200)
   const event=moduleDownload(module.id)
   for(let retry=0;retry<2;retry++)expect((await call('/usage/module-downloads','POST',event)).status).toBe(200)
   expect((await call('/usage/count','POST',{event:'module_download',moduleId:module.id})).status).toBe(200)
   const detail=await (await call('/modules/'+module.id)).json()
   expect(detail).toMatchObject({ratings:{average:value,count:1},likes:1,downloads:2})
  }
  const updated=await (await call('/community/summary?fresh=1')).json()
  const insights=await (await call('/admin/insights','GET',undefined,'',undefined,admin)).json()
  for(const [index,module] of digi.entries()){
   expect(updated.find((item:{module_id:string})=>item.module_id===module.id)).toMatchObject({average:index%5+1,count:1,likes:1,downloads:2})
   expect(insights.modules.find((item:{moduleId:string})=>item.moduleId===module.id)).toMatchObject({title:module.name,available:true,ratingAverage:index%5+1,ratings:1,likes:1,downloads:2})
  }
  expect(updated.find((item:{module_id:string})=>item.module_id==='miniverb')).toMatchObject({count:0,likes:0,downloads:0})
  for(const invalid of ['digihealth','digitakt-unknown','digitone-digislicer','octatrack-digihealth']){
   expect((await call('/usage/module-downloads','POST',moduleDownload(invalid))).status).toBe(400)
   expect((await call('/usage/count','POST',{event:'module_download',moduleId:invalid})).status).toBe(400)
  }
 })
 it('includes unrated bookmarks and download-only modules without disclosing private statistics',async()=>{
  const {call,db,tokens}=await fixture()
  expect((await call('/modules/miniverb/like','POST',{liked:true},'octamod_session='+tokens.author)).status).toBe(200)
  const event=moduleDownload('tapeecho')
  expect((await call('/usage/module-downloads','POST',event)).status).toBe(200)
  expect((await call('/usage/module-downloads','POST',event)).status).toBe(200)
  const response=await call('/community/summary'),summary=await response.json()
  expect(response.headers.get('cache-control')).toBe('no-store')
  expect(summary.find((item:{module_id:string})=>item.module_id==='miniverb')).toMatchObject({count:0,likes:1,downloads:0})
  expect(summary.find((item:{module_id:string})=>item.module_id==='tapeecho')).toMatchObject({count:0,likes:0,downloads:1})
  expect(summary.find((item:{module_id:string})=>item.module_id==='euclid')).toMatchObject({count:0,likes:0,downloads:0,downloadsStarted:expect.any(String)})
  expect(JSON.stringify(summary)).not.toMatch(/visitor|event_hash|eventId|configuration|email|author/i)
  expect((await (await call('/modules/tapeecho')).json()).downloads).toBe(1)
  expect((await call('/admin/statistics')).status).toBe(403)
  expect(db.prepare('SELECT COUNT(*) AS n FROM usage_daily').get()).toEqual({n:0})
  expect(db.prepare("SELECT COUNT(*) AS n FROM users WHERE id<>'modwerk'").get()).toEqual({n:3})
  expect((await call('/modules/miniverb/like','POST',{liked:false},'octamod_session='+tokens.author)).status).toBe(200)
  expect((await (await call('/community/summary')).json()).find((item:{module_id:string})=>item.module_id==='miniverb').likes).toBe(1) // the shared answer holds for a minute
  expect((await (await call('/community/summary?fresh=1')).json()).find((item:{module_id:string})=>item.module_id==='miniverb').likes).toBe(0) // the member's own change asks for a fresh one
  expect((await (await call('/community/summary')).json()).find((item:{module_id:string})=>item.module_id==='miniverb').likes).toBe(0) // which everyone then gets
  db.prepare("UPDATE shared_read_cache SET computed_at=computed_at-60000").run()
  db.prepare("INSERT INTO module_bookmarks(module_id,user_id) VALUES('miniverb','author')").run()
  expect((await (await call('/community/summary')).json()).find((item:{module_id:string})=>item.module_id==='miniverb').likes).toBe(1) // a minute later anyone's read counts again
  for(let fresh=1;fresh<30;fresh++)expect((await call('/community/summary?fresh=1')).status).toBe(200) // 30 fresh recounts an hour per address
  db.prepare("DELETE FROM module_bookmarks WHERE module_id='miniverb'").run()
  expect((await (await call('/community/summary?fresh=1')).json()).find((item:{module_id:string})=>item.module_id==='miniverb').likes).toBe(1) // past them, the shared answer
  expect(String(db.prepare('SELECT body FROM shared_read_cache').get()!.body)).not.toMatch(/visitor|event_hash|eventId|configuration|email|author/i) // counts only
 })
 it('adds open and latest issue reports and the first download for the stability grade, but nothing from the reports',async()=>{
  const {call,db}=await fixture()
  const report=db.prepare("INSERT INTO issues(id,module_id,author_login,reporter_id,title,body,created_at,status) VALUES(?,?,'author','author','Private report title','Private report body',?,?)")
  for(const [id,module,date,status] of [['old','tapeecho','2026-09-02 08:00:00','closed'],['new','tapeecho','2026-10-04 09:30:00','closed'],['open','miniverb','2026-10-05 10:00:00','open']])report.run(id,module,date,status)
  const before=Date.now()
  expect((await call('/usage/module-downloads','POST',moduleDownload('tapeecho'))).status).toBe(200)
  expect((await call('/usage/count','POST',{event:'module_download',moduleId:'tapeecho'})).status).toBe(200)
  const summary=await (await call('/community/summary')).json(),find=(id:string)=>summary.find((item:{module_id:string})=>item.module_id===id)
  expect(find('tapeecho')).toMatchObject({downloads:2,openIssues:0,lastIssueAt:'2026-10-04T09:30:00Z'})
  expect(Date.parse(find('tapeecho').firstDownloadAt)).toBeGreaterThanOrEqual(before-1000)
  expect(find('miniverb')).toMatchObject({downloads:0,firstDownloadAt:null,openIssues:1,lastIssueAt:'2026-10-05T10:00:00Z'})
  expect(find('euclid')).toMatchObject({openIssues:0,lastIssueAt:null,firstDownloadAt:null})
  expect(JSON.stringify(summary)).not.toMatch(/Private report|author/i)
 })
 it('keeps the first download time when later downloads arrive',async()=>{
  const {call,db}=await fixture()
  db.prepare("INSERT INTO module_downloads(module_id,downloads,first_download_at) VALUES('miniverb',3,'2026-10-02')").run()
  expect((await call('/usage/module-downloads','POST',moduleDownload())).status).toBe(200)
  expect((await call('/usage/count','POST',{event:'module_download',moduleId:'miniverb'})).status).toBe(200)
  expect(db.prepare('SELECT downloads,first_download_at FROM module_downloads').get()).toEqual({downloads:5,first_download_at:'2026-10-02'})
 })
 it('counts each included module independently, suppresses retries and preserves separate repeated downloads',async()=>{
  const {call,db}=await fixture(),first=moduleDownload()
  for(const event of [first,first,{...first,moduleId:'tapeecho'},moduleDownload('tapeecho'),moduleDownload()])expect((await call('/usage/module-downloads','POST',event)).status).toBe(200)
  expect(db.prepare('SELECT module_id,downloads FROM module_downloads ORDER BY module_id').all()).toEqual([{module_id:'miniverb',downloads:2},{module_id:'tapeecho',downloads:1}])
  const markers=JSON.stringify(db.prepare('SELECT * FROM module_download_events').all())
  expect(markers).not.toContain(first.visitor);expect(markers).not.toContain(first.eventId);expect(markers).not.toContain('miniverb')
  expect(db.prepare('SELECT COUNT(*) AS n FROM module_download_events').get()).toEqual({n:3})
 })
 it('rolls back failed totals so a retry counts exactly once',async()=>{
  const {call,db}=await fixture(),event=moduleDownload()
  db.exec("CREATE TRIGGER fail_module_count BEFORE INSERT ON module_downloads BEGIN SELECT RAISE(ABORT,'Synthetic failure'); END")
  expect((await call('/usage/module-downloads','POST',event)).status).toBe(500)
  expect(db.prepare('SELECT COUNT(*) AS n FROM module_download_events').get()).toEqual({n:0})
  db.exec('DROP TRIGGER fail_module_count')
  for(let i=0;i<2;i++)expect((await call('/usage/module-downloads','POST',event)).status).toBe(200)
  expect(db.prepare('SELECT downloads FROM module_downloads').get()).toEqual({downloads:1})
 })
 it('rejects unavailable modules, configuration data and firmware without recording anything',async()=>{
  const {call,db,env}=await fixture()
  for(const body of [moduleDownload('unknown'),...PAUSED.map(id=>moduleDownload(id)),moduleDownload('remix-unknown'),{...moduleDownload(),moduleIds:['tapeecho']},{...moduleDownload(),firmware:'not accepted'},{...moduleDownload(),configuration:'not accepted'},{...moduleDownload(),eventId:'invalid'},{...moduleDownload(),visitor:'invalid'}])expect((await call('/usage/module-downloads','POST',body)).status).toBe(400)
  expect((await call('/usage/module-downloads','POST',{...moduleDownload(),firmware:'x'.repeat(1024)})).status).toBe(413)
  expect((await call('/usage/module-downloads','POST',moduleDownload(),'','https://elsewhere.test')).status).toBe(403)
  expect((await handleApi(new Request('https://octamod.test/api/usage/module-downloads',{method:'POST',headers:{Origin:env.APP_URL!,'Content-Type':'application/octet-stream','X-Octamod-Usage-Consent':USAGE_CONSENT_VERSION},body:'ELEK'}),env)).status).toBe(415)
  expect(db.prepare('SELECT COUNT(*) AS n FROM module_downloads').get()).toEqual({n:0})
  expect(db.prepare('SELECT COUNT(*) AS n FROM module_download_events').get()).toEqual({n:0})
 })
 it('honors privacy headers, requires backend configuration and limits bursts',async()=>{
  const {env,db,call}=await fixture()
  for(const header of ['DNT','Sec-GPC'])expect((await handleCommunity(new Request('https://octamod.test/api/usage/module-downloads',{method:'POST',headers:{Origin:env.APP_URL!,'Content-Type':'application/json',[header]:'1'},body:JSON.stringify(moduleDownload())}),env)).status).toBe(204)
  expect(db.prepare('SELECT COUNT(*) AS n FROM module_downloads').get()).toEqual({n:0})
  expect((await handleCommunity(new Request('https://octamod.test/api/usage/module-downloads',{method:'POST',headers:{Origin:env.APP_URL!,'Content-Type':'application/json','X-Octamod-Usage-Consent':USAGE_CONSENT_VERSION},body:JSON.stringify(moduleDownload())}),{...env,ADMIN_KEY_SHA256:undefined})).status).toBe(503)
  for(let i=0;i<200;i++)expect((await call('/usage/module-downloads','POST',moduleDownload())).status).toBe(200)
  expect((await call('/usage/module-downloads','POST',moduleDownload())).status).toBe(429)
  expect(db.prepare('SELECT downloads FROM module_downloads').get()).toEqual({downloads:200})
 })
 it('expires anonymous download markers while preserving public totals and the coverage date',async()=>{
  const {db,env}=await fixture()
  db.prepare("INSERT INTO module_downloads(module_id,downloads) VALUES('miniverb',17)").run()
  for(const date of ['2026-09-29','2026-09-30','2026-10-01'])db.prepare('INSERT INTO module_download_events(day,event_hash) VALUES(?,?)').run(date,'a'.repeat(64))
  const started=db.prepare('SELECT value FROM module_download_meta').get()
  await cleanupUsage(env.DB!,new Date('2026-10-01T12:00:00Z'))
  expect(db.prepare('SELECT day FROM module_download_events ORDER BY day').all()).toEqual([{day:'2026-09-30'},{day:'2026-10-01'}])
  expect(db.prepare('SELECT downloads FROM module_downloads').get()).toEqual({downloads:17})
  expect(db.prepare('SELECT value FROM module_download_meta').get()).toEqual(started)
 })
})


it('retains the first approved addition date when a community module is updated', async () => {
 const { db, call } = await fixture()
 const insert = db.prepare("INSERT INTO submissions(id,owner_id,module_id,title,repository_url,description,usage,test_report_url,stress_notes,quality_notes,resource_notes,license,rights_confirmed,status,reviewed_at) VALUES(?,'author','new-filter',?,'https://github.com/author/repo','Original','Usage','https://github.com/author/repo','Stress','Quality','Resources','MIT',1,?,?)")
 insert.run('rejected', 'Rejected draft', 'rejected', '2026-09-29 12:00:00')
 insert.run('initial', 'Version one', 'approved', '2026-10-01 12:00:00')
 insert.run('update', 'Version two', 'approved', '2026-10-02 12:00:00')
 db.prepare("INSERT INTO module_publications(module_id,submission_id) VALUES('new-filter','initial')").run()
 expect((await (await call('/catalog')).json())[0]).toMatchObject({ added_at: '2026-10-01T12:00:00Z', updated_at: '2026-10-01T12:00:00Z' })
 db.prepare("UPDATE module_publications SET submission_id='update' WHERE module_id='new-filter'").run()
 expect((await (await call('/catalog')).json())[0]).toMatchObject({ title: 'Version two', reviewed_at: '2026-10-02 12:00:00', added_at: '2026-10-01T12:00:00Z', updated_at: '2026-10-02T12:00:00Z' })
})

it('protects the first-reply queue with the administrator boundary and validates its filters',async()=>{
 const {call,admin}=await fixture()
 expect((await call('/admin/unanswered-threads')).status).toBe(403)
 expect((await call('/admin/unanswered-threads','GET',undefined,'',undefined,admin)).status).toBe(200)
 const empty=await(await call('/admin/unanswered-threads','GET',undefined,'',undefined,admin)).json()
 expect(empty).toMatchObject({total:0,page:1,pageSize:10,category:'all',order:'oldest',threads:[]})
 for(const query of ['category=unknown','order=title','page=0'])expect((await call('/admin/unanswered-threads?'+query,'GET',undefined,'',undefined,admin)).status).toBe(400)
})

describe('usage breakdowns: failed builds, machines and weekly module trends',()=>{
 it.each(['digitakt-ii','analog-rytm-mkii','model-cycles'])('attributes consented and identifier-free %s events with retry safety',async device=>{
  const {call,admin}=await fixture()
  for(const event of ['build_succeeded','build_failed','firmware_download_requested']){
   const body={...usageEvent(event),device}
   expect((await call('/usage/events','POST',body)).status).toBe(200)
   expect((await call('/usage/events','POST',body)).status).toBe(200)
   expect((await call('/usage/count','POST',{event,device})).status).toBe(200)
  }
  const result=await (await call('/admin/statistics?days=7','GET',undefined,'',undefined,admin)).json()
  expect(result.devices.find((row:{device:string})=>row.device===device)).toEqual({device,builds:2,builds_failed:2,downloads:2})
  expect(result.rows[0]).toMatchObject({builds:2,builds_failed:2,downloads:2})
  expect(result.machineCoverageExpanded).toMatch(/^[0-9]{4}-[0-9]{2}-[0-9]{2}T/)
 })

 it('counts consented builds, failures and downloads per machine once per event and reports them to administrators',async()=>{
  const {call,db,admin}=await fixture(),failed={...usageEvent('build_failed'),device:'digitakt'}
  expect((await call('/usage/events','POST',failed)).status).toBe(200)
  expect((await call('/usage/events','POST',failed)).status).toBe(200) // A repeated event ID adds nothing, here either.
  for(const [event,device] of [['build_succeeded','digitakt'],['build_succeeded','octatrack'],['firmware_download_requested','digitone']])expect((await call('/usage/events','POST',{...usageEvent(event),device})).status).toBe(200)
  expect((await call('/usage/events','POST',usageEvent('build_succeeded'))).status).toBe(200) // Older pages send no machine.
  // A machine only on builds and downloads, from the closed supported list.
  for(const body of [{...usageEvent(),device:'octatrack'},{...usageEvent('build_succeeded'),device:'syntakt'},{...usageEvent('build_succeeded'),device:1}])expect((await call('/usage/events','POST',body)).status).toBe(400)
  const today=new Date().toISOString().slice(0,10)
  expect(db.prepare('SELECT builds,builds_failed,downloads FROM usage_daily WHERE day=?').get(today)).toEqual({builds:3,builds_failed:1,downloads:1})
  const result=await (await call('/admin/statistics?days=7','GET',undefined,'',undefined,admin)).json()
  expect(result.rows[0]).toMatchObject({builds:3,builds_failed:1,downloads:1})
  expect(result.breakdownsStarted).toMatch(/^\d{4}-\d{2}-\d{2}T/)
  expect(result.devices).toEqual([{device:'octatrack',builds:1,builds_failed:0,downloads:0},{device:'digitakt',builds:1,builds_failed:1,downloads:0},{device:'digitone',builds:0,builds_failed:0,downloads:1},{device:'digitakt-ii',builds:0,builds_failed:0,downloads:0},{device:'analog-rytm-mkii',builds:0,builds_failed:0,downloads:0},{device:'model-cycles',builds:0,builds_failed:0,downloads:0}])
  expect(JSON.stringify(db.prepare('SELECT * FROM usage_device_daily').all())).not.toContain(failed.visitor)
 })
 it('accepts a machine on identifier-free counts and keeps daily module counts for weekly trends',async()=>{
  const {env,db,call,admin}=await fixture()
  const count=(body:unknown)=>handleCommunity(new Request('https://octamod.test/api/usage/count',{method:'POST',headers:{Origin:env.APP_URL!,'Content-Type':'application/json','CF-Connecting-IP':'192.0.2.7','User-Agent':'Synthetic Browser/1.0'},body:JSON.stringify(body)}),env)
  for(const body of [{event:'build_failed',device:'octatrack'},{event:'build_succeeded',device:'digitone'},{event:'module_download',moduleId:'miniverb'},{event:'module_download',moduleId:'miniverb'}])expect((await count(body)).status).toBe(200)
  for(const body of [{event:'page_view',device:'octatrack'},{event:'module_download',moduleId:'miniverb',device:'octatrack'},{event:'build_failed',device:'syntakt'}])expect((await count(body)).status).toBe(400)
  const today=new Date().toISOString().slice(0,10)
  expect(db.prepare('SELECT device,builds,builds_failed FROM usage_device_daily ORDER BY device').all()).toEqual([{device:'digitone',builds:1,builds_failed:0},{device:'octatrack',builds:0,builds_failed:1}])
  expect(db.prepare('SELECT day,module_id,downloads FROM module_downloads_daily').all()).toEqual([{day:today,module_id:'miniverb',downloads:2}])
  // Last week's requests and the week before read separately; older days are outside both.
  const ago=(days:number)=>new Date(Date.now()-days*86400000).toISOString().slice(0,10)
  const daily=db.prepare('INSERT INTO module_downloads_daily(day,module_id,downloads) VALUES(?,?,?)')
  daily.run(ago(6),'miniverb',3);daily.run(ago(7),'miniverb',4);daily.run(ago(13),'miniverb',1);daily.run(ago(14),'miniverb',50)
  const insights=await (await call('/admin/insights','GET',undefined,'',undefined,admin)).json()
  expect(insights.trendsStarted).toMatch(/^\d{4}-\d{2}-\d{2}T/)
  expect(insights.modules.find((module:{moduleId:string})=>module.moduleId==='miniverb')).toMatchObject({downloads:2,downloadsWeek:5,downloadsPreviousWeek:5})
  expect(insights.modules.find((module:{moduleId:string})=>module.moduleId==='tapeecho')).toMatchObject({downloadsWeek:0,downloadsPreviousWeek:0})
  await cleanupUsage(env.DB!)
  expect(db.prepare('SELECT COUNT(*) AS n FROM module_downloads_daily WHERE day<?').get(ago(89))).toEqual({n:0})
  db.prepare("INSERT INTO usage_device_daily(day,device,builds) VALUES('2000-01-01','octatrack',1)").run()
  await cleanupUsage(env.DB!)
  expect(db.prepare("SELECT COUNT(*) AS n FROM usage_device_daily WHERE day='2000-01-01'").get()).toEqual({n:0})
 })
})

describe('support counts and hourly totals',()=>{
 it('counts support dialog opens and Ko-fi clicks per day and per hour, once per event',async()=>{
  const {call,db,admin}=await fixture(),opened=usageEvent('support_opened')
  expect((await call('/usage/events','POST',opened)).status).toBe(200)
  expect((await call('/usage/events','POST',opened)).status).toBe(200) // A repeated event ID adds nothing, in hours either.
  expect((await call('/usage/events','POST',usageEvent('support_link_opened'))).status).toBe(200)
  expect((await call('/usage/events','POST',{...usageEvent('support_link_opened'),device:'octatrack'})).status).toBe(400)
  const now=new Date(),today=now.toISOString().slice(0,10),hour=now.toISOString().slice(0,13)
  expect(db.prepare('SELECT visitors,support_opens,support_clicks FROM usage_daily WHERE day=?').get(today)).toEqual({visitors:1,support_opens:1,support_clicks:1})
  // The visitor counts in the hour of their first event that day, so the hours add up to the day.
  expect(db.prepare('SELECT hour,visitors,support_opens,support_clicks FROM usage_hourly').all()).toEqual([{hour,visitors:1,support_opens:1,support_clicks:1}])
  const result=await (await call('/admin/statistics?days=7','GET',undefined,'',undefined,admin)).json()
  expect(result.rows[0]).toMatchObject({support_opens:1,support_clicks:1})
  expect(result.hourlyStarted).toMatch(/^\d{4}-\d{2}-\d{2}T/)
  expect(result.hourly).toMatchObject([{hour,visitors:1,page_views:0,configurations:0,builds:0,builds_failed:0,downloads:0,exports:0,support_opens:1,support_clicks:1}])
  // Hours are kept for 14 days, so the 30- and 90-day views carry none.
  expect((await (await call('/admin/statistics?days=30','GET',undefined,'',undefined,admin)).json()).hourly).toBeUndefined()
  expect(JSON.stringify(db.prepare('SELECT * FROM usage_hourly').all())).not.toContain(opened.visitor)
 })
 it('counts identifier-free support events per hour and keeps 14 days of hours',async()=>{
  const {env,db}=await fixture()
  const count=(body:unknown)=>handleCommunity(new Request('https://octamod.test/api/usage/count',{method:'POST',headers:{Origin:env.APP_URL!,'Content-Type':'application/json','CF-Connecting-IP':'192.0.2.8','User-Agent':'Synthetic Browser/1.0'},body:JSON.stringify(body)}),env)
  for(const event of ['support_opened','support_opened','support_link_opened','page_view'])expect((await count({event})).status).toBe(200)
  expect(db.prepare('SELECT visitors,page_views,support_opens,support_clicks FROM usage_hourly').get()).toEqual({visitors:1,page_views:1,support_opens:2,support_clicks:1})
  db.exec('DELETE FROM usage_hourly')
  for(const hour of ['2026-09-17T23','2026-09-18T00','2026-10-01T12'])db.prepare('INSERT INTO usage_hourly(hour,page_views) VALUES(?,1)').run(hour)
  await cleanupUsage(env.DB!,new Date('2026-10-01T12:00:00Z'))
  expect(db.prepare('SELECT hour FROM usage_hourly ORDER BY hour').all()).toEqual([{hour:'2026-09-18T00'},{hour:'2026-10-01T12'}])
 })
})
