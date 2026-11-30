import { writeId } from './ai-write-id'
import {Hono} from 'hono'
import {z} from 'zod'
import {date,label,midnight,nextDay,readPrefs,reject,rows} from './util'
import type {AppEnv} from './types'
const fields=z.object({title:label,category:label.default('عام'),taskId:z.string().nullable().default(null),habitId:z.string().nullable().default(null),goalId:z.string().nullable().default(null)})
const interval=fields.extend({start:z.int().nonnegative(),end:z.int().positive()}).refine(x=>x.start<x.end&&x.end<=Date.now()+1000,'Invalid interval')
export async function active(db:D1Database){return await db.prepare("SELECT e.*,coalesce((SELECT sum(coalesce(s.end,?)-s.start) FROM time_segments s WHERE s.entryId=e.id),0)/60000.0 minutes FROM time_entries e WHERE e.status!='stopped'").bind(Date.now()).first()}
export const time=new Hono<AppEnv>()
time.get('/',async c=>{
 const d=date.parse(c.req.query('date')),db=c.env.DB,zone=(await readPrefs(db)).timezone,a=midnight(d,zone),b=midnight(nextDay(d),zone)
 const entries=await rows(db.prepare('SELECT e.*,sum(min(coalesce(s.end,?),?)-max(s.start,?))/60000.0 minutes FROM time_segments s JOIN time_entries e ON e.id=s.entryId WHERE s.start<? AND coalesce(s.end,?)>? GROUP BY e.id ORDER BY e.start DESC').bind(Date.now(),b,a,b,Date.now(),a))
 return c.json({entries,timer:await active(db),dayMinutes:(b-a)/60000})
})
for(const action of ['start','manual'] as const)time.post('/'+action,async c=>{
 const raw=await c.req.json(),manual=action==='manual'?interval.parse(raw):null,t=manual??fields.parse(raw),id=writeId(c.req.raw),start=manual?.start??Date.now(),end=manual?.end??null,db=c.env.DB
 await db.batch([db.prepare('INSERT INTO time_entries VALUES(?,?,?,?,?,?,?,?,?)').bind(id,t.title,t.category,end?'stopped':'running',start,end,t.taskId,t.goalId,t.habitId),db.prepare('INSERT INTO time_segments(entryId,start,end) VALUES(?,?,?)').bind(id,start,end)])
 return c.json({...t,id,start,end,status:end?'stopped':'running'},201)
})
for(const op of ['pause','resume','stop'] as const)time.post('/:id/'+op,async c=>{
 const db=c.env.DB,id=c.req.param('id'),now=Date.now(),before=op==='resume'?'paused':'running'
 const first=op==='resume'?db.prepare("INSERT INTO time_segments(entryId,start) SELECT id,? FROM time_entries WHERE id=? AND status='paused'").bind(now,id):db.prepare('UPDATE time_segments SET end=? WHERE entryId=? AND end IS NULL').bind(now,id)
 const [,result]=await db.batch([first,db.prepare("UPDATE time_entries SET status=?,end=? WHERE id=? AND (status=? OR (?='stop' AND status='paused'))").bind(op==='resume'?'running':op==='pause'?'paused':'stopped',op==='stop'?now:null,id,before,op)])
 if(!result.meta.changes)reject(409,'تغيرت حالة المؤقت')
 return c.json({ok:true})
})
time.patch('/:id',async c=>{
 const t=interval.parse(await c.req.json()),db=c.env.DB,id=c.req.param('id')
 if(!await db.prepare("SELECT id FROM time_entries WHERE id=? AND status='stopped'").bind(id).first())reject(409,'أوقف المؤقت أولًا')
 const segments=await db.prepare('SELECT count(*) FROM time_segments WHERE entryId=?').bind(id).first<number>('count(*)')
 if((segments??0)>1)reject(409,'هذا المؤقت يحتوي على فترات توقف محفوظة')
 await db.batch([db.prepare('DELETE FROM time_segments WHERE entryId=?').bind(id),db.prepare('INSERT INTO time_segments(entryId,start,end) VALUES(?,?,?)').bind(id,t.start,t.end),db.prepare('UPDATE time_entries SET title=?,category=?,start=?,end=?,taskId=?,goalId=?,habitId=? WHERE id=?').bind(t.title,t.category,t.start,t.end,t.taskId,t.goalId,t.habitId,id)])
 return c.json({ok:true})
})
