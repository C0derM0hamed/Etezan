import { sendSmtp } from './smtp'
import { writeId } from './ai-write-id'
import {domainReminderEligible,syncDomainReminders} from './domain-integration'
import {Temporal} from '@js-temporal/polyfill'
import {Hono} from 'hono'
import {z} from 'zod'
import {label,local,readPrefs,reject,rows} from './util'
import type {AppEnv,Bindings} from './types'
const schema=z.object({title:label,due:z.int().min(0).max(4102444800000),repeat:z.enum(['none','daily','weekly','monthly']).default('none'),category:label.default('general'),taskId:z.string().max(80).nullable().default(null),onlyIncomplete:z.boolean().default(false)})
type Reminder=z.infer<typeof schema>&{id:string;status:string;version:number;wall:string;zone:string;domainDue:number|null}
export const listReminders=(db:D1Database)=>rows<Reminder>(db.prepare("SELECT * FROM reminders WHERE status IN ('active','paused') ORDER BY due LIMIT 500"))
export const reminders=new Hono<AppEnv>()
export async function addReminder(db:D1Database,input:unknown,id:string=crypto.randomUUID()){
 const r=schema.parse(input),{timezone}=await readPrefs(db)
 await db.prepare("INSERT INTO reminders(id,title,due,repeat,status,category,taskId,onlyIncomplete,wall,zone) VALUES(?,?,?,?,'active',?,?,?,?,?)").bind(id,r.title,r.due,r.repeat,r.category,r.taskId,Number(r.onlyIncomplete),local(r.due,timezone).toPlainDateTime().toString(),timezone).run()
 return {...r,id,status:'active'}
}
reminders.get('/',async c=>c.json(await listReminders(c.env.DB)))
reminders.post('/',async c=>c.json(await addReminder(c.env.DB,await c.req.json(),writeId(c.req.raw)),201))
reminders.patch('/:id',async c=>{
 const input=await c.req.json<Record<string,unknown>>()
 const b=schema.partial().extend({status:z.enum(['active','paused','dismissed']).optional()}).strict().parse(input),db=c.env.DB
 if(!Object.keys(input).length)reject(400,'اختر تغييرًا')
 const fields:Record<string,unknown>=Object.fromEntries(Object.entries(b).filter(([k])=>Object.hasOwn(input,k)))
 if(b.due!==undefined){fields.zone=(await readPrefs(db)).timezone;fields.wall=local(b.due,String(fields.zone)).toPlainDateTime().toString();fields.status=b.status??'active'}
 const r=await db.prepare('UPDATE reminders SET '+Object.keys(fields).map(k=>k+'=?').join(',')+',version=version+1 WHERE id=?').bind(...Object.values(fields).map(x=>typeof x==='boolean'?Number(x):x),c.req.param('id')).run()
 if(!r.meta.changes)reject(404,'التذكير غير موجود')
 return c.json({ok:true})
})
export function advance(r:Pick<Reminder,'repeat'|'wall'|'zone'>,now:number){
 const anchor=Temporal.PlainDateTime.from(r.wall),today=local(now,r.zone).toPlainDate()
 let candidate=today.toPlainDateTime(anchor.toPlainTime())
 if(r.repeat==='weekly')candidate=candidate.add({days:(anchor.dayOfWeek-today.dayOfWeek+7)%7})
 if(r.repeat==='monthly')candidate=candidate.with({day:Math.min(anchor.day,candidate.daysInMonth)})
 if(candidate.toZonedDateTime(r.zone).epochMilliseconds<=now){
  candidate=r.repeat==='monthly'?candidate.with({day:1}).add({months:1}).with({day:anchor.day},{overflow:'constrain'}):candidate.add({days:r.repeat==='weekly'?7:1})
 }
 return candidate.toZonedDateTime(r.zone).epochMilliseconds
}
export type Transport=(to:string,key:string)=>Promise<string>
export function transport(env:Bindings):Transport{
 return (to,key)=>sendSmtp(env,to,key)
}
const expiry = 2 * 3600000
const lease = 10 * 60000
const retention = 30 * 86400000

function quietEndAt(now: number, zone: string, start: string, end: string) {
 const localTime = local(now, zone)
 const time = localTime.toPlainTime().toString().slice(0, 5)
 const overnight = start > end
 const quiet = overnight ? time >= start || time < end : time >= start && time < end
 if (!quiet) return now
 return localTime.toPlainDate().add({days: overnight && time >= start ? 1 : 0})
  .toPlainDateTime(end).toZonedDateTime(zone).epochMilliseconds
}

export async function dispatch(env: Bindings, now = Date.now(), send: Transport = transport(env)) {
 const db = env.DB
 const prefs = await readPrefs(db)
 const { timezone, quietStart, quietEnd } = prefs
 const categories: string[] = JSON.parse(prefs.disabledCategories)
 const releaseAt = (category: string, at: number) =>
  category === 'test' ? at : quietEndAt(at, timezone, quietStart, quietEnd)
 await syncDomainReminders(db, now, timezone, due => releaseAt('habit', due))
 const due = await rows<Reminder>(db.prepare("SELECT * FROM reminders WHERE status='active' AND due<=? ORDER BY due LIMIT 5").bind(now))
 for (const r of due) {
  const oneShot = r.domainDue != null || r.repeat === 'none'
  let nextDue: number
  try {
   nextDue = oneShot ? r.due : advance(r, now)
  } catch {
   console.error('Invalid recurring reminder schedule')
   await db.prepare("UPDATE reminders SET status='paused' WHERE id=? AND due=? AND version=? AND status='active'").bind(r.id,r.due,r.version).run()
   continue
  }
  const firstSend = releaseAt(r.category, r.due)
  const expired = now - firstSend > expiry
  await db.batch([
   db.prepare(`INSERT OR IGNORE INTO outbox(id,reminderId,version,due,status,next)
    SELECT ?,id,version,due,?,? FROM reminders WHERE id=? AND due=? AND version=? AND status='active'`)
    .bind(r.id+'-'+r.version+'-'+r.due,expired?'expired':'queued',firstSend,r.id,r.due,r.version),
   db.prepare("UPDATE reminders SET due=?,status=? WHERE id=? AND due=? AND version=? AND status='active'")
    .bind(nextDue,oneShot?'queued':'active',r.id,r.due,r.version),
  ])
 }
 await db.batch([
  db.prepare(`UPDATE outbox SET status='failed',claim=NULL WHERE id IN (SELECT id FROM outbox
    WHERE attempts>=5 AND ((status='claimed' AND claimedAt<?) OR status='queued') LIMIT 100)`).bind(now-lease),
  db.prepare(`DELETE FROM outbox WHERE id IN (SELECT id FROM outbox
    WHERE due<? AND status IN ('sent','failed','cancelled','expired') LIMIT 100)`).bind(now-retention),
  db.prepare(`DELETE FROM reminders WHERE id IN (SELECT id FROM reminders
    WHERE domainDue<? AND id LIKE 'domain:%' AND NOT EXISTS
    (SELECT 1 FROM outbox WHERE reminderId=reminders.id) LIMIT 100)`).bind(now-retention),
 ])
 const claim = crypto.randomUUID()
 const jobs = await rows<{id:string;reminderId:string;version:number;due:number;next:number;attempts:number}>(db.prepare(`
   UPDATE outbox SET status='claimed',claim=?,claimedAt=?,attempts=attempts+1
   WHERE id IN (SELECT id FROM outbox WHERE attempts<5 AND
     ((status='queued' AND next<=?) OR (status='claimed' AND claimedAt<?)) ORDER BY due LIMIT 2)
   RETURNING *`).bind(claim,now,now,now-lease))
 for (const j of jobs) {
  const finish = (status: string) =>
   db.prepare('UPDATE outbox SET status=?,claim=NULL,attempts=attempts-1 WHERE id=? AND claim=?').bind(status,j.id,claim).run()
  let provider: string
  try {
   const r = await db.prepare('SELECT * FROM reminders WHERE id=?').bind(j.reminderId).first<Reminder>()
   if (!r || r.version !== j.version || !['active','queued'].includes(r.status) || categories.includes(r.category)) {
    await finish('cancelled')
    continue
   }
   if (now - Math.max(j.due,j.next) > expiry) {
    await finish('expired')
    continue
   }
   const end = releaseAt(r.category, now)
   if (end > now) {
    await db.prepare("UPDATE outbox SET status='queued',next=?,claim=NULL,attempts=attempts-1 WHERE id=? AND claim=?")
     .bind(end,j.id,claim).run()
    continue
   }
   if (r.domainDue != null && !await domainReminderEligible(db,r.id,r.domainDue,now,timezone,r.onlyIncomplete)) {
    await finish('cancelled')
    continue
   }
   if (r.onlyIncomplete && r.taskId && await db.prepare("SELECT 1 FROM task_occurrences WHERE taskId=? AND coalesce(newDate,date)=? AND status IN ('complete','skipped')")
    .bind(r.taskId,local(j.due,r.zone).toPlainDate().toString()).first()) {
    await finish('cancelled')
    continue
   }
   const to = prefs.recipient || env.REMINDER_RECIPIENT_EMAIL
   if (!to) throw Error('no recipient')
   provider = await send(to,j.id)
  } catch {
   await db.prepare("UPDATE outbox SET status=?,next=?,claim=NULL WHERE id=? AND claim=?")
    .bind(j.attempts>=5?'failed':'queued',now+300000*2**(j.attempts-1),j.id,claim).run()
   continue
  }
  await db.prepare("UPDATE outbox SET status='sent',sentAt=?,providerId=?,claim=NULL WHERE id=? AND claim=?")
   .bind(now,provider,j.id,claim).run()
 }
}
