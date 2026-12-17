import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import {csv,normalize,grid} from '../src/data.js'
import worker,{km} from '../src/index.js'
const db=new DatabaseSync(':memory:')
for(const f of ['schema','seed','seed'])db.exec(readFileSync(f+'.sql','utf8'))
const DB={
 prepare(s){
 const stmt=db.prepare(s)
 const bind=(...args)=>({run:()=>({meta:stmt.run(...args)}),all:()=>({results:stmt.all(...args)})})
 return {...bind(),bind}
 },
 batch:items=>items.map(i=>i.run())
}
const call=(path,body,token)=>worker.fetch(new Request('http://localhost/api/'+path,{method:body?'POST':'GET',body,headers:{Authorization:'Bearer '+token}}),{DB})
test('seed idempotency, region lookup and distances',async()=>{
 const list=await (await call('regions')).json()
 assert.equal(list.length,42)
 assert.ok(Math.abs(km(list.find(r=>r.id===1),list.find(r=>r.id===2))-31.8)<0.1)
 assert.equal((await (await call('regions?q=안성')).json()).length,1)
})
test('CSV decoding and duplicate rejection',()=>{
 assert.equal(csv(Uint8Array.from([97,10,176,161]))[0].a,'가')
 const r={시도:'경기도',시군:'안성시',기준년월:'202601',농가수:2,두수:100}
 assert.throws(()=>normalize([r,r],[],'h'))
 assert.equal(normalize([r],[],'h')[0][6],null)
})
test('admin auth, CSV upload and calculation',async()=>{
 assert.equal((await call('admin/overview')).status,401)
 const {token}=await (await call('admin/login',JSON.stringify({password:'ax_123'}))).json()
 const f=new FormData()
 f.set('file',new Blob(['시도,시군,기준년월,한우농가수,한우두수,육우농가수,육우두수\n경기,가평군,202601,10,110,2,10']),'sample.csv')
 assert.equal((await (await call('ingest/csv',f,token)).json()).count,1)
 const [r]=await (await call('regions?q=가평')).json()
 const result=await (await call('calculate',JSON.stringify({ids:[r.id],outbreak:1,disease:'LSD',size:12}))).json()
 assert.deepEqual([result.cull,result.doses,result.vials],[10,110,10])
})
test('Grid pagination using fixture',async t=>{
 const id='Grid_123_1'
 t.mock.method(globalThis,'fetch',async url=>Response.json({[id]:{totalCnt:501,row:Array(url.endsWith('/500')?500:1).fill({})}}))
 assert.equal((await grid({grid:id,key:'test'},{MAFRA_BASE:'https://example.org'})).length,501)
})

