// Administrative local CLI. Only the random token hash is submitted to D1.
import { randomBytes, createHash } from 'node:crypto'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
const [action,email,location,origin,output,config='wrangler.jsonc'] = process.argv.slice(2)
const invite = action==='invite' && email==='-'
if ((!invite && (!['setup','recover'].includes(action) || !/^\S+@\S+\.\S+$/.test(email)))
  || !['--local','--remote'].includes(location) || !output
  || !(location==='--local' ? /^https?:\/\// : /^https:\/\//).test(origin)) {
  throw Error('Usage: node scripts/owner.mjs setup|recover EMAIL (or invite -) --local|--remote ORIGIN NEW_PRIVATE_FILE [CONFIG]')
}
const token=randomBytes(32).toString('hex')
const hash=createHash('sha256').update(token).digest('hex')
const dir=mkdtempSync(join(tmpdir(),'etzan-admin-'))
const escaped=email.toLowerCase().replaceAll("'","''")
const condition="id=1 AND email='"+escaped+"' AND password_hash IS "+(action==='setup'?'NULL':'NOT NULL')
try {
  const file=join(dir,'owner.sql')
  const init=action==='setup' ? "INSERT INTO users(id,email) VALUES(1,'"+escaped+"') ON CONFLICT(id) DO NOTHING;" : ''
  const eligible=invite?"NOT EXISTS(SELECT 1 FROM users)":"EXISTS(SELECT 1 FROM users WHERE "+condition+")"
  const purpose=invite?'setup':action
  writeFileSync(file,init+
    "DELETE FROM setup_tokens WHERE "+eligible+";"+
    "INSERT INTO setup_tokens(hash,purpose,expires) SELECT '"+hash+"','"+purpose+"',"+(Date.now()+3600000)+" WHERE "+eligible+";",{mode:0o600})
  writeFileSync(output,new URL('/#setup='+token+(invite?'&choose-email=1':''),origin).href+'\n',{mode:0o600,flag:'wx'})
  try {
    execFileSync('npx',['--no-install','wrangler','d1','execute','DB',location,'--config',config,'--file',file,'--json'],{stdio:['ignore','pipe','pipe']})
    // Remote file import prints progress followed by metadata. Check the committed row independently.
    const verify=JSON.parse(execFileSync('npx',['--no-install','wrangler','d1','execute','DB',location,'--config',config,'--command',
      "SELECT count(*) AS issued FROM setup_tokens WHERE hash='"+hash+"'",'--json'],{encoding:'utf8',stdio:['ignore','pipe','pipe']}))
    if(verify[0]?.results?.[0]?.issued!==1)throw Error()
  } catch {
    rmSync(output,{force:true})
    throw Error('No setup link was verified. Check D1 configuration, owner address and provisioning mode.')
  }
} finally {rmSync(dir,{recursive:true})}
