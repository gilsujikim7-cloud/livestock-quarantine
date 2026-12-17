const $=id=>document.getElementById(id),fmt=n=>n.toLocaleString('ko-KR')
let data=[],rows=[],chosen=new Set(),map,group,links=[],version=0
const by=id=>data.find(r=>r.id===id),xy=r=>[r.lat,r.lon]
if(window.L){
 $('map').textContent=''
 map=L.map('map').setView([36.2,127.6],7)
 L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',maxZoom:18}).addTo(map)
 group=L.layerGroup().addTo(map)
}else $('map').textContent='지도 연결 실패 · 아래 목록에서 선택하세요'
function draw(){
 if(!map)return
 group.clearLayers()
 const shown=rows.filter(r=>r.lat),mode=$('layer').selectedIndex
 if(mode!==2&&L.heatLayer&&shown.length)L.heatLayer(shown.map(r=>[...xy(r),r.total/60000]),{radius:29,maxZoom:8}).addTo(group)
 for(const r of shown){
 const selected=chosen.has(r.id)
 if(selected)for(const radius of [3000,10000])L.circle(xy(r),{radius,color:'#0071e3',weight:1,fillOpacity:.12}).addTo(group)
 if(mode!==1)L.circleMarker(xy(r),{radius:selected?9:6,color:'white',fillColor:selected?'#ff6a25':'#0071e3',fillOpacity:1,weight:2}).bindTooltip(r.city+' · '+fmt(r.total)+'두').on('click',()=>toggle(r.id)).addTo(group)
 }
 for(const [a,b] of links)L.polyline([xy(by(a)),xy(by(b))],{dashArray:'5 6',weight:2}).addTo(group)
}
function toggle(id){
 chosen.has(id)?chosen.delete(id):chosen.add(id)
 render()
}
function invalidate(){
 version++;links=[];$('result').hidden=true
}
function render(){
 invalidate()
 $('cities').replaceChildren()
 $('chips').textContent=chosen.size?'':'지도나 목록에서 시군을 선택하세요'
 for(const r of rows){
 const b=document.createElement('button')
 b.textContent=r.city;b.title=r.province+' · '+r.month+' · '+fmt(r.total)+'두';b.onclick=()=>toggle(r.id)
 $('cities').append(b)
 if(chosen.has(r.id)){
 b.className='active'
 const chip=b.cloneNode(true);chip.textContent+=' ×';chip.onclick=b.onclick;$('chips').append(chip)
 }
 }
 draw()
}
function filter(){
 const demo=$('source').value==='demo'
 const pool=data.filter(r=>(r.source==='SEED')===demo&&(!$('prov').value||r.province===$('prov').value)&&r.city.includes($('search').value.trim()))
 rows=pool.filter(r=>r.total!=null)
 chosen=new Set(rows.filter(r=>chosen.has(r.id)).map(r=>r.id))
 const sum=k=>rows.reduce((s,r)=>s+r[k],0),total=sum('total')
 $('count').textContent=rows.length+'개 시군 · '+fmt(total)+'두'
 $('status').textContent=(demo?'임의 생성 수치 · ':'수집 자료 · ')+(pool.length-rows.length)+'곳 합계 미완성 · 좌표 없는 '+rows.filter(r=>!r.lat).length+'곳 지도 제외 · 원은 시군 중심 3 / 10 km'
 const totals={}
 for(const r of rows){
 const v=totals[r.province]??={city:r.province,h:0,b:0,total:0}
 for(const k of ['h','b','total'])v[k]+=r[k]
 }
 function chart(id,title,list){
 list.sort((a,b)=>b.total-a.total)
 const scale=100/(list[0]?.total||1)
 $(id).innerHTML='<h2>'+title+'</h2>'+list.slice(0,id==='top'?8:list.length).map(r=>'<div class="line"><span>'+r.city+'</span>'+fmt(r.total)+'</div><div class="bar"><i style="width:'+r.h*scale+'%"></i><i style="width:'+r.b*scale+'%"></i></div>').join('')
 }
 chart('stack','시도별 사육 두수',Object.values(totals));chart('top','사육 두수 TOP 8',[...rows])
 const pct=(100*sum('h')/(total||1)).toFixed(1)
 $('donut').innerHTML='<h2>축종 비중</h2><div class="ring" style="background:conic-gradient(#0071e3 '+pct+'%, #39c4aa 0)"><b>'+ (total?pct+'%':'—')+'</b></div><div style="color:#0071e3">● 한우　'+fmt(sum('h'))+'두</div><div style="color:#087f72">● 육우　'+fmt(sum('b'))+'두</div>'
 render()
}
for(const id of ['prov','search','source'])$(id).oninput=filter
$('layer').onchange=draw
for(const id of ['outbreak','size','disease'])$(id).oninput=()=>{invalidate();draw()}
for(const [id,n] of [['one',1],['five',5]])$(id).onclick=()=>{$('outbreak').value=n;$('outbreak').dispatchEvent(new Event('input'))}
$('loc').onclick=()=>{
 const error=()=>$('status').textContent='위치 권한과 지도 좌표를 확인하세요.'
 if(!navigator.geolocation)return error()
 navigator.geolocation.getCurrentPosition(({coords:c})=>{
 const distance=r=>(c.latitude-r.lat)**2+((c.longitude-r.lon)*Math.cos(c.latitude*Math.PI/180))**2
 const r=rows.filter(a=>a.lat).sort((a,b)=>distance(a)-distance(b))[0]
 if(!r)return error()
 chosen.add(r.id);render();map?.setView(xy(r),10)
 },error)
}
$('run').onclick=async()=>{
 const target=$('result'),button=$('run')
 const id=++version
 button.disabled=true;button.textContent='계산 중…'
 try{
 if(!chosen.size)throw Error('시군을 선택하세요.')
 const res=await fetch('/api/calculate',{method:'POST',body:JSON.stringify({ids:[...chosen],outbreak:+$('outbreak').value,size:+$('size').value,disease:$('disease').value})})
 const v=await res.json()
 if(id!==version)return
 if(!res.ok)throw Error(v.error)
 links=v.links;draw()
 const w=v.weather,d=w?.daily
 target.innerHTML='<h2>모의 산정 결과</h2><div class="metrics">'+Object.entries({cull:'살처분 가정 · 두',doses:'백신 · 도즈',vials:'바이알 · 개',staff:'인력 · 명',liters:'소독약 · L',budget:'예산 · 원'}).map(([k,label])=>'<div>'+label+'<b>'+fmt(v[k])+'</b></div>').join('')+'</div>40 km 이내 동일 출처 시군　'+(links.map(([a,b,k])=>by(a).city+' → '+by(b).city+' '+k+' km').join(', ')||'없음')
 const report=document.createElement('p')
 report.textContent=w?w.city+' 기상　'+(w.current?.temperature_2m??'—')+'°C · 풍속 '+(w.current?.wind_speed_10m??'—')+' km/h · PM10 / PM2.5 '+(w.air?.pm10??'—')+' / '+(w.air?.pm2_5??'—')+' μg/m³　'+(d?d.time.map((t,i)=>t.slice(5)+' 최고 '+d.temperature_2m_max[i]+'°C 강수 '+d.precipitation_sum[i]+'mm').join(' | '):'예보 미수신'):'좌표 없음'
 target.append(report)
 }catch(e){if(id===version)target.textContent=e.message}
 finally{button.disabled=false;button.textContent='소요량 계산하기 →';if(id===version){target.hidden=false;target.scrollIntoView({block:'center'})}}
}
fetch('/api/regions').then(r=>r.json()).then(list=>{
 data=list;$('prov').add(new Option('전국',''))
 for(const p of new Set(data.map(r=>r.province)))$('prov').add(new Option(p,p))
 if(data.some(r=>r.source!=='SEED'))$('source').value='real'
 filter()
}).catch(()=>$('status').textContent='D1 초기화 및 서버 연결을 확인하세요.')
fetch('/api/news').then(r=>r.json()).then(items=>{
 if(!items.length)throw Error()
 $('news').replaceChildren()
 for(const n of items){const a=document.createElement('a');a.href=n.link;a.textContent=n.title;a.target='_blank';a.rel='noopener';$('news').append(a)}
}).catch(()=>$('news').textContent='뉴스를 불러올 수 없습니다.')
for(const card of document.querySelectorAll('article'))card.onpointermove=e=>{
 const b=card.getBoundingClientRect()
 card.style.setProperty('--x',e.clientX-b.left+'px');card.style.setProperty('--y',e.clientY-b.top+'px')
}
if(!matchMedia('(prefers-reduced-motion:reduce)').matches){
 addEventListener('scroll',()=>document.querySelector('header').style.transform='translateY('+Math.min(scrollY*.08,14)+'px)')
 const io=new IntersectionObserver(entries=>entries.forEach(e=>{if(e.isIntersecting){e.target.style.animationPlayState='running';io.unobserve(e.target)}}))
 document.querySelectorAll('article').forEach(c=>{c.style.animationPlayState='paused';io.observe(c)})
}
