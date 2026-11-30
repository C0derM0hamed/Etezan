export async function api<T=any>(path:string,method='GET',body?:unknown):Promise<T>{
 const response=await fetch(path,{method,credentials:'same-origin',headers:{'Content-Type':'application/json','X-Etzan-Request':'1'},body:body===undefined?undefined:JSON.stringify(body)})
 if(response.status===204)return undefined as T
 const result=await response.json()
 if(!response.ok) throw Object.assign(new Error((result as {error?:string}|null)?.error || 'تعذّر تنفيذ الطلب'),{status:response.status})
 return result as T
}
