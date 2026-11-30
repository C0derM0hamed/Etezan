import {Temporal} from '@js-temporal/polyfill'
import {z} from 'zod'
import {HTTPException} from 'hono/http-exception'
export function reject(status:400|401|403|404|409|429|503,message:string):never {throw new HTTPException(status,{message})}
export const date=z.iso.date()
export const clock=z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
export const label=z.string().trim().min(1).max(240)
export const local=(ms:number,zone:string)=>Temporal.Instant.fromEpochMilliseconds(ms).toZonedDateTimeISO(zone)
export const midnight=(day:string,zone:string)=>Temporal.PlainDate.from(day).toZonedDateTime(zone).epochMilliseconds
export const nextDay=(day:string,n=1)=>Temporal.PlainDate.from(day).add({days:n}).toString()
export const readPrefs=async(db:D1Database)=> (await db.prepare('SELECT * FROM settings WHERE id=1').first<{timezone:string;recipient:string;quietStart:string;quietEnd:string;disabledCategories:string}>())!
export const rows=async<T>(query:D1PreparedStatement)=>(await query.all<T>()).results
export const stamp=()=>Date.now()
