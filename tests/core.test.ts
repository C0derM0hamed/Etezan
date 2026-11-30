import {DatabaseSync,type SQLInputValue} from 'node:sqlite'
import {readFileSync,readdirSync} from 'node:fs'
import {beforeEach,afterEach,expect,it} from 'vitest'
import {app} from '../server/index'
import {advance,dispatch} from '../server/mail'
import {digest} from '../server/auth'
import type {Bindings} from '../server/types'
import {midnight,nextDay} from '../server/util'
let sqlite:DatabaseSync,env:Bindings,cookie=''
const origin='https://etzan.test'
const password='test password used only here'
function request(path:string,method='GET',body?:unknown,headers:Record<string,string>={}){
 return app.request(origin+'/api'+path,{method,headers:{origin,'Content-Type':'application/json','X-Etzan-Request':'1',cookie,...headers},body:body===undefined?undefined:JSON.stringify(body)},env,{waitUntil(){},passThroughOnException(){}} as unknown as ExecutionContext)
}
beforeEach(async()=>{
 sqlite=new DatabaseSync(':memory:')
 for(const f of readdirSync('migrations').filter(x=>x.endsWith('.sql')).sort())sqlite.exec(readFileSync('migrations/'+f,'utf8'))
 const prepare=(sql:string,args:SQLInputValue[]=[])=>{
 const st=sqlite.prepare(sql)
 return {bind:(...params:SQLInputValue[])=>prepare(sql,params),first:async(col?:string)=>{const row=st.get(...args);return col?row?.[col]??null:row??null},all:async()=>({results:st.all(...args)}),run:async()=>({meta:st.run(...args)}),batchRun:()=>{const results=st.all(...args);return {results,meta:{changes:sqlite.prepare('SELECT changes() AS c').get()!.c}}}}
 }
 env={DB:{prepare,batch:async(stmts:ReturnType<typeof prepare>[])=>{sqlite.exec('BEGIN');try{const res=stmts.map(x=>x.batchRun());sqlite.exec('COMMIT');return res}catch(e){sqlite.exec('ROLLBACK');throw e}}}} as unknown as Bindings
 sqlite.prepare('INSERT INTO users(id,email) VALUES(1,?)').run('owner@example.test')
 sqlite.prepare("INSERT INTO setup_tokens VALUES(?,'setup',?,NULL)").run(await digest('a'.repeat(64)),Date.now()+100000)
 cookie=''
})
afterEach(()=>sqlite.close())
async function login(){
 const setup=await request('/auth/setup','POST',{token:'a'.repeat(64),password})
 expect(setup.status).toBe(200)
 const result=await request('/auth/login','POST',{email:'owner@example.test',password})
 expect(result.status).toBe(200);cookie=result.headers.get('Set-Cookie')!.split(';')[0]
 expect(result.headers.get('Set-Cookie')).toMatch(/HttpOnly/i)
}
it('protects all private modules by default, rejects foreign writes, expires setup and revokes sessions',async()=>{
 for(const path of ['/day','/tasks','/settings','/export','/deliveries','/domain/habits','/time','/reminders','/ai/status','/auth/me','/unknown'])expect((await request(path)).status).toBe(401)
 await login()
 expect((await request('/auth/setup','POST',{token:'a'.repeat(64),password})).status).toBe(403)
 expect((await request('/settings','PATCH',{timezone:'UTC'},{origin:'https://other.test'})).status).toBe(403)
 expect((await request('/auth/password','POST',{currentPassword:password,password:password+'new'})).status).toBe(200)
 expect((await request('/auth/me')).status).toBe(401)
})
it('limits login attempts',async()=>{
 for(let i=0;i<8;i++)expect((await request('/auth/login','POST',{email:'x@example.test',password:'wrong'})).status).toBe(401)
 expect((await request('/auth/login','POST',{email:'x@example.test',password:'wrong'})).status).toBe(429)
})
it('projects recurring tasks, honors nested availability and remembers a rescheduled occurrence',async()=>{
 await login()
 const data={date:'2026-12-01',time:'08:00',title:'Work',repeat:'daily',kind:'fixed',duration:360,allowDowntime:true}
 const work=await (await request('/tasks','POST',data)).json() as {id:string}
 expect(work.id).toBeTruthy()
 expect((await request('/tasks','POST',{...data,title:'conflict'})).status).toBe(409)
 expect((await request('/tasks','POST',{...data,parentId:work.id,kind:'flex',time:'11:00',duration:30,repeat:'none'})).status).toBe(201)
 const change=await request('/tasks/'+work.id,'PATCH',{date:'2026-12-02',status:'complete'})
 expect(change.status).toBe(200)
 const list=await (await request('/tasks?date=2026-12-02')).json() as {status:string}[]
 expect(list[0].status).toBe('complete')
})
it('keeps one active timer, rejects overlaps and reconciles Cairo DST days',async()=>{
 await login()
 const r=await (await request('/time/start','POST',{title:'Study'})).json() as {id:string}
 expect((await request('/time/start','POST',{title:'Another'})).status).toBe(409)
 for(const op of ['pause','resume','stop'])expect((await request('/time/'+r.id+'/'+op,'POST',{})).status).toBe(200)
 const t=Date.now()-86400000
 expect((await request('/time/manual','POST',{title:'A',start:t,end:t+50000})).status).toBe(201)
 expect((await request('/time/manual','POST',{title:'B',start:t+20000,end:t+60000})).status).toBe(409)
 const hours=(d:string)=>(midnight(nextDay(d),'Africa/Cairo')-midnight(d,'Africa/Cairo'))/3600000
 expect(hours('2026-04-24')).toBe(23);expect(hours('2026-10-29')).toBe(25)
})
it('queues reminders once, retries with one idempotency key and suppresses cancelled jobs',async()=>{
 await login(); const now=Date.now(),keys:string[]=[]
 sqlite.exec("UPDATE settings SET recipient='owner@example.test',quietStart='00:00',quietEnd='00:00'")
 await request('/reminders','POST',{title:'private notes',due:now,repeat:'daily'})
 await dispatch(env,now,async(_,key)=>{keys.push(key);throw Error('offline')})
 await dispatch(env,now+300001,async(_,key)=>{keys.push(key);return 'provider-accepted'})
 await dispatch(env,now+300002,async()=>{throw Error('duplicate')})
 expect(keys.length).toBe(2);expect(keys[0]).toBe(keys[1]);expect(sqlite.prepare('SELECT status FROM outbox').get()?.status).toBe('sent')
 expect(advance({repeat:'monthly',wall:'2026-01-31T19:00',zone:'UTC'},Date.parse('2026-02-28T20:00Z'))).toBe(Date.parse('2026-03-31T19:00Z'))
})
it('keeps a series occurrence separate from a requested move onto another occurrence',async()=>{
 await login()
 const task=await (await request('/tasks','POST',{title:'Read',date:'2026-12-01',repeat:'daily'})).json() as {id:string}
 expect((await request('/tasks/'+task.id,'PATCH',{date:'2026-12-01',newDate:'2026-12-02'})).status).toBe(409)
 const list=await (await request('/tasks?date=2026-12-02')).json() as unknown[]
 expect(list).toHaveLength(1)
})
it('separates login throttles by client address',async()=>{
 sqlite.prepare("INSERT INTO rate_limits VALUES('loginall',?,9999)").run(Math.floor(Date.now()/900000))
 await login()
})

it('releases overnight quiet-hours reminders even after a missed overnight tick', async () => {
 const due = Date.parse('2026-11-28T23:00Z')
 const morning = Date.parse('2026-11-29T07:00Z')
 sqlite.exec("UPDATE settings SET timezone='UTC',recipient='owner@example.test',quietStart='22:00',quietEnd='07:00'")
 const insert = sqlite.prepare("INSERT INTO reminders (id,title,due,repeat,status,category,onlyIncomplete,wall,zone) VALUES (?,'private',?,'none','active','general',0,'2026-11-28T23:00','UTC')")
 insert.run('deferred',due)
 const sent: string[] = []
 const send = async (_:string,key:string) => {sent.push(key);return 'accepted'}
 await dispatch(env,due,send)
 expect(sqlite.prepare("SELECT next,attempts FROM outbox WHERE reminderId='deferred'").get()).toMatchObject({next:morning,attempts:0})
 expect(sent).toHaveLength(0)
 insert.run('missed-tick',due)
 await dispatch(env,morning,send)
 expect(sent).toHaveLength(2)
 expect(sqlite.prepare("SELECT count(*) AS count FROM outbox WHERE status='sent'").get()?.count).toBe(2)
})

it('fails exhausted stale claims and prunes settled domain history', async () => {
 const now = Date.parse('2026-11-30T12:00Z')
 const old = now - 31*86400000
 const insert = sqlite.prepare("INSERT INTO reminders (id,title,due,repeat,status,category,onlyIncomplete,wall,zone,domainDue) VALUES (?,'private',?,'none','queued','general',0,'2026-11-30T12:00','UTC',?)")
 insert.run('exhausted',now,null)
 insert.run('domain:habit:old:2026-10-30',old,old)
 sqlite.prepare("INSERT INTO outbox (id,reminderId,version,due,status,attempts,next,claimedAt) VALUES ('exhausted','exhausted',0,?,'claimed',5,?,?)").run(now,now,now-600001)
 sqlite.prepare("INSERT INTO outbox (id,reminderId,version,due,status,next) VALUES ('old','domain:habit:old:2026-10-30',0,?,'sent',?)").run(old,old)
 await dispatch(env,now,async()=>{throw Error('unexpected send')})
 expect(sqlite.prepare('SELECT status,attempts FROM outbox').all()).toEqual([{status:'failed',attempts:5}])
 expect(sqlite.prepare('SELECT id FROM reminders').all()).toEqual([{id:'exhausted'}])
})
it('runs the scheduled entry point and cleans up expired sessions and throttle records',async()=>{
 const {default:worker}=await import('../server/index')
 sqlite.prepare("INSERT INTO rate_limits VALUES('expired',0,1)").run()
 await worker.scheduled({scheduledTime:Date.now(),cron:'*/5 * * * *'} as ScheduledController,env)
 expect(sqlite.prepare('SELECT count(*) AS n FROM rate_limits').get()?.n).toBe(0)
})
it('binds a privately issued invitation to the email chosen by the owner once',async()=>{
 sqlite.exec('DELETE FROM users')
 const chosen={email:'chosen@example.test',token:'a'.repeat(64),password}
 expect((await request('/auth/setup','POST',{...chosen,token:'b'.repeat(64)})).status).toBe(403)
 expect((await request('/auth/setup','POST',chosen)).status).toBe(200)
 expect((await request('/auth/setup','POST',{...chosen,email:'different@example.test'})).status).toBe(403)
 expect((await request('/auth/login','POST',{email:chosen.email,password})).status).toBe(200)
})
