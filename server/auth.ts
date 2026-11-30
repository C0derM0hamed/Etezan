import {Hono, type Context} from 'hono'
import {getCookie,setCookie,deleteCookie} from 'hono/cookie'
import {z} from 'zod'
import type {AppEnv} from './types'
import {reject,readPrefs} from './util'
const hex=(a:ArrayBuffer|Uint8Array)=>Array.from(new Uint8Array(a as ArrayBuffer),x=>x.toString(16).padStart(2,'0')).join('')
const random=()=>hex(crypto.getRandomValues(new Uint8Array(32)))
export const digest=async(v:string)=>hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v)))
async function derive(p:string,salt:string){
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(p),'PBKDF2',false,['deriveBits'])
 return hex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',iterations:100000,salt:new TextEncoder().encode(salt)},key,256))
}
const password=z.string().min(14).max(256)
const hashPassword=async(p:string)=>{const salt=random();return ['pbkdf2-sha256','100000',salt,await derive(p,salt)].join('$')}
export async function verifyPassword(db:D1Database,p:string){
 const owner=await db.prepare('SELECT password_hash FROM users WHERE id=1').first<{password_hash:string|null}>()
 const [, ,salt,expected]=(owner?.password_hash??'').split('$')
 const actual=await derive(p,salt||'no-owner-configured')
 let diff=0; for(let i=0;i<64;i++) diff|=actual.charCodeAt(i)^(expected||'').charCodeAt(i)
 return Boolean(expected)&&diff===0
}
const cookie='__Host-etzan_sid'
type C=Context<AppEnv>
export async function rate(c:C,action:string,limit:number){
 const ip=c.req.header('CF-Connecting-IP')??'local'
 const window=Math.floor(Date.now()/900000)
 const key=action+await digest(ip)
 const attempt=await c.env.DB.prepare('INSERT INTO rate_limits(key,window,count) VALUES(?,?,1) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN window=excluded.window THEN count+1 ELSE 1 END,window=excluded.window RETURNING count').bind(key,window).first<{count:number}>()
 if(!attempt||attempt.count>limit)reject(429,'حاول مجددًا بعد قليل')
}
export async function session(c:C){
 const value=getCookie(c,cookie); if(!value||value.length!==64)reject(401,'يلزم تسجيل الدخول')
 const hash=await digest(value)
 const now=Date.now()
 const user=await c.env.DB.prepare('SELECT u.email,s.last_seen FROM sessions s JOIN users u ON u.id=s.user_id AND u.version=s.version WHERE hash=? AND expires>? AND last_seen>?').bind(hash,now,now-7*86400000).first<{email:string;last_seen:number}>()
 if(!user)reject(401,'انتهت الجلسة')
 if(now-user.last_seen>3600000)await c.env.DB.prepare('UPDATE sessions SET last_seen=? WHERE hash=?').bind(now,hash).run()
 c.set('ownerId','1');c.set('email',user.email)
}
const auth=new Hono<AppEnv>()
auth.post('/login',async c=>{
 await rate(c,'login',8)
 const {email,password:p}=z.object({email:z.email().max(254),password:z.string().max(256)}).parse(await c.req.json())
 const user=await c.env.DB.prepare('SELECT email,version FROM users WHERE id=1').first<{email:string;version:number}>()
 if(!await verifyPassword(c.env.DB,p)||user?.email.toLowerCase()!==email.toLowerCase())reject(401,'بيانات الدخول غير صحيحة')
 const token=random(),now=Date.now()
 await c.env.DB.prepare('INSERT INTO sessions VALUES(?,1,?,?,?)').bind(await digest(token),user.version,now+30*86400000,now).run()
 setCookie(c,cookie,token,{httpOnly:true,secure:true,sameSite:'Strict',path:'/',maxAge:30*86400})
 return c.json({ok:true,email:user.email})
})
auth.post('/setup',async c=>{
 await rate(c,'setup',8)
 const body=z.object({token:z.string().regex(/^[a-f0-9]{64}$/),password,email:z.email().max(254).optional()}).parse(await c.req.json())
 const hash=await digest(body.token),now=Date.now()
 const db=c.env.DB
 const valid="hash=? AND expires>? AND used_at IS NULL AND (purpose='recover' OR (SELECT password_hash FROM users WHERE id=1) IS NULL)"
 if(!await db.prepare('SELECT 1 FROM setup_tokens WHERE '+valid).bind(hash,now).first())reject(403,'الرابط منتهي أو غير صالح')
 const passwordHash=await hashPassword(body.password)
 const change=body.email
  ? db.prepare("INSERT INTO users(id,email,password_hash,version) SELECT 1,?,?,1 WHERE NOT EXISTS(SELECT 1 FROM users) AND EXISTS(SELECT 1 FROM setup_tokens WHERE hash=? AND purpose='setup' AND used_at IS NULL AND expires>?)").bind(body.email.toLowerCase(),passwordHash,hash,Date.now())
  : db.prepare('UPDATE users SET password_hash=?,version=version+1 WHERE id=1 AND EXISTS(SELECT 1 FROM setup_tokens WHERE '+valid+')').bind(passwordHash,hash,Date.now())
 const result=await db.batch([change,db.prepare('UPDATE setup_tokens SET used_at=? WHERE hash=? AND used_at IS NULL AND changes()=1').bind(now,hash)])
 if(!result[0].meta.changes)reject(403,'الرابط منتهي أو غير صالح')
 return c.json({ok:true})
})
auth.get('/me',async c=>c.json({email:c.get('email'),timezone:(await readPrefs(c.env.DB)).timezone}))
auth.post('/logout',async c=>{await c.env.DB.prepare('DELETE FROM sessions WHERE hash=?').bind(await digest(getCookie(c,cookie)!)).run();deleteCookie(c,cookie,{path:'/',secure:true});return c.json({ok:true})})
auth.post('/password',async c=>{
 await rate(c,'password',8)
 const b=z.object({currentPassword:z.string().max(256),password}).parse(await c.req.json())
 const version=await c.env.DB.prepare('SELECT version FROM users WHERE id=1').first<number>('version')
 if(!await verifyPassword(c.env.DB,b.currentPassword))reject(403,'تحقق من كلمة المرور')
 const result=await c.env.DB.prepare('UPDATE users SET password_hash=?,version=version+1 WHERE id=1 AND version=?').bind(await hashPassword(b.password),version).run()
 if(!result.meta.changes)reject(409,'تغير الحساب أثناء الطلب')
 return c.json({ok:true})
})
export default auth
