import seed from './seed.js'
import {csv,grid,normalize} from './data.js'
import {XMLParser} from 'fast-xml-parser'
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}})
async function token(pass,t){
 const enc=s=>new TextEncoder().encode(s)
 const key=await crypto.subtle.importKey('raw',enc(pass),{name:'HMAC',hash:'SHA-256'},false,['sign'])
 return t+'.'+btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('HMAC',key,enc(t)))))
}
export function km(a,b){
 const k=Math.PI/180
 return 12742*Math.asin(Math.sqrt(Math.sin((a.lat-b.lat)*k/2)**2+Math.cos(a.lat*k)*Math.cos(b.lat*k)*Math.sin((a.lon-b.lon)*k/2)**2))
}
const remote=url=>fetch(url,{signal:AbortSignal.timeout(5500)})
async function weather(r){
 const q='?latitude='+r.lat+'&longitude='+r.lon+'&timezone=Asia%2FSeoul'
 const get=url=>remote(url).then(a=>a.json()).catch(()=>({}))
 const [w,a]=await Promise.all([get('https://api.open-meteo.com/v1/forecast'+q+'&current=temperature_2m,wind_speed_10m&daily=temperature_2m_max,precipitation_sum&forecast_days=7'),get('https://air-quality-api.open-meteo.com/v1/air-quality'+q+'&current=pm10,pm2_5')])
 return {city:r.city,current:w.current,daily:w.daily,air:a.current}
}
export default {async fetch(req,env){
 try{
 const u=new URL(req.url),p=u.pathname.slice(4),post=req.method==='POST',db=env.DB
 if(!u.pathname.startsWith('/api/'))return env.ASSETS.fetch(req)
 const sql=(s,...args)=>db.prepare(s).bind(...args)
 const all=async s=>(await db.prepare(s).all()).results
 const regions=()=>all('SELECT rowid id,* FROM cattle_stats ORDER BY province,city')
 if(!post&&p==='/regions'){
 const q=u.searchParams
 return json((await regions()).filter(r=>(!q.get('province')||q.get('province')===r.province)&&(r.province+r.city).includes(q.get('q')||'')))
 }
 if(!post&&p==='/news'){
 const xml=await (await remote('https://news.google.com/rss/search?q='+encodeURIComponent('구제역 OR 럼피스킨병')+'&hl=ko&gl=KR&ceid=KR:ko')).text()
 return json([].concat(new XMLParser({processEntities:false}).parse(xml).rss.channel.item).filter(a=>a?.link?.startsWith('https://news.google.com/')).slice(0,6).map(({title,link})=>({title,link})))
 }
 if(post&&p==='/calculate'){
 const {ids,disease,outbreak,size=10}=await req.json(),list=await regions()
 const rows=list.filter(r=>ids.includes(r.id)),sum=k=>rows.reduce((s,r)=>s+r[k],0)
 const farms=sum('farms'),total=sum('total')
 if(!farms||rows.some(r=>r.total==null)||!['FMD','LSD'].includes(disease)||![outbreak,size].every(Number.isSafeInteger)||outbreak<1||outbreak>farms||size<1||size>1000)return json({error:'농가 수 및 두 축종의 데이터 유무를 확인하세요'},400)
 const cull=Math.round(total*outbreak/farms),doses=total-cull,vials=Math.ceil(doses/size),staff=Math.ceil(total/200),liters=farms*2,budget=staff*150000+liters*5000+doses*2000
 const links=[],mapped=rows.filter(r=>r.lat)
 for(const a of mapped)for(const b of list.filter(b=>b.lat&&!rows.includes(b)&&b.source===a.source)){
 const d=km(a,b)
 if(d<=40)links.push([a.id,b.id,+d.toFixed(1)])
 }
 await sql('INSERT INTO simulation_logs VALUES(?,?,?,?,?,?,CURRENT_TIMESTAMP)',disease,rows.map(r=>r.province+' '+r.city).join(', '),outbreak,cull,doses,vials).run()
 return json({cull,doses,vials,staff,liters,budget,links,weather:mapped.length?await weather(mapped[0]):null})
 }
 const pass=env.ADMIN_PASSWORD||(['localhost','127.0.0.1'].includes(u.hostname)?'ax_123':null)
 if(!pass)return json({error:'ADMIN_PASSWORD 설정 필요'},503)
 if(post&&p==='/admin/login'){
 if((await req.json()).password!==pass)return json({error:'비밀번호 오류'},401)
 return json({token:await token(pass,String(Date.now()+3600000))})
 }
 const auth=req.headers.get('Authorization')?.slice(7)||'',t=auth.split('.')[0]
 if(!(Number(t)>Date.now())||auth!==await token(pass,t))return json({error:'다시 로그인하세요'},401)
 if(!post&&p==='/admin/overview')return json({cattle_stats:await regions(),ingestion_logs:await all('SELECT * FROM ingestion_logs ORDER BY rowid DESC'),simulation_logs:await all('SELECT * FROM simulation_logs ORDER BY rowid DESC')})
 if(!post)throw Error()
 const log=(...a)=>sql('INSERT INTO ingestion_logs VALUES(?,?,?,?,?,?,CURRENT_TIMESTAMP)',...a)
 const cols=' cattle_stats(province,city,lat,lon,hf,h,bf,b,month,source) VALUES '
 if(p==='/admin/reseed'){
 const r=await db.prepare('INSERT OR IGNORE INTO'+cols+seed.join(',')).run()
 await log('SEED','demo',42,r.meta.changes,'OK','누락분 추가').run()
 return json({count:r.meta.changes})
 }
 if(p==='/admin/collect-weather'){
 const hubs=[...new Map((await regions()).filter(r=>r.lat).map(r=>[r.province,r])).values()]
 const data=await Promise.all(hubs.map(weather))
 if(data.length)await db.batch(data.map(w=>log('WEATHER',w.city,1,+!!w.current,w.current?'OK':'FAIL',JSON.stringify(w))))
 return json({count:data.filter(w=>w.current).length})
 }
 if(['/ingest/csv','/ingest/mafra'].includes(p)){
 const kind=p.split('/').pop().toUpperCase()
 let raw=[]
 try{
 let mode
 if(kind==='CSV'){
 const f=await req.formData()
 mode=f.get('mode')||'both'
 raw=csv(await f.get('file').arrayBuffer())
 }else{
 const x=await req.json()
 mode=x.mode
 raw=await grid(x,env)
 }
 const records=normalize(raw,await regions(),mode)
 await db.batch([...records.map(row=>sql('INSERT OR REPLACE INTO'+cols+'(?,?,?,?,?,?,?,?,?,?)',...row,kind)),log(kind,mode||'both',raw.length,records.length,'OK','반영 완료')])
 return json({count:records.length})
 }catch(e){
 const msg=e.message==='HTTPS'?'MAFRA_BASE에 HTTPS 주소 설정 필요':'키, 열 이름, 기준년월 및 중복 시군 확인 필요'
 await log(kind,'-',raw.length,0,'FAIL',msg).run()
 return json({error:msg},400)
 }
 }
 return json({error:'경로 오류'},404)
 }catch{return json({error:'입력값 또는 서비스 연결을 확인하세요'},400)}
}}
