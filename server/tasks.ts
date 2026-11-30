import { writeId } from './ai-write-id'
import {Hono} from 'hono'
import {z} from 'zod'
import type {AppEnv} from './types'
import {date,clock,label,reject,rows} from './util'
const schema=z.object({title:label,date,time:clock.nullable().default(null),duration:z.int().min(1).max(1440).default(30),priority:z.int().min(0).max(3).default(0),kind:z.enum(['task','fixed','flex']).default('task'),repeat:z.enum(['none','daily','weekly']).default('none'),notes:z.string().max(3000).default(''),deadline:date.nullable().default(null),allowDowntime:z.boolean().default(false),parentId:z.string().max(80).nullable().default(null),goalId:z.string().max(80).nullable().default(null),habitId:z.string().max(80).nullable().default(null)})
type Task=z.infer<typeof schema>&{id:string;occurrenceDate:string;status:string}
export async function dayTasks(db:D1Database,day:string){
 const records=await rows<Task>(db.prepare(`SELECT t.*, coalesce(o.date,?1) occurrenceDate,coalesce(o.status,'open') status
 FROM tasks t LEFT JOIN task_occurrences o ON o.taskId=t.id AND o.date=?1
 WHERE t.archived=0 AND coalesce(o.newDate,?1)=?1 AND t.date<=?1
 AND (t.date=?1 OR t.repeat='daily' OR (t.repeat='weekly' AND strftime('%w',t.date)=strftime('%w',?1)))
 UNION ALL
 SELECT t.*,o.date occurrenceDate,o.status FROM tasks t JOIN task_occurrences o ON o.taskId=t.id
 WHERE t.archived=0 AND o.newDate=?1 AND o.date<>?1 ORDER BY time,priority DESC,title`).bind(day))
 return records.map(t=>({...t,date:day,allowDowntime:Boolean(t.allowDowntime)}))
}
const minute=(s:string)=>Number(s.slice(0,2))*60+Number(s.slice(3))
async function check(db:D1Database,t:z.infer<typeof schema>,id:string,oneDay=false){
 if(!t.time){if(t.parentId)reject(400,'حدد وقت النشاط الفرعي');return}
 const a=minute(t.time),b=a+t.duration
 if(b>1440)reject(400,'ينتهي النشاط بعد نهاية اليوم')
 if(t.repeat!=='none'&&!oneDay){
  const future=await rows<Task>(db.prepare('SELECT * FROM tasks WHERE archived=0 AND id!=? AND time IS NOT NULL AND (repeat!=? OR date>=?)').bind(id,'none',t.date))
  const weekday=(d:string)=>new Date(d+'T00:00:00Z').getUTCDay()
  for(const p of future){
   if(!p.time||p.id===t.parentId||p.parentId===id)continue
   const intersects=t.repeat==='daily'||p.repeat==='daily'||weekday(t.date)===weekday(p.date)
   if(intersects&&a<minute(p.time)+p.duration&&minute(p.time)<b)reject(409,'يتداخل تكرار النشاط مع جدول قائم')
  }
 }
 const peers=await dayTasks(db,t.date)
 const parent=peers.find(p=>p.id===t.parentId)
 if(t.parentId&&(!parent?.allowDowntime||parent.kind!=='fixed'||parent.id===id||!parent.time||a<minute(parent.time)||b>minute(parent.time)+parent.duration))reject(409,'النشاط خارج الوقت المسموح')
 for(const p of peers){
  if(!p.time||p.id===id||p.id===t.parentId||p.status==='skipped')continue
  if(p.parentId===id&&t.allowDowntime&&a<=minute(p.time)&&b>=minute(p.time)+p.duration)continue
  if(a<minute(p.time)+p.duration&&minute(p.time)<b)reject(409,'يتداخل الوقت مع نشاط آخر')
 }
}
export const tasks=new Hono<AppEnv>()
tasks.get('/',async c=>c.json(await dayTasks(c.env.DB,date.parse(c.req.query('date')))))
tasks.post('/',async c=>{
 const t=schema.parse(await c.req.json()),id=writeId(c.req.raw)
 await check(c.env.DB,t,id)
 await c.env.DB.prepare('INSERT INTO tasks(id,'+Object.keys(t).join(',')+') VALUES('+Array(Object.keys(t).length+1).fill('?').join(',')+')').bind(id,...Object.values(t).map(x=>typeof x==='boolean'?Number(x):x)).run()
 return c.json({...t,id,status:'open'},201)
})
tasks.patch('/:id',async c=>{
 const db=c.env.DB,id=c.req.param('id')
 const raw=await db.prepare('SELECT * FROM tasks WHERE id=? AND archived=0').bind(id).first()
 if(!raw)reject(404,'النشاط غير موجود')
 const input=await c.req.json<Record<string,unknown>>()
 const b=z.object({...schema.partial().shape,date,newDate:date.optional(),status:z.enum(['open','complete','skipped','postponed']).optional()}).strict().parse(input)
 let existing=(await dayTasks(db,b.date)).find(p=>p.id===id)
 if(!existing){
  const moved=await db.prepare('SELECT newDate FROM task_occurrences WHERE taskId=? AND date=?').bind(id,b.date).first<string>('newDate')
  if(moved)existing=(await dayTasks(db,moved)).find(p=>p.id===id&&p.occurrenceDate===b.date)
 }
 if(!existing)reject(404,'لا يوجد نشاط في هذا اليوم')
 const {date:day,status,newDate,...parsed}=b
 if(newDate&&newDate!==day&&(await dayTasks(db,newDate)).some(p=>p.id===id))reject(409,'يوجد تكرار للنشاط في هذا اليوم')
 const updates=Object.fromEntries(Object.entries(parsed).filter(([k])=>Object.hasOwn(input,k)))
 const t=schema.parse({...raw,allowDowntime:Boolean(raw.allowDowntime),...updates,date:newDate??day})
 if(newDate||Object.keys(updates).length)await check(db,t,id,Boolean(newDate))
 const statements=[]
 if(Object.keys(updates).length)statements.push(db.prepare('UPDATE tasks SET '+Object.keys(updates).map(k=>k+'=?').join(',')+' WHERE id=?').bind(...Object.values(updates).map(x=>typeof x==='boolean'?Number(x):x),id))
 if(status||newDate)statements.push(db.prepare(`INSERT INTO task_occurrences(taskId,date,newDate,status,habitId)
 SELECT id,?,?,?,habitId FROM tasks WHERE id=?
 ON CONFLICT(taskId,date) DO UPDATE SET newDate=excluded.newDate,status=excluded.status,
 habitId=CASE WHEN task_occurrences.status='complete' AND excluded.status='complete'
 THEN task_occurrences.habitId ELSE excluded.habitId END`)
 .bind(existing.occurrenceDate,newDate??(existing.date!==existing.occurrenceDate?existing.date:null),status??existing.status,id))
 if(statements.length)await db.batch(statements)
 return c.json({...existing,...updates,date:newDate??day,status:status??existing.status})
})
tasks.delete('/:id',async c=>{await c.env.DB.prepare('UPDATE tasks SET archived=1 WHERE id=?').bind(c.req.param('id')).run();return c.json({ok:true})})
