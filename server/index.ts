import {Hono} from 'hono'
import {HTTPException} from 'hono/http-exception'
import {bodyLimit} from 'hono/body-limit'
import {z} from 'zod'
import auth,{session,rate,verifyPassword} from './auth'
import {tasks,dayTasks} from './tasks'
import {time,active} from './time'
import {smtpConfigured} from './smtp'
import {reminders,dispatch,addReminder} from './mail'
import domain from './domain'
import {createAiRouter} from './ai'
import {clock,date,local,readPrefs,reject,rows} from './util'
import type {AppEnv,Bindings} from './types'
export const app=new Hono<AppEnv>()
app.use('*',async(c,next)=>{
 c.header('Cache-Control','private, no-store')
 c.header('Referrer-Policy','no-referrer')
 c.header('X-Content-Type-Options','nosniff')
 if(!['GET','HEAD'].includes(c.req.method)){
 if(c.req.header('Origin')!==new URL(c.req.url).origin||c.req.header('X-Etzan-Request')!=='1'||!/^application\/json(?:;|$)/i.test(c.req.header('Content-Type')??''))reject(403,'مصدر الطلب غير صالح')
 }
 if(!(c.req.method==='POST'&&['/api/auth/login','/api/auth/setup'].includes(c.req.path)))await session(c)
 await next()
})
app.use('*',bodyLimit({maxSize:64*1024,onError:c=>c.json({error:'حجم الطلب كبير'},413)}))
app.route('/api/auth',auth)
app.route('/api/tasks',tasks)
app.route('/api/time',time)
app.route('/api/reminders',reminders)
app.route('/api/domain',domain)
app.route('/api/ai',createAiRouter((request,env,ctx)=>app.fetch(request,env,ctx)))
app.get('/api/day',async c=>{
 const day=date.parse(c.req.query('date')),db=c.env.DB
 const [tasks,reminders,timer]=await Promise.all([dayTasks(db,day),rows(db.prepare("SELECT * FROM reminders WHERE status='active' ORDER BY due LIMIT 12")),active(db)])
 return c.json({date:day,tasks,reminders,timer})
})
async function settings(env:Bindings){
 const prefs=await readPrefs(env.DB)
 const delivery=await env.DB.prepare("SELECT status FROM outbox WHERE status IN ('sent','failed') ORDER BY due DESC LIMIT 1").first<string>('status')
 return {...prefs,recipient:prefs.recipient||env.REMINDER_RECIPIENT_EMAIL||'',disabledCategories:JSON.parse(prefs.disabledCategories),emailStatus:!smtpConfigured(env)?'not_configured':delivery==='sent'?'connected':delivery==='failed'?'error':'configured'}
}
app.get('/api/settings',async c=>c.json(await settings(c.env)))
app.patch('/api/settings',async c=>{
 const {currentPassword,...p}=z.object({timezone:z.string().max(80).refine(v=>{try{local(0,v);return true}catch{return false}}),recipient:z.union([z.email().max(254),z.literal('')]),quietStart:clock,quietEnd:clock,disabledCategories:z.array(z.string().max(80)).max(60),currentPassword:z.string().max(256)}).partial().strict().parse(await c.req.json())
 if(p.recipient!==undefined){await rate(c,'recipient',6);if(!currentPassword||!await verifyPassword(c.env.DB,currentPassword))reject(403,'تحقق من كلمة المرور')}
 if(Object.keys(p).length)await c.env.DB.prepare('UPDATE settings SET '+Object.keys(p).map(k=>k+'=?').join(',')+' WHERE id=1').bind(...Object.values(p).map(v=>Array.isArray(v)?JSON.stringify(v):v)).run()
 return c.json(await settings(c.env))
})
app.get('/api/deliveries',async c=>c.json(await rows(c.env.DB.prepare('SELECT id,reminderId,status,attempts,due,sentAt FROM outbox ORDER BY due DESC LIMIT 100'))))
app.post('/api/email/test',async c=>{
 const prefs=await settings(c.env)
 if(!prefs.recipient||prefs.emailStatus==='not_configured')reject(409,'أكمل إعداد البريد أولًا')
 await rate(c,'email-test',3)
 return c.json(await addReminder(c.env.DB,{title:'اختبار البريد',category:'test',due:Date.now()}),201)
})
app.get('/api/export',async c=>{
 const db=c.env.DB,tables=await rows<{name:string}>(db.prepare("SELECT name FROM sqlite_schema WHERE type='table' ORDER BY name"))
 const output:Record<string,unknown>={}
 const excluded=new Set(['users','sessions','setup_tokens','rate_limits','idempotency_keys','d1_migrations','sqlite_sequence','audit_log'])
 for(const {name} of tables)if(!excluded.has(name)&&/^[a-z][a-z0-9_]*$/.test(name))output[name]=await rows(db.prepare('SELECT * FROM "'+name+'"'))
 c.header('Content-Disposition','attachment; filename=etzan-export.json')
 return c.json({exportedAt:new Date().toISOString(),records:output})
})
app.notFound(c=>c.json({error:'غير موجود'},404))
app.onError((e,c)=>{
 if(e instanceof HTTPException)return c.json({error:e.message},e.status)
 if(e instanceof z.ZodError||e instanceof SyntaxError)return c.json({error:'راجع الحقول المدخلة'},400)
 if(/constraint|time overlap/i.test(e.message))return c.json({error:'يتعارض التغيير مع سجل موجود'},409)
 return c.json({error:'تعذّر تنفيذ الطلب'},500)
})
export default {
 fetch:app.fetch,
 async scheduled(_event:ScheduledController,env:Bindings){
  try {
   await dispatch(env)
  } catch (error) {
   const message=error instanceof Error?error.message:''
   const cause=/D1|SQLITE/i.test(message)?'database':/limit|quota/i.test(message)?'resource-limit':error instanceof RangeError?'date-or-time':'unexpected'
   console.error('Reminder dispatch failed', {cause,scheduledAt:_event.scheduledTime})
   throw new Error('Reminder dispatch failed')
  } finally {
   await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE expires<?').bind(Date.now()),
    env.DB.prepare('DELETE FROM rate_limits WHERE window<?').bind(Math.floor(Date.now()/900000)-1),
    env.DB.prepare('DELETE FROM setup_tokens WHERE expires<?').bind(Date.now())
   ])
  }
 }
}
