const $=id=>document.getElementById(id)
let token=''
async function api(path,body){
 const res=await fetch('/api/'+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token},body:body instanceof FormData?body:JSON.stringify(body)})
 const data=await res.json()
 if(res.status===401){$('panel').hidden=true;$('login').hidden=false}
 if(!res.ok)throw Error(data.error)
 return data
}
async function action(fn){
 $('msg').textContent='처리 중…'
 try{
 const result=await fn()
 const data=await api('admin/overview')
 $('login').hidden=true;$('panel').hidden=false
 $('msg').textContent=result?.count!=null?result.count+'건 반영':'로그인 완료 · 시각은 UTC 기준'
 $('tables').replaceChildren()
 for(const [k,title] of Object.entries({ingestion_logs:'수집 이력',simulation_logs:'시뮬레이션 이력',cattle_stats:'시군 데이터'})){
 const h=document.createElement('h2'),box=document.createElement('div'),table=document.createElement('table')
 h.textContent=title+' · '+data[k].length;box.className='scroll'
 const rows=data[k]
 if(rows.length)for(const [i,row] of [Object.keys(rows[0]),...rows.map(Object.values)].entries()){
 const tr=table.insertRow()
 for(const v of row){const c=document.createElement(i?'td':'th');c.textContent=v??'—';tr.append(c)}
 }
 box.append(table);$('tables').append(h,box)
 }
 }catch(e){$('msg').textContent=e.message}
}
$('gate').onsubmit=e=>{e.preventDefault();action(async()=>{token=(await api('admin/login',{password:$('pass').value})).token;$('pass').value=''})}
$('logout').onclick=()=>location.reload()
$('seed').onclick=()=>action(()=>api('admin/reseed',{}))
$('weather').onclick=()=>action(()=>api('admin/collect-weather',{}))
for(const id of ['csv','mafra']){
 const f=$(id),select=document.createElement('select');select.name='mode'
 for(const [value,name] of Object.entries({both:'한우 + 육우',h:'한우만',b:'육우만'}))select.add(new Option(name,value))
 f.prepend(select)
 f.onsubmit=e=>{
 e.preventDefault()
 if(!confirm('일치하는 시군의 기존 통계를 교체할까요? 같은 기준월의 단일 축종은 병합됩니다.'))return
 const body=new FormData(f)
 action(()=>api('ingest/'+id,id==='csv'?body:Object.fromEntries(body)))
 f.reset()
 }
}
