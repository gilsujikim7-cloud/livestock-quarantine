import {parse} from 'csv-parse/sync'
export function csv(bytes){
 let s
 try{s=new TextDecoder('utf-8',{fatal:true}).decode(bytes)}
 catch{s=new TextDecoder('euc-kr',{fatal:true}).decode(bytes)}
 return parse(s,{columns:true,trim:true,skip_empty_lines:true,bom:true})
}
export async function grid(input,env){
 const id=input.grid,key=input.key||env.MAFRA_API_KEY
 if(!key||!/^Grid_\d+_\d+$/.test(id))throw Error()
 const base=env.MAFRA_BASE
 if(!base?.startsWith('https://'))throw Error('HTTPS')
 let rows=[]
 for(let i=1;i<=20000;i+=500){
 const res=await fetch(base+'/'+encodeURIComponent(key)+'/json/'+id+'/'+i+'/'+(i+499),{redirect:'error',signal:AbortSignal.timeout(10000)})
 const data=(await res.json())[id]
 if(!Array.isArray(data.row)||!Number.isInteger(+data.totalCnt))throw Error()
 rows.push(...data.row)
 if(rows.length===+data.totalCnt)return rows
 if(data.row.length!==500)throw Error()
 }
 throw Error()
}
const provinces='경기도 강원특별자치도 충청북도 충청남도 전북특별자치도 전라남도 경상북도 경상남도 제주특별자치도'.split(' ')
export function normalize(rows,old,mode='both'){
 const seen=new Set()
 if(!rows.length||rows.length>20000||!['both','h','b'].includes(mode))throw Error()
 return rows.map(row=>{
 const obj=Object.fromEntries(Object.entries(row).map(([k,v])=>[k.replace(/\s|\(농가\)|\(두\)|\(호\)/g,'').toUpperCase(),String(v??'').trim()]))
 const get=(...keys)=>keys.map(k=>obj[k.toUpperCase()]).find(Boolean)
 let p=get('시도','시도명','SIDO','CTPV_NM','SIDO_NM')
 const city=get('시군','시군명','시군구','시군구명','SIGUN','SIGUN_NM','SGG_NM','SIGUNGU_NM')
 const month=get('기준년월','기준연월','기준월','STD_YM','BASE_YM')?.replace(/[./-]/g,'')
 p=['경기','강원','충북','충남','전북','전남','경북','경남','제주'][provinces.indexOf(p)]||({'강원도':'강원','전라북도':'전북'}[p])||p
 if(!/^[가-힣]{2,10}$/.test(p||'')||!/^[가-힣 ]{2,16}$/.test(city||'')||!/^\d{4}(0[1-9]|1[012])$/.test(month)||seen.has(p+city))throw Error()
 seen.add(p+city)
 const prev=old.find(r=>r.province===p&&r.city===city)
 const ym=month.slice(0,4)+'-'+month.slice(4)
 const keep=prev?.month===ym&&prev.source!=='SEED'?prev:{}
 function num(...keys){
 const v=get(...keys)?.replaceAll(',','')
 if(!/^\d{1,8}$/.test(v))throw Error()
 return +v
 }
 const pair=(code,k)=>mode===code||mode==='both'?
 [num(k+'농가수',k+'농가',code+'F',...(mode==='both'?[]:['농가수','FARM_CNT'])),num(k+'두수',k+'사육두수',code,...(mode==='both'?[]:['두수','사육두수','HEAD_CNT']))]:
 [keep[code+'f']??null,keep[code]??null]
 const lat=Number(get('위도','LAT')||prev?.lat),lon=Number(get('경도','LON')||prev?.lon)
 const ok=lat>=33&&lat<=39&&lon>=124&&lon<=132
 return [p,city,ok?lat:null,ok?lon:null,...pair('h','한우'),...pair('b','육우'),ym]
 })
}

