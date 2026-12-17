import * as pdfjs from 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.mjs';
pdfjs.GlobalWorkerOptions.workerSrc='https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.mjs';
const $=id=>document.getElementById(id), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const db=await new Promise((ok,no)=>{let r=indexedDB.open('answer-exe',1);r.onupgradeneeded=()=>{r.result.createObjectStore('docs',{keyPath:'id'});r.result.createObjectStore('settings')};r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
function store(name,mode,fn){return new Promise((ok,no)=>{let t=db.transaction(name,mode),r=fn(t.objectStore(name));t.oncomplete=()=>ok(r.result);t.onerror=()=>no(t.error);t.onabort=()=>no(t.error)})}
let saved=()=>{};
const save=async (d,localOnly=false)=>{if(!localOnly)delete d.freshScan;d.updated=Date.now();let copy={...d};if(copy.pdfBytes){delete copy.blob;}await store('docs','readwrite',s=>s.put(copy));if(!localOnly)saved(d.hash)}, all=()=>store('docs','readonly',s=>s.getAll());
let docs=await all(), history=await store('settings','readonly',s=>s.get('history'))||[], current=null,pdf=null,pg=1,zoom=1,dual=false,requested=[],filter='全部解答',editing=null,resolveEdit,renderToken=0;
const groups={publisher:['康軒','翰林','南一','其他'],grade:['一上','一下','二上','二下','三上','三下','四上','四下','五上','五下','六上','六下'],subject:['國語','數學','自然','社會','英語','生活','其他'],type:['課堂練習','課本','習作','練習簿','作業簿','評量','考卷','其他']};
const labels={title:'教材名稱',publisher:'出版社',grade:'年級學期',subject:'科目',type:'教材類型',version:'學年度／版本'};
function norm(s){return String(s||'').normalize('NFKC').toLowerCase().replace(/(?:單[\s_.-]*元|測[\s_.-]*驗|練[\s_.-]*習)[\s_.-]*卷/g,'考卷').replace(/課[\s_.\-]*堂[\s_.\-]*練[\s_.\-]*習/g,'課堂練習').replace(/([一二三四五六123456])年級[第]?(上|下)學期/g,'$1$2').replace(/(^|\D)([1-6])([上下])/g,(_,prefix,n,t)=>prefix+'一二三四五六'[n-1]+t).replace(/國習|數習|國作|數作|自習/g,x=>({國習:'國語習作',數習:'數學習作',國作:'國語作業簿',數作:'數學作業簿',自習:'自然習作'})[x]).replace(/數練/g,'數學練習簿').replace(/數學練習(?!簿|卷)/g,'數學練習簿').replace(/英文/g,'英語').replace(/國文/g,'國語')}
function parse(s){s=norm(s);let m=s.match(/(?:p\s*|第\s*)(\d+)\s*(?:[-~～至–]\s*(\d+))?\s*頁?|(?:^|\s)(\d+)\s*(?:[-~～至–]\s*(\d+))?\s*頁?(?=\s|$)/), pages=[];if(m){let a=+(m[1]||m[3]),b=+(m[2]||m[4]||a);if(a>0&&b>=a&&b-a<500){pages=Array.from({length:b-a+1},(_,i)=>a+i);s=s.slice(0,m.index)+' '+s.slice(m.index+m[0].length)}}return {s,pages}}
function match(d,q){d=catalog(d);let {s,pages}=parse(q),rest=s,score=0,exact=true;for(let [k,vals] of Object.entries(groups)){let v=vals.filter(x=>x!=='其他').find(x=>rest.includes(x));if(v){rest=rest.replace(v,'');if(d[k]===v)score+=5;else exact=false}}let hay=norm((d.book||'')+' '+Object.values(labels).map((_,i)=>d[Object.keys(labels)[i]]).join(' ')+' '+d.name+' '+Object.values(d.marks||{}).join(' '));for(let w of rest.trim().split(/\s+/).filter(Boolean)){if(hay.includes(w))score+=2;else exact=false}let hits=[...new Set(pages.flatMap(p=>Object.entries(d.map||{}).filter(([k,v])=>v.includes(p)).map(([k])=>+k)))].sort((a,b)=>a-b);if(pages.length){if(!pages.every(p=>Object.values(d.map||{}).some(v=>v.includes(p))))exact=false;score+=hits.length}return {d,exact,score,hits,pages}}
const facets=new Map();
const ribbons=[
 ['publisher','出版社',groups.publisher],
 ['grade','年級',[...'一二三四五六']],
 ['term','學期',['上','下']],
 ['subject','科目',groups.subject],
 ['type','類型',groups.type]
];
function accepts(doc){
 if(filter==='我的收藏'&&!doc.favorite)return false;
 if(filter==='最近開啟'&&!doc.opened)return false;
 const d=catalog(doc);
 return [...facets].every(([k,v])=>k==='grade'?d.grade?.startsWith(v):k==='term'?d.grade?.endsWith(v):d[k]===v);
}
function buildFilters(){
 for(const [key,label,options] of ribbons){
  const line=document.createElement('div');
  line.className='line '+key;
  line.innerHTML='<b>'+label+'</b><div class="track" role="group" aria-label="'+label+'"></div>';
  const track=line.lastElementChild;
  if(key==='grade')track.innerHTML='<i aria-hidden="true"></i>';
  for(const [i,v] of ['',...options].entries()){
   const b=document.createElement('button');
   b.dataset.value=v;
   const name=!i?'全部':key==='grade'?v+'年級':key==='term'?v+'學期':v;
   b.setAttribute('aria-label',name);
   b.innerHTML='<span>'+(key==='grade'?(i?'0'+i:'ALL'):name)+'</span>';
   b.onclick=()=>{
    if(v)facets.set(key,v);else facets.delete(key);
    if(filter==='搜尋紀錄')filter='全部解答';
    showList();
    revealButton(b,true);
   };
   track.append(b);
  }
  $('folders').append(line);
 }
}
function revealButton(b,smooth){
 const track=b.parentElement;
 const r=b.getBoundingClientRect(),t=track.getBoundingClientRect();
 const dx=r.left<t.left?r.left-t.left:r.right>t.right?r.right-t.right:0;
 if(dx)track.scrollBy({left:dx,behavior:smooth&&!matchMedia('(prefers-reduced-motion: reduce)').matches?'smooth':'auto'});
}
function folders(){
 for(const [k] of ribbons){
  const track=document.querySelector('.'+k+' .track');
  for(const b of track.querySelectorAll('button')){
   const on=b.dataset.value===(facets.get(k)||'');
   b.setAttribute('aria-pressed',on);
   if(on&&k==='grade')track.firstChild.style.transform='translateX('+b.offsetLeft+'px)';
  }
 }
 $('favorites').setAttribute('aria-pressed',filter==='我的收藏');
 $('clear').hidden=!$('q').value;
 $('reset').disabled=!facets.size&&!$('q').value&&filter==='全部解答';
}
function setView(view){
 filter=view;facets.clear();$('q').value='';showList();
 for(const track of document.querySelectorAll('.track'))track.scrollLeft=0;
}
$('reset').onclick=()=>setView('全部解答');
$('favorites').onclick=()=>{filter=filter==='我的收藏'?'全部解答':'我的收藏';showList()};
$('clear').onclick=()=>{$('q').value='';showList();$('q').focus()};
$('more').onclick=e=>{
 const b=e.target.closest('button');if(!b)return;
 $('more').open=false;if(b.dataset.view)setView(b.dataset.view);
};
document.addEventListener('pointerdown',e=>{if(!$('more').contains(e.target))$('more').open=false});
document.addEventListener('keydown',e=>{if(e.key==='Escape')$('more').open=false});
function alignRibbons(){
 if(document.body.classList.contains('reading'))return;
 folders();
 for(const b of document.querySelectorAll('.track [aria-pressed=true]'))revealButton(b,false);
}
window.addEventListener('resize',alignRibbons);
function displayTitle(d){
 const custom=d.title&&d.title!==d.name?.replace(/\.pdf$/i,'')&&d.title!==d.name;
 if(custom)return d.title;
 const name=[d.subject,d.book||d.type].filter(Boolean).join(' ');
 return name&& (d.type||d.book)?name:d.title||d.name||'未命名教材';
}
function item({d,exact,hits,pages}){
 const title=displayTitle(d);
 const grade=(d.grade||'').replace(/^([一二三四五六])([上下])$/,'$1年級$2學期');
 const meta=[d.publisher,grade,d.subject&&!title.includes(d.subject)?d.subject:'',d.type&&!title.includes(d.type)?d.type:'',d.version,filter==='資料管理'?d.name:''].filter(Boolean);
 const matched=pages.filter(p=>Object.values(d.map||{}).some(v=>v.includes(p)));
 const info=!d.count?'首次開啟建立索引':pages.length?(hits.length?'教材 '+matched.join('、')+' 頁'+(exact?'':' · 部分符合'):'缺少頁碼對照'):
  !exact?'相近結果':(d.last?'上次第 '+d.last+' 頁 · ':'')+(Object.keys(d.map||{}).length?'已索引':'待索引');
 return '<article class="item" data-id="'+esc(d.id)+'">'+
 '<button class="swipeRemove" data-delete="'+esc(d.id)+'">刪除</button>'+
 '<div class="name" role="button" tabindex="0"><strong>'+esc(title)+'</strong><span class="sub">'+esc(meta.join('　·　'))+'</span></div>'+
 '<span class="info">'+(!localPDF(d)?'雲端 · ':d.link?'已快取 · ':'')+esc(info)+'</span><div class="ops">'+
 '<button data-star aria-label="'+esc((d.favorite?'取消收藏':'收藏')+title)+'" aria-pressed="'+!!d.favorite+'">'+$('favorites').innerHTML+'</button>'+
 '<button data-actions aria-label="'+esc(title+'的更多操作')+'">'+$('more').querySelector('summary').innerHTML+'</button></div></article>';
}
function showList(search=false){
 hideChoices();renderToken++;$('viewer').style.display='none';
 const back=document.body.classList.contains('reading');
 document.body.classList.remove('reading');
 const q=$('q').value.trim();
 if(q&&filter==='搜尋紀錄')filter='全部解答';
 folders();
 const summary=[...facets].map(([k,v])=>k==='grade'?v+'年級':k==='term'?v+'學期':v);
 if(filter!=='全部解答')summary.unshift(filter);
 if(q)summary.push('「'+q+'」');
 $('scope').textContent=summary.join(' / ')||filter;
 const log=filter==='搜尋紀錄';
 let list=log?[]:docs.filter(accepts).map(d=>match(d,q))
  .filter(x=>!q||x.exact||x.score>0)
  .sort((a,b)=>Number(b.exact)-Number(a.exact)||b.score-a.score||(b.d.opened||0)-(a.d.opened||0));
 if(q&&list.some(x=>x.exact))list=list.filter(x=>x.exact);
 $('count').textContent=log?history.length+' 筆':list.length+' 份';
 const contents=log?history.map((h,i)=>'<p><button data-history="'+i+'">'+esc(h.q)+'</button></p>').join(''):list.map(item).join('');
 $('list').innerHTML=contents||'<div id="empty">'+(log?'尚無搜尋紀錄':docs.length?'沒有符合的教材，試試調整篩選條件。':'尚未收錄教材。點選上方「新增」匯入 PDF，或從更多功能開啟 Google Drive。')+'</div>';
 $('status').textContent=filter==='資料管理'?'資料儲存在此瀏覽器。請定期匯出備份。':'';
 if(!back){
  $('list').classList.remove('enter');void $('list').offsetWidth;$('list').classList.add('enter');
 }else{
  alignRibbons();window.scrollTo(0,returnY);
 }
 const exact=list.filter(x=>x.exact);
 if(search===true&&q&&exact.length===1&&exact[0].pages.length)openDoc(exact[0].d,exact[0].hits);
}
let returnY=0,actionDoc;
$('list').onkeydown=e=>{
 if(e.target.matches('.name')&&['Enter',' '].includes(e.key)){e.preventDefault();e.target.click()}
};
$('dismissActions').onclick=()=>$('actions').close();
$('remove').onclick=()=>{$('actions').close();removeBook(actionDoc.id)};
$('change').onclick=async()=>{$('actions').close();const row=actionDoc.count?actionDoc:await ensureBook(actionDoc);if(row)await editDoc(row);docs=await all();showList()};
$('list').onclick=async e=>{
 const t=e.target.closest('button')||e.target;
 if(t.dataset.history!==undefined){
  $('q').value=history[+t.dataset.history].q;filter='全部解答';facets.clear();showList(true);alignRibbons();return;
 }
 const d=docs.find(doc=>doc.id===t.closest('.item')?.dataset.id);if(!d)return;
 if(t.dataset.delete)return removeBook(d.id);
 if(t.hasAttribute('data-star')){
  d.favorite=!d.favorite;
  try{await save(d);showList()}catch(err){d.favorite=!d.favorite;alert(err.message)}return;
 }
 if(t.hasAttribute('data-actions')){
  actionDoc=d;$('evict').hidden=!d.link||!localPDF(d);$('actionName').textContent=d.name||d.title;$('actions').showModal();return;
 }
 const m=match(d,$('q').value);
 if(d.count&&m.pages.length&&!m.hits.length&&!confirm('尚無指定教材頁碼的對照。是否開啟 PDF 查看並設定頁碼？'))return;
 record($('q').value.trim());openDoc(d,m.hits);
};
async function record(q){if(!q)return;history=[{q},...history.filter(h=>h.q!==q)].slice(0,50);await store('settings','readwrite',s=>s.put(history,'history'));}
document.querySelector('.search').onsubmit=e=>{e.preventDefault();if(filter==='搜尋紀錄')filter='全部解答';folders();record($('q').value.trim());showList(true)};
function verifiedMap(d){if(d.hash!=='c423a43f4d3ef9221938992c93989399eea93cf69c88c5ad8133d337ff6f5835'||d.count!==39||Object.keys(d.map||{}).length)return false;d.map=Object.fromEntries(Array.from({length:39},(_,i)=>[i+1,[i+2]]));return true}
for(const d of docs){try{let changed=verifiedMap(d);if(!d.pdfBytes&&d.blob){d.pdfBytes=await d.blob.arrayBuffer();changed=true}if(changed)await save(d)}catch(e){console.warn('Legacy PDF needs repair',d.id,e)}}
function fileBook(d){
 const name=norm(d.name||'').replace(/\.pdf$/i,'');
 if(name.includes('課堂練習'))return '課堂練習';
 // Keep short distinctive names when no standard workbook category fits.
 if(d.type&&d.type!=='其他')return '';
 let core=name.replace(/\d{2,4}(?:學年度|學年)?[上下]?/g,'')
   .replace(/教師專用|教師用書|教師版|教師用|教師解答|參考解答|解答版|解答|詳解|答案|國小|上學期|下學期/g,'');
 for(const k of ['publisher','subject','grade'])
   for(const word of groups[k])if(word!=='其他')core=core.replaceAll(word,'');
 core=core.replace(/[\s_.\-()[\]【】「」]+/g,'');
 return /^[\u3400-\u9fff]{2,12}$/.test(core)?core:'';
}
function catalog(d){
 const guess=infer(d.name||'',d.title||'');
 const row={...d};
 for(const k of Object.keys(groups))row[k] ||= guess[k];
 if(norm(row.type)==='考卷'||(!d.typeOverride&&norm(d.name).includes('考卷')))row.type='考卷';
 const book=fileBook(row);
 if(book==='課堂練習'&&!d.typeOverride)row.type=book;
 else if(book&&(!row.type||row.type==='其他'))row.book=book;
 return row;
}
function parts(d){return [d.publisher,d.subject,d.grade,d.book||d.type]}
function infer(name,text){let s=norm(name+' '+text),d={title:name.replace(/\.pdf$/i,'')};for(let [k,vals] of Object.entries(groups))d[k]=vals.find(x=>x!=='其他'&&norm(name).includes(x))||vals.find(x=>x!=='其他'&&s.includes(x))||'';d.version=s.match(/\d{3}學年度/)?.[0]||name.match(/^(\d{3})[上下]/)?.[1]||'';return d}
function pageMap(text){let out=[];for(let m of text.matchAll(/(?:\bp\.?\s*|第\s*)(\d{1,3})(?:\s*[-~～至–]\s*(\d{1,3}))?\s*頁?/gi)){let a=+m[1],b=+(m[2]||a);if(a>0&&b>=a&&b-a<20)for(let i=a;i<=b;i++)out.push(i)}return [...new Set(out)]}
async function upload(files,source=null){let shared=null;const reuse=files.length>1&&confirm('批次上傳：沿用第一份文件的出版社、年級、科目、教材類型及版本？');for(let f of files){try{$('status').textContent='解析 '+f.name;let bytes=await f.arrayBuffer(),hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(x=>x.toString(16).padStart(2,'0')).join('');if(source?.version)await store('settings','readwrite',s=>s.put({version:source.version,hash},source.cacheKey));if(source&&await ignored(hash))return false;if(source){const existing=docs.find(d=>d.hash===hash);if(existing){if(!existing.fromInbox){existing.fromInbox=true;await save(existing,true)}return false}}if(docs.some(d=>d.hash===hash)&&!confirm('可能重複上傳，仍要新增？'))continue;let p=await pdfjs.getDocument({data:new Uint8Array(bytes.slice(0)),isEvalSupported:false}).promise,map={},sample='';for(let i=1;i<=p.numPages;i++){$('status').textContent='解析 '+f.name+' '+i+'/'+p.numPages;let page=await p.getPage(i),t=(await page.getTextContent()).items.map(x=>x.str).join(' ');if(i<=3)sample+=t;let v=pageMap(t);if(v.length)map[i]=v}let d={id:crypto.randomUUID(),name:f.name,pdfBytes:bytes,hash,count:p.numPages,map,...infer(f.name,sample)};verifiedMap(d);await p.destroy();if(source){d.fromInbox=true;d.freshScan=true;await save(d,true);docs.push(d);return true}if(shared)Object.assign(d,shared);if(await editDoc(d)){await store('settings','readwrite',s=>s.delete('removed:'+hash));if(reuse&&!shared)shared=Object.fromEntries(['publisher','grade','subject','type','version'].map(k=>[k,d[k]]));}docs=await all()}catch(e){if(source)throw e;alert('上傳失敗：'+f.name+' '+e.message)}}showList()}
function editDoc(d){editing=d;const shown=catalog(d);$('fields').innerHTML=Object.entries(labels).map(([k,v])=>'<label>'+v+(groups[k]?'<select name="'+k+'"><option value="">待確認</option>'+groups[k].map(x=>'<option '+(shown[k]===x?'selected':'')+'>'+x+'</option>').join('')+'</select>':'<input name="'+k+'" value="'+esc(d[k])+'">')+'</label>').join('');$('mapping').value=Object.entries(d.map||{}).map(([k,v])=>k+':'+v.join(',')).join('\n');$('metaNote').textContent='共 '+d.count+' 張 PDF 頁面。'+(Object.keys(d.map||{}).length?'請確認頁碼對照。':'未辨識印刷頁碼：請查看原始文件第一頁的印刷頁碼，再使用下方快速設定產生索引。');$('modal').showModal();return new Promise(ok=>resolveEdit=ok)}
$('generate').onclick=()=>{let a=+$('pdfStart').value,b=+$('bookStart').value,n=+$('perPage').value;if(a<1||b<1||n<1||n>20)return;let lines=[];for(let i=a;i<=editing.count;i++)lines.push(i+':'+Array.from({length:n},(_,j)=>b+(i-a)*n+j).join(','));$('mapping').value=lines.join('\n')};
$('meta').onsubmit=async e=>{e.preventDefault();try{let map={};for(let line of $('mapping').value.split('\n').filter(x=>x.trim())){let [k,v]=line.split(':');if(!v||+k<1||+k>editing.count||!Number.isInteger(+k))throw Error('頁碼格式錯誤');let nums=[];for(let part of v.split(',')){let m=part.trim().match(/^(\d+)(?:-(\d+))?$/);if(!m||+m[1]<1||+(m[2]||m[1])<+m[1]||+(m[2]||m[1])-+m[1]>500)throw Error('教材頁碼格式錯誤');for(let i=+m[1];i<=+(m[2]||m[1]);i++)nums.push(i)}map[+k]=nums}const values=Object.fromEntries(new FormData(e.target));if(values.type!==catalog(editing).type)editing.typeOverride=true;Object.assign(editing,values,{map});await save(editing);$('modal').close();resolveEdit(true)}catch(e){alert(e.message)}};$('cancel').onclick=()=>{$('modal').close();resolveEdit(false)};$('modal').oncancel=()=>resolveEdit(false);
async function openDoc(d,hits=[]){
 if(!localPDF(d)&&d.link){
  d=await ensureBook(d);if(!d)return;
  hits=match(d,$('q').value).hits;
 }
 returnY=window.scrollY;try{current=await store('docs','readonly',s=>s.get(d.id))||d;d=current;let stage='';let bytes=d.pdfBytes;if(!bytes){if(!d.blob)throw Error('本機資料庫找不到 PDF 原始檔');try{bytes=await d.blob.arrayBuffer()}catch(e){throw Error('本機 PDF 檔案已無法讀取，請使用修復原始檔功能重新選取同一份 PDF（保留分類及索引）。'+e.message)}}if(!bytes.byteLength)throw Error('PDF 原始檔為空');if(pdf){await pdf.destroy().catch(()=>{});pdf=null;}pdf=await pdfjs.getDocument({data:new Uint8Array(bytes.slice(0)),isEvalSupported:false}).promise;d.opened=Date.now();$('rail').hidden=true;requested=hits;pg=hits[0]||d.last||1;zoom=1;$('viewer').style.display='flex';document.body.classList.add('reading');$('docname').textContent=displayTitle(catalog(d));$('fav').textContent=d.favorite?'取消收藏':'收藏';await render()}catch(e){if(confirm('無法讀取 PDF：'+e.message+'\n是否重新選取原始 PDF 修復此文件？分類與頁碼索引將保留。')){let input=document.createElement('input');input.type='file';input.accept='application/pdf,.pdf';input.onchange=async()=>{try{let f=input.files[0];if(!f)return;let bytes=await f.arrayBuffer();let hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(x=>x.toString(16).padStart(2,'0')).join('');if(hash!==d.hash)throw Error('不是原本的 PDF，未修改資料');d.pdfBytes=bytes;delete d.blob;await save(d);docs=await all();await openDoc(d,hits)}catch(err){alert('修復失敗：'+err.message)}};input.click()}}}
async function render(){lastWidth=$('pages').clientWidth;remember();$('leaveFull').textContent=pg+' / '+pdf.numPages+'　退出全螢幕';let token=++renderToken,p=pdf;$('page').value=pg;$('total').textContent='/ '+p.numPages+' ｜ 教材 '+(current.map?.[pg]?.join(', ')||'未索引');$('pages').replaceChildren();let nums=requested.length?requested:dual?[pg,pg+1]:[pg];for(let i of nums.filter(x=>x<=p.numPages)){let page=await p.getPage(i);if(token!==renderToken)return;let base=page.getViewport({scale:1}),width=Math.max(200,$('pages').clientWidth-($('viewer').classList.contains('focusMode')?0:32))/(dual&&nums.length>1?2:1),scale=width/base.width*zoom,v=page.getViewport({scale:Math.min(scale*Math.min(devicePixelRatio,2),Math.sqrt(8000000/(base.width*base.height)),4096/Math.max(base.width,base.height))}),c=document.createElement('canvas');c.width=Math.max(1,Math.floor(v.width));c.height=Math.max(1,Math.floor(v.height));c.style.width=v.width/Math.min(devicePixelRatio,2)+'px';$('pages').append(c);await page.render({canvasContext:c.getContext('2d'),viewport:v}).promise}}
function go(n){if(!pdf)return;requested=[];pg=Math.max(1,Math.min(pdf.numPages,Math.floor(n)||1));render().catch(e=>alert(e.message))}
$('prev').onclick=()=>go(pg-1);$('next').onclick=()=>go(pg+1);$('page').onchange=()=>go(+$('page').value);$('plus').onclick=()=>{zoom=Math.min(3,zoom+.2);render()};$('minus').onclick=()=>{zoom=Math.max(.4,zoom-.2);render()};$('fit').onclick=()=>{zoom=1;render()};$('dual').onclick=()=>{dual=!dual;$('dual').textContent=dual?'單頁':'雙頁';render()};$('back').onclick=()=>{Object.assign(docs.find(d=>d.id===current.id),current);showList()};$('fav').onclick=async()=>{current.favorite=!current.favorite;await save(current);$('fav').textContent=current.favorite?'取消收藏':'收藏'};$('edit').onclick=async()=>{await editDoc(current);$('docname').textContent=displayTitle(catalog(current));outline();render()};
$('quickUpload').onclick=()=>$('files').click();$('files').onchange=e=>{upload([...e.target.files]);e.target.value=''};document.ondragover=e=>e.preventDefault();document.ondrop=e=>{e.preventDefault();upload([...e.dataTransfer.files].filter(f=>/\.pdf$/i.test(f.name)))};
$('backup').onclick=async()=>{try{let data=[];const rows=await all();const n=rows.filter(d=>!localPDF(d)).length;
 if(n&&!confirm('完整備份需要下載 '+n+' 份雲端 PDF，可能耗用大量流量和記憶體。要繼續嗎？'))return;
 for(let d of rows){
 if(!localPDF(d)){
  const {bytes,hash}=await fetchPDF(d);
  d={...d,pdfBytes:bytes,hash};
  if(!d.count)await buildIndex(d,bytes);
 }
 let {blob,pdfBytes,link,freshScan,...meta}=d;data.push({...meta,bytes:Array.from(new Uint8Array((d.pdfBytes||await blob.arrayBuffer())))})}let url=URL.createObjectURL(new Blob([JSON.stringify({version:1,docs:data,history})],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='answer-exe-backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}catch(e){alert(e.message)}};
$('restore').onclick=()=>$('restoreFile').click();$('restoreFile').onchange=async e=>{try{let b=JSON.parse(await e.target.files[0].text());if(b.version!==1||!Array.isArray(b.docs))throw Error('備份格式錯誤');if(!confirm('合併備份資料？相同文件 ID 將更新。'))return;for(let d of b.docs){let {bytes,...meta}=d;if(!Array.isArray(bytes)||!meta.id)throw Error('文件格式錯誤');await save({...meta,pdfBytes:new Uint8Array(bytes).buffer})}if(Array.isArray(b.history)){history=[...b.history,...history].filter((h,i,a)=>h&&typeof h.q==='string'&&a.findIndex(x=>x.q===h.q)===i).slice(0,50);await store('settings','readwrite',s=>s.put(history,'history'));}docs=await all();showList()}catch(e){alert('還原失敗：'+e.message)}};
buildFilters();initChoices();showList();

let pinch=null;function distance(t){return Math.hypot(t[0].clientX-t[1].clientX,t[0].clientY-t[1].clientY)}$('pages').addEventListener('touchstart',e=>{if(e.touches.length===2)pinch={start:distance(e.touches),zoom}},{passive:true});$('pages').addEventListener('touchmove',e=>{if(pinch&&e.touches.length===2){e.preventDefault();pinch.target=Math.max(.4,Math.min(3,pinch.zoom*distance(e.touches)/pinch.start));}},{passive:false});$('pages').addEventListener('touchend',e=>{if(pinch&&e.touches.length<2){if(pinch.target){zoom=pinch.target;render().catch(e=>alert(e.message))}pinch=null}});

function remember(){
 $('book').value=current.map?.[pg]?.[0]||'';
 $('mark').textContent=current.marks?.[pg]?'編輯書籤':'新增書籤';
 if(current.last!==pg||current.savedOpen!==current.opened){
   current.progressAt=Date.now();current.last=pg;current.savedOpen=current.opened;
   save(current).catch(e=>alert('閱讀位置儲存失敗 '+e.message));
 }
 for(const b of $('entries').children)b.classList.toggle('selected',+b.dataset.p===pg);
}
$('jump').onsubmit=e=>{
 e.preventDefault();
 const n=+$('book').value;
 const hit=Object.keys(current.map||{}).find(k=>current.map[k].includes(n));
 if(hit)go(+hit);
 else alert('尚未對照教材第 '+n+' 頁。請在「編輯頁碼與資料」設定對照。');
};
$('mark').onclick=async()=>{
 const d=current,n=pg,old=d.marks?.[n];
 const title=prompt('書籤名稱（清空可刪除）',old||'PDF '+n);
 if(title===null)return;
 d.marks={...d.marks};
 if(title.trim())d.marks[n]=title.trim().slice(0,100);
 else delete d.marks[n];
 try{await save(d);remember();outline()}catch(e){alert(e.message)}
};
let observer;
function outline(){
 observer?.disconnect();
 if($('rail').hidden)return;
 const doc=pdf;
 $('marks').innerHTML=Object.entries(current.marks||{}).map(([n,t])=>'<button data-p="'+Number(n)+'">'+esc(t)+' · '+Number(n)+'</button>').join('')||'<p>點選「新增書籤」標記本頁</p>';
 $('entries').replaceChildren();
 observer=new IntersectionObserver(items=>{
   for(const item of items)if(item.isIntersecting){
     const b=item.target;observer.unobserve(b);
     doc.getPage(+b.dataset.p).then(page=>{
       if(!b.isConnected||pdf!==doc)return;
       const c=document.createElement('canvas'),v=page.getViewport({scale:180/page.getViewport({scale:1}).width});
       c.width=v.width;c.height=v.height;b.prepend(c);
       return page.render({canvasContext:c.getContext('2d'),viewport:v}).promise;
     }).catch(console.warn);
   }
 },{root:$('rail')});
 for(let n=1;n<=doc.numPages;n++){
   let b=document.createElement('button');b.dataset.p=n;
   b.textContent='PDF '+n+' · '+(current.map?.[n]?.join('、')||'未索引');
   $('entries').append(b);observer.observe(b);
 }
 remember();
 $('entries').children[pg-1]?.scrollIntoView({block:'nearest'});
}
$('toc').onclick=$('closeRail').onclick=()=>{
 $('rail').hidden=!$('rail').hidden;outline();render();
};
$('rail').addEventListener('click',e=>{
 const n=e.target.closest('[data-p]')?.dataset.p;
 if(n){if(innerWidth<=700)$('rail').hidden=true;go(+n)}
});

let token='',expires=0,account='',activeFolder='',busy=false,expiryTimer,autoTimer;
const dirty=new Set();
const driveUrl='https://www.googleapis.com/drive/v3/files';
const driveScope='https://www.googleapis.com/auth/drive.file';
const notice=s=>$('notice').textContent=s;
const setting=k=>store('settings','readonly',s=>s.get(k));
const putSetting=(k,v)=>store('settings','readwrite',s=>s.put(v,k));
const stampKey=()=> 'answer.last.'+(account||localStorage.getItem('answer.lastAccount')||'');
function status(label){
 $('connection').textContent='Google Drive · '+(label||(!account?'未連線':dirty.size?'待同步':'已連線'));
 const stamp=Math.max(Number(localStorage.getItem(stampKey())),Number(localStorage.getItem('answer.saved.'+(account||localStorage.getItem('answer.lastAccount')||''))));
 $('lastSync').textContent=stamp?'上次同步 '+new Date(stamp).toLocaleString('zh-TW',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}):'尚未同步';
 $('sync').disabled=$('pick').disabled=$('disconnect').disabled=!account||busy;
 $('connect').disabled=busy||!!account||!window.google?.accounts;
 for(const key of ['client','inbox','autoScan'])$(key).disabled=busy||!!account;
}
function session(){
 clearTimeout(expiryTimer);clearTimeout(autoTimer);
 token=account=activeFolder='';expires=0;dirty.clear();
 $('account').textContent='';notice('尚未連線');status();
}
function queueSync(hash){
 if(!account||!validHash(hash))return;
 dirty.add(hash);
 clearTimeout(autoTimer);
 if(!busy)status();
 autoTimer=setTimeout(()=>runSync(false),1600);
}
function script(src){
 return new Promise((ok,no)=>{
  const s=document.createElement('script');s.src=src;s.onload=ok;
  s.onerror=()=>no(Error('無法載入 Google 服務'));document.head.append(s);
 });
}
$('client').value=localStorage.getItem('answer.client')||'314128853911-9iqm01u1ibjo5rb8kldbi3l0qml6dmi4.apps.googleusercontent.com';
$('apiKey').value=sessionStorage.getItem('answer.key')||'';
$('cloud').onclick=async()=>{
 $('drive').showModal();$('settings').open=false;
 try{
  if(!window.google?.accounts)await script('https://accounts.google.com/gsi/client');
  $('connect').disabled=busy||!!account;
 }catch(e){notice(e.message)}
};
$('dismiss').onclick=()=>$('drive').close();
$('disconnect').onclick=()=>{
 if(token)google.accounts.oauth2.revoke(token,()=>{});
 session();sessionStorage.removeItem('answer.key');$('apiKey').value='';
};
$('connect').onclick=()=>{
 const id=$('client').value.trim();
 if(!/^\d+-[\w-]+\.apps\.googleusercontent\.com$/.test(id))return notice('請先設定網頁 OAuth 用戶端 ID');
 const folder=$('autoScan').checked?folderId($('inbox').value):'';
 if($('autoScan').checked&&!folder)return notice('請填入有效的 Google Drive 資料夾連結或 ID');
 localStorage.setItem('answer.client',id);sessionStorage.setItem('answer.key',$('apiKey').value.trim());
 $('connect').disabled=true;
 google.accounts.oauth2.initTokenClient({
  client_id:id,scope:driveScope+(folder?' '+readScope:''),include_granted_scopes:false,
  callback:async r=>{
   try{
    if(r.error)throw Error(r.error);
    const scopes=r.scope?.split(' ')||[];
    if(!scopes.includes(driveScope)||(folder&&!scopes.includes(readScope)))throw Error('未取得所需授權，未同步');
    token=r.access_token;expires=Date.now()+Number(r.expires_in)*1000;
    const {user}=await (await api('https://www.googleapis.com/drive/v3/about?fields=user(permissionId,emailAddress,displayName)')).json();
    if(!user?.permissionId)throw Error('無法確認 Google Drive 帳號');
    const key=id+'.'+user.permissionId;
    const name=user.emailAddress||user.displayName||'所選 Google 帳號';
    if(localStorage.getItem('answer.lastAccount')!==key&&!confirm('確認將本機全部教材和閱讀資料同步到 '+name+'？請確認手機和平板使用相同帳號。'))throw Error('已取消同步');
    account=key;activeFolder=folder;
    $('account').textContent=name;
    localStorage.setItem('answer.lastAccount',key);
    localStorage.setItem('answer.inbox',folderId($('inbox').value));
    localStorage.setItem('answer.scan',folder?'yes':'no');
    expiryTimer=setTimeout(()=>{session();status('請重新登入');notice('授權已到期，登入後將重新同步')},Math.max(0,expires-Date.now()));
    status();await runSync(true);
   }catch(e){session();notice(e.message)}
  },
  error_callback:()=>{status();notice('登入取消或彈出視窗被阻擋')}
 }).requestAccessToken({prompt:'select_account'});
};
status();
async function api(url,options={}){
 if(!token||Date.now()>=expires){session();throw Error('請重新登入')}
 const res=await fetch(url,{...options,headers:{Authorization:'Bearer '+token,...options.headers}});
 if(res.status===401){session();throw Error('請重新登入')}
 if(!res.ok)throw Error('Drive '+res.status+'，請檢查登入、授權與剩餘容量');
 return res;
}
const media=id=>api(driveUrl+'/'+encodeURIComponent(id)+'?alt=media');
$('pick').onclick=async()=>{
 try{
  const key=$('apiKey').value.trim();
  if(!key)return notice('請展開設定並填入 Picker API 金鑰');
  if(!window.gapi)await script('https://apis.google.com/js/api.js');
  await new Promise(ok=>gapi.load('picker',ok));
  const p=google.picker;
  const picker=new p.PickerBuilder().setOAuthToken(token).setDeveloperKey(key)
   .setAppId(localStorage.getItem('answer.client').split('-')[0])
   .addView(new p.DocsView().setIncludeFolders(true).setMimeTypes('application/pdf'))
   .enableFeature(p.Feature.MULTISELECT_ENABLED).setCallback(async r=>{
    if(r.action===p.Action.CANCEL)$('drive').showModal();
    if(r.action!==p.Action.PICKED)return;
    try{
     for(const f of r.docs){
      const blob=await (await media(f.id)).blob();
      await upload([new File([blob],f.name,{type:'application/pdf'})]);
     }
    }catch(e){alert(e.message)}
   }).build();
  $('drive').close();picker.setVisible(true);
 }catch(e){notice(e.message)}
};
async function writeDrive(meta,blob,id,etag){
 const boundary='answer'+crypto.randomUUID();
 const body=new Blob(['--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n',JSON.stringify(meta),'\r\n--'+boundary+'\r\nContent-Type: '+blob.type+'\r\n\r\n',blob,'\r\n--'+boundary+'--\r\n'],{type:'multipart/related; boundary='+boundary});
 return (await api('https://www.googleapis.com/upload/drive/v3/files'+(id?'/'+encodeURIComponent(id):'')+'?uploadType=multipart',{method:id?'PATCH':'POST',headers:etag?{'If-Match':etag}:{},body})).json();
}
async function inventory(){
 const files=[];let pageToken='';
 do{
  const params=new URLSearchParams({q:"trashed=false and appProperties has { key='library' and value='answer8' }",fields:'nextPageToken,files(id,name,appProperties)',pageSize:1000});
  if(pageToken)params.set('pageToken',pageToken);
  const page=await (await api(driveUrl+'?'+params)).json();
  files.push(...page.files);pageToken=page.nextPageToken;
 }while(pageToken);
 return files;
}
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function metadata({link,freshScan,pdfBytes,blob,id,fromInbox,savedOpen,...rest}){return rest}
function combine(d,remote,base,manual){
 const local=metadata(d);
 if(!remote)return local;
 const other=metadata(remote);
 if(!base&&d.freshScan&&!d.opened&&!d.favorite&&!d.marks)return other;
 const result={...other};
 function choose(a,b,old,label){
  if(equal(a,b)||equal(a,old))return b;
  if(equal(b,old))return a;
  if(!manual)throw Error('兩端同時修改，請按立即同步確認差異');
  if(confirm(d.name+' · '+label+' 有兩個版本。\n本機 '+JSON.stringify(a??'未設定').slice(0,100)+'\n雲端 '+JSON.stringify(b??'未設定').slice(0,100)+'\n確定使用雲端版本？'))return b;
  if(confirm('改用本機版本？取消將停止同步並保留兩個版本。'))return a;
  throw Error('尚未解決版本差異');
 }
 for(const k of [...Object.keys(labels),'favorite','typeOverride']){
  result[k]=choose(local[k],other[k],base?.[k],labels[k]||k);
 }
 for(const k of ['marks','map']){
  result[k]={};
  for(const page of new Set([...Object.keys(local[k]||{}),...Object.keys(other[k]||{})])){
   const value=choose(local[k]?.[page],other[k]?.[page],base?.[k]?.[page],(k==='marks'?'書籤':'頁碼')+' PDF '+page);
   if(value!==undefined)result[k][page]=value;
  }
 }
 const position=x=>[x?.last,x?.opened,x?.progressAt];
 const newest=equal(position(local),position(base))?other:equal(position(other),position(base))?local:
  (local.progressAt||local.opened||0)>(other.progressAt||other.opened||0)?local:other;
 for(const k of ['last','opened','progressAt'])result[k]=newest[k];
 result.updated=Math.max(local.updated||0,other.updated||0);
 return result;
}
async function syncBooks(manual,batch,files){
 let folder=files.find(f=>f.appProperties.kind==='folder');
 if(!folder)folder=await (await api(driveUrl,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'安親解答資料室',mimeType:'application/vnd.google-apps.folder',appProperties:{library:'answer8',kind:'folder'}})})).json();
 const local=new Map((manual?await all():docs.filter(d=>batch.has(d.hash))).map(d=>[d.hash,d]));
 const hashes=manual?new Set([...local.keys(),...files.map(f=>f.appProperties.hash).filter(Boolean)]):batch;
 let processed=0,missing=0;
 for(const hash of hashes){
  if(await ignored(hash))continue;
  if(!validHash(hash)){if(local.get(hash)?.link){processed++;continue}throw Error('缺少有效 PDF 指紋')}
  let d=local.get(hash);
  if(!manual){
   if(!d)continue;
   d=await store('docs','readonly',s=>s.get(d.id));
   if(!d)continue;
  }
  const find=kind=>files.find(f=>f.appProperties.hash===hash&&f.appProperties.kind===kind);
  let file=find('pdf'),index=find('index');
  const meta=(kind,name)=>({name,parents:[folder.id],appProperties:{library:'answer8',hash,kind}});
  if(d?.link&&d.link.owner!==account&&!localPDF(d)){missing++;continue}
  if(!file&&d&&!d.fromInbox&&localPDF(d))file=await writeDrive(meta('pdf',d.name),new Blob([d.pdfBytes||d.blob],{type:'application/pdf'}));
  if(!d&&!file){missing++;continue}
  if(d&&!localPDF(d)&&!d.fromInbox&&!file){missing++;continue}
  if(!d&&!index)continue;
  const key='base15:'+account+':'+hash;
  const base=await setting(key);
  const response=index?await media(index.id):null;
  const remote=response?await response.json():null;
  if(remote)checkIndex(remote,hash);
  if(d&&!d.count&&!remote){processed++;continue}
  const info=d?.count?combine(d,remote,base,manual):metadata(remote);
  if(d&&!d.count&&d.favorite)info.favorite=true;
  if(!remote||!equal(info,metadata(remote))){
   const props=index?{}:meta('index',hash+'.json');
   if(d?.fromInbox&&d.link?.version)props.appProperties={library:'answer8',kind:'index',hash,source:d.link.id,sourceVersion:d.link.version};
   await writeDrive(props,new Blob([JSON.stringify(info)],{type:'application/json'}),index?.id,response?.headers.get('etag'));
  }
  const link=file?{owner:account,id:file.id}:d?.link;
  const row={...info,id:d?.id||crypto.randomUUID(),fromInbox:!!d?.fromInbox,link,savedOpen:info.opened};
  if(d?.pdfBytes)row.pdfBytes=d.pdfBytes;
  if(d?.blob)row.blob=d.blob;
  if(await ignored(hash))continue;
  await putSetting(key,JSON.parse(JSON.stringify(info)));
  if(dirty.has(hash))continue;
  if(!d||!equal(metadata(d),info)||d.freshScan||!equal(d.link,link)){
   await store('docs','readwrite',s=>s.put(row));
   if(!dirty.has(hash)){
    if(current?.id===row.id){
     Object.assign(current,row);
     if(document.body.classList.contains('reading')){
      $('fav').textContent=current.favorite?'取消收藏':'收藏';
      $('mark').textContent=current.marks?.[pg]?'編輯書籤':'新增書籤';
     }
    }
    const cached=docs.find(x=>x.id===row.id);
    if(cached)Object.assign(cached,row);
   }
  }
  processed++;
 }
 return {processed,missing};
}
async function runSync(manual){
 if(!account||busy||(!manual&&!dirty.size))return;
 busy=true;clearTimeout(autoTimer);
 const batch=new Set(dirty);dirty.clear();
 const owner=account;
 const dialog=$('drive');
 status('同步中');notice('正在同步…');
 $('dismiss').disabled=true;dialog.oncancel=e=>e.preventDefault();
 let flag='',again=false;
 try{
  if(manual)docs=await all();
  const files=await inventory();
  const summary=manual&&activeFolder?await scan(activeFolder,files):'';
  const {processed,missing}=await syncBooks(manual,batch,files);
  if(owner!==account)throw Error('登入已到期');
  if(missing)throw Error('有 '+missing+' 份索引找不到原始 PDF，請確認待匯入資料夾');
  if(manual){docs=await all();showList()}else if(!document.body.classList.contains('reading')&&document.activeElement!==$('q'))showList()
  if(manual)localStorage.setItem(stampKey(),Date.now());
  else localStorage.setItem('answer.saved.'+owner,Date.now());
  notice(summary+'已同步 '+processed+' 份教材');
  again=dirty.size>0;
 }catch(e){
  if(owner===account)for(const h of batch)dirty.add(h);
  if(manual){docs=await all();showList()}
  flag=account?'同步未完成':'請重新登入';
  notice(flag+'：'+e.message);
 }finally{
  busy=false;dialog.oncancel=null;$('dismiss').disabled=false;status(flag);
  if(again)autoTimer=setTimeout(()=>runSync(false),1500);
 }
}
$('sync').onclick=()=>runSync(true);
const readScope='https://www.googleapis.com/auth/drive.readonly';
function folderId(value){
 const id=value.trim().match(/^(?:https:\/\/drive\.google\.com\/drive\/(?:u\/\d+\/)?folders\/)?([a-zA-Z0-9_-]{10,150})\/?(?:[?#].*)?$/);
 return id?.[1]||'';
}
const suggested=folderId(new URLSearchParams(location.hash.slice(1)).get('inbox')||'');
$('inbox').value=suggested||localStorage.getItem('answer.inbox')||'';
$('autoScan').checked=!!$('inbox').value&&(localStorage.getItem('answer.scan')!=='no'||!!suggested);
saved=queueSync;
async function scan(folder,files){
 if(!folder||folder!==folderId($('inbox').value)||!$('autoScan').checked)return;
 let added=0,removed=0,skipped=0,failed=0,pageToken='';
  notice('正在確認資料夾…');
  const info=await (await api(driveUrl+'/'+folder+'?fields=name,mimeType,trashed')).json();
  if(info.trashed||info.mimeType!=='application/vnd.google-apps.folder')throw Error('請確認資料夾連結');

  do{
   const params=new URLSearchParams({
    q:"'"+folder+"' in parents and trashed=false and mimeType='application/pdf'",
    fields:'nextPageToken,files(id,name,mimeType,parents,trashed,version,sha256Checksum)',pageSize:100
   });
   if(pageToken)params.set('pageToken',pageToken);
   const page=await (await api(driveUrl+'?'+params)).json();
   for(const f of page.files||[]){
    if(f.trashed||f.mimeType!=='application/pdf'||!f.parents?.includes(folder)||!/^[\w-]+$/.test(f.id))continue;
    try{
     const cacheKey='inboxHash:'+f.id;
     const cached=f.version&&!f.sha256Checksum?await store('settings','readonly',s=>s.get(cacheKey)):null;
     const known=files.find(x=>x.appProperties.source===f.id&&f.version&&x.appProperties.sourceVersion===f.version);
     const hash=f.sha256Checksum||known?.appProperties.hash||(cached?.version===f.version?cached?.hash:null)||'drive:'+f.id+':'+f.version;
     if(await ignored(hash)){removed++;continue}
     const link={owner:account,id:f.id,version:f.version};
     const old=docs.find(d=>d.hash===hash||(!validHash(d.hash)&&d.link?.id===f.id&&d.link.owner===account));
     if(old){
      if(!equal(old.link,link)||!old.fromInbox||old.hash!==hash){
       Object.assign(old,{fromInbox:true,link,hash});
       await store('docs','readwrite',s=>s.put(old));
      }
      skipped++;continue;
     }
     const row={id:crypto.randomUUID(),name:f.name,...infer(f.name,''),hash,link,fromInbox:true,freshScan:true,map:{}};
     await store('docs','readwrite',s=>s.put(row));
     docs.push(row);added++;
    }catch(e){if(!token)throw e;failed++}
   }
   pageToken=page.nextPageToken;
  }while(pageToken);
  if(failed)throw Error('有 '+failed+' 份 PDF 匯入失敗，請確認原檔並重新同步');
  return '新增 '+added+' 份，略過 '+(skipped+removed)+' 份。';
}

function hideChoices(){
 const box=$('choices');if(box)box.hidden=true;
 $('q').setAttribute('aria-expanded','false');
 $('q').removeAttribute('aria-activedescendant');
}
function initChoices(){
 const q=$('q'),box=document.createElement('div');
 q.removeAttribute('list');box.id='choices';box.hidden=true;
 q.setAttribute('role','combobox');q.setAttribute('aria-controls','choices');
 q.setAttribute('aria-autocomplete','list');box.setAttribute('role','listbox');
 q.after(box);
 let index=-1,values=[];
 function refresh(){
   index=-1;hideChoices();
   const {s,pages}=parse(q.value),tokens=s.trim().split(/\s+/).filter(Boolean);
   const keys=new Set(),titles=new Set();
   for(const d of docs.filter(accepts).map(catalog)){
     const fields=parts(d).filter(x=>x&&x!=='其他'),title=fields.join(' ');
     if(d.title&&d.title!==d.name?.replace(/\.pdf$/i,'')&&tokens.every(t=>norm(d.title).includes(t)))titles.add(d.title);
     if(!title||!tokens.every(t=>title.replaceAll(' ','').includes(t)))continue;
     for(const x of fields)if(!s.includes(x))keys.add(x);
     titles.add(title);
   }
   const last=tokens.at(-1);if(last&&[...keys].some(x=>x.startsWith(last)))for(const x of keys)if(!x.startsWith(last))keys.delete(x);
   const suffix=pages.length?' p'+pages[0]+(pages.length>1?'-'+pages.at(-1):''):'';
   const keywords=[...keys].map(x=>{
     const base=last&&x.startsWith(last)?tokens.slice(0,-1):tokens;
     return [...base,x].join(' ')+suffix;
   });
   values=[...new Set([...keywords.slice(0,5),...[...titles].map(x=>x+suffix),...keywords.slice(5)])].slice(0,30);
   if(!values.length)return;
   box.innerHTML=values.map((v,i)=>'<div role="option" id="choice'+i+'" data-i="'+i+'">'+esc(v)+'</div>').join('');
   
   box.hidden=false;box.scrollTop=0;q.setAttribute('aria-expanded','true');
 }
 function choose(i){q.value=values[i]+' ';q.focus();hideChoices();showList()}
 box.onmousedown=e=>e.preventDefault();
 box.onclick=e=>{if(e.target.dataset.i!==undefined)choose(+e.target.dataset.i)};
 q.oninput=()=>{showList();refresh()};q.onfocus=q.onclick=refresh;
 q.onblur=()=>setTimeout(()=>{if(document.activeElement!==q)hideChoices()},180);
 q.onkeydown=e=>{
   if(e.isComposing)return;
   if(e.key==='Escape'&&!box.hidden){e.preventDefault();hideChoices();return}
   if(e.key==='Enter'&&index>=0&&!box.hidden){e.preventDefault();choose(index);return}
   if(!['ArrowDown','ArrowUp'].includes(e.key))return;
   e.preventDefault();if(box.hidden)refresh();if(!values.length)return;
   index=(index+(e.key==='ArrowDown'?1:index<0?0:-1)+values.length)%values.length;
   [...box.children].forEach((b,i)=>b.setAttribute('aria-selected',String(i===index)));
   q.setAttribute('aria-activedescendant',box.children[index].id);
   box.children[index].scrollIntoView({block:'nearest'});
 };
}

function ignored(hash){
 return store('settings','readonly',s=>s.get('removed:'+hash));
}
async function removeBook(id){
 const d=docs.find(x=>x.id===id);
 if(!d)return;
 if(!confirm('刪除「'+(d.title||d.name)+'」及本機書籤、索引？\n雲端原檔保留。此瀏覽器不再自動匯入相同 PDF，手動收錄可恢復匯入。'))return;
 try{
  const hash=d.hash||Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',d.pdfBytes||await d.blob.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('');
  await new Promise((resolve,reject)=>{
   const tx=db.transaction(['docs','settings'],'readwrite');
   tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
   tx.objectStore('settings').put(true,'removed:'+hash);
   tx.objectStore('docs').delete(id);
  });
  docs=await all();showList();
  $('status').textContent='已從本機刪除，保留雲端原檔。可手動收錄恢復匯入。';
 }catch(e){alert('刪除失敗：'+e.message)}
}
let swipe,preventOpen;
const library=$('list');
library.addEventListener('pointerdown',e=>{
 preventOpen=null;swipe=null;
 const row=e.target.closest('.item[data-id]');
 if(!row||!e.isPrimary||e.target.closest('button'))return;
 swipe={row,x:e.clientX,y:e.clientY,id:e.pointerId};
 row.setPointerCapture(e.pointerId);
});
library.addEventListener('pointercancel',()=>swipe=null);
library.addEventListener('pointerup',e=>{
 if(!swipe||e.pointerId!==swipe.id)return;
 const {row,x,y}=swipe;swipe=null;
 const dx=e.clientX-x,dy=e.clientY-y;
 if(Math.abs(dx)<42||Math.abs(dx)<1.5*Math.abs(dy))return;
 library.querySelector('.revealed')?.classList.remove('revealed');
 row.classList.toggle('revealed',dx>0);
 preventOpen=row;
});
library.addEventListener('click',e=>{
 const row=e.target.closest('.item[data-id]');
 if(!row||e.target.closest('button'))return;
 if(row===preventOpen||row.classList.contains('revealed')){
  if(row!==preventOpen)row.classList.remove('revealed');
  preventOpen=null;e.stopImmediatePropagation();
 }
},true);
document.addEventListener('pointerdown',e=>{
 if(!e.target.closest('.item.revealed'))library.querySelector('.revealed')?.classList.remove('revealed');
});

const surface=$('pages'),readerView=$('viewer');
let tap=null,resizeTimer;
surface.addEventListener('pointerdown',e=>{
 tap=e.isPrimary&&e.button===0?{x:e.clientX,y:e.clientY,id:e.pointerId,time:e.timeStamp}:null;
});
surface.addEventListener('pointermove',e=>{
 if(tap&&Math.hypot(e.clientX-tap.x,e.clientY-tap.y)>10)tap=null;
});
surface.addEventListener('pointercancel',()=>{tap=null});
surface.addEventListener('touchcancel',()=>{tap=null;pinch=null});
surface.addEventListener('pointerup',e=>{
 const t=tap;tap=null;
 if(!t||t.id!==e.pointerId||pinch||e.timeStamp-t.time>400||
    Math.hypot(e.clientX-t.x,e.clientY-t.y)>10)return;
 const rect=surface.getBoundingClientRect();
 const x=(e.clientX-rect.left)/rect.width;
 if(x<0.3&&pg>1)go(pg-1);
 else if(x>0.7&&pg<pdf.numPages)go(pg+1);
 else if(x>=0.3&&x<=0.7&&readerView.classList.contains('focusMode'))
   $('leaveFull').hidden=!$('leaveFull').hidden;
});
function nativeReader(){
 return (document.fullscreenElement||document.webkitFullscreenElement)===readerView;
}
function focusReader(on){
 readerView.classList.toggle('focusMode',on);
 $('leaveFull').hidden=!on;
 if(on)$('rail').hidden=true;
 render().catch(e=>alert(e.message));
}
$('full').onclick=async()=>{
 focusReader(true);
 try{
  const request=readerView.requestFullscreen||readerView.webkitRequestFullscreen;
  if(request)await request.call(readerView);
 }catch{ /* Keep the in-page reader when native fullscreen is unavailable. */ }
};
$('leaveFull').onclick=async()=>{
 if(nativeReader()){
  const leave=document.exitFullscreen||document.webkitExitFullscreen;
  try{await leave.call(document)}catch{return}
 }
 if(readerView.classList.contains('focusMode'))focusReader(false);
};
for(const event of ['fullscreenchange','webkitfullscreenchange'])
 document.addEventListener(event,()=>{
  if(!nativeReader()&&readerView.classList.contains('focusMode'))focusReader(false);
 });
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&!nativeReader()&&readerView.classList.contains('focusMode'))focusReader(false);
});
let lastWidth=0;
new ResizeObserver(()=>{
 const width=surface.clientWidth;
 if(width===lastWidth)return;
 lastWidth=width;
 clearTimeout(resizeTimer);
 if(width)resizeTimer=setTimeout(()=>{
  if(pdf&&surface.clientWidth&&document.body.classList.contains('reading'))render().catch(console.warn);
 },140);
}).observe(surface);

function localPDF(d){return !!(d.pdfBytes?.byteLength||d.blob?.size)}
function validHash(value){return /^[a-f0-9]{64}$/.test(value)}
async function digest(bytes){
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
}
async function fetchPDF(d){
 if(!account||account!==d.link?.owner)throw Error('請先登入原本的 Google Drive 帳號並同步');
 const bytes=await (await media(d.link.id)).arrayBuffer();
 const hash=await digest(bytes);
 if(validHash(d.hash)&&hash!==d.hash)throw Error('雲端原檔已變更，請重新同步');
 return {bytes,hash};
}
async function buildIndex(d,bytes){
 const doc=await pdfjs.getDocument({data:new Uint8Array(bytes.slice(0)),isEvalSupported:false}).promise;
 try{
  let sample='',map={};
  for(let i=1;i<=doc.numPages;i++){
   $('loading').textContent='建立頁碼索引 '+i+' / '+doc.numPages;
   const page=await doc.getPage(i);
   const text=(await page.getTextContent()).items.map(x=>x.str).join(' ');
   if(i<=3)sample+=text;
   const pages=pageMap(text);
   if(pages.length)map[i]=pages;
  }
  const guess=infer(d.name,sample);
  for(const k of Object.keys(guess))d[k] ||= guess[k];
  d.count=doc.numPages;d.map=map;verifiedMap(d);
 }finally{await doc.destroy()}
}
async function preparePDF(d){
 if(localPDF(d))return d;
 if(busy)throw Error('同步進行中，請稍後再開啟');
 const {bytes,hash}=await fetchPDF(d);
 const duplicate=docs.find(x=>x.id!==d.id&&x.hash===hash);
 if(d.link.version)await putSetting('inboxHash:'+d.link.id,{version:d.link.version,hash});
 if(duplicate||await ignored(hash)){
  await store('docs','readwrite',s=>s.delete(d.id));
  docs=await all();showList();
  if(!duplicate)throw Error('這份解答之前已移除，請手動收錄以恢復');
  return preparePDF(duplicate);
 }
 const row={...d,hash,pdfBytes:bytes};
 if(!row.count){
  const files=await inventory();
  const index=files.find(f=>f.appProperties.kind==='index'&&f.appProperties.hash===hash);
  if(index){
   const remote=await (await media(index.id)).json();
   checkIndex(remote,hash);
   Object.assign(row,metadata(remote));
   if(d.favorite)row.favorite=true;
   await putSetting('base15:'+account+':'+hash,metadata(remote));
  }else await buildIndex(row,bytes);
 }
 await store('docs','readwrite',s=>s.put(row));
 Object.assign(d,row);
 if(!d.freshScan)queueSync(hash);
 return row;
}
async function ensureBook(d){
 if(localPDF(d)||!d.link)return d;
 $('loading').textContent='從 Google Drive 下載這份 PDF…';
 $('transfer').showModal();
 try{return await preparePDF(d)}
 catch(e){alert('無法載入教材：'+e.message);return null}
 finally{$('transfer').close()}
}
$('transfer').oncancel=e=>e.preventDefault();
$('evict').onclick=async()=>{
 const d=actionDoc;
 if(!localPDF(d)||!d.link||!validHash(d.hash))return;
 if(!confirm('只清除此裝置的 PDF 快取？保留分類、頁碼與書籤。再次開啟需要連網並登入。'))return;
 try{
  if(busy||d.link.owner!==account)throw Error('請先登入原本帳號並完成同步');
  const live=await (await api(driveUrl+'/'+encodeURIComponent(d.link.id)+'?fields=trashed,sha256Checksum')).json();
  if(live.trashed||live.sha256Checksum!==d.hash)throw Error('無法核對雲端原檔，已保留本機副本');
  const row=await store('docs','readonly',s=>s.get(d.id));
  delete row.pdfBytes;delete row.blob;
  await store('docs','readwrite',s=>s.put(row));
  if(current?.id===row.id){current=null;await pdf?.destroy().catch(()=>{});pdf=null;$('pages').replaceChildren()}
  docs=await all();$('actions').close();showList();
 }catch(e){alert(e.message)}
};
function checkIndex(remote,hash){
 if(!remote||remote.hash!==hash||!Number.isInteger(remote.count)||remote.count<1||
 Object.values(remote.map||{}).some(v=>!Array.isArray(v)||!v.every(Number.isInteger)))throw Error('雲端索引格式錯誤');
}
