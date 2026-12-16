import * as pdfjs from 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.mjs';
pdfjs.GlobalWorkerOptions.workerSrc='https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.mjs';
const $=id=>document.getElementById(id), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const db=await new Promise((ok,no)=>{let r=indexedDB.open('answer-exe',1);r.onupgradeneeded=()=>{r.result.createObjectStore('docs',{keyPath:'id'});r.result.createObjectStore('settings')};r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
function store(name,mode,fn){return new Promise((ok,no)=>{let t=db.transaction(name,mode),r=fn(t.objectStore(name));t.oncomplete=()=>ok(r.result);t.onerror=()=>no(t.error);t.onabort=()=>no(t.error)})}
const save=async d=>{d.updated=Date.now();let copy={...d};if(copy.pdfBytes){delete copy.blob;}return store('docs','readwrite',s=>s.put(copy))}, all=()=>store('docs','readonly',s=>s.getAll());
let docs=await all(), history=await store('settings','readonly',s=>s.get('history'))||[], current=null,pdf=null,pg=1,zoom=1,dual=false,requested=[],filter='全部解答',editing=null,resolveEdit,renderToken=0;
const groups={publisher:['康軒','翰林','南一','其他'],grade:['一上','一下','二上','二下','三上','三下','四上','四下','五上','五下','六上','六下'],subject:['國語','數學','自然','社會','英語','生活','其他'],type:['課堂練習','課本','習作','練習簿','作業簿','評量','考卷','其他']};
const labels={title:'教材名稱',publisher:'出版社',grade:'年級學期',subject:'科目',type:'教材類型',version:'學年度／版本'};
function norm(s){return String(s||'').normalize('NFKC').toLowerCase().replace(/(?:單[\s_.-]*元|測[\s_.-]*驗|練[\s_.-]*習)[\s_.-]*卷/g,'考卷').replace(/課[\s_.\-]*堂[\s_.\-]*練[\s_.\-]*習/g,'課堂練習').replace(/([一二三四五六123456])年級[第]?(上|下)學期/g,'$1$2').replace(/(^|\D)([1-6])([上下])/g,(_,prefix,n,t)=>prefix+'一二三四五六'[n-1]+t).replace(/國習|數習|國作|數作|自習/g,x=>({國習:'國語習作',數習:'數學習作',國作:'國語作業簿',數作:'數學作業簿',自習:'自然習作'})[x]).replace(/數練/g,'數學練習簿').replace(/數學練習(?!簿|卷)/g,'數學練習簿').replace(/英文/g,'英語').replace(/國文/g,'國語')}
function parse(s){s=norm(s);let m=s.match(/(?:p\s*|第\s*)(\d+)\s*(?:[-~～至–]\s*(\d+))?\s*頁?|(?:^|\s)(\d+)\s*(?:[-~～至–]\s*(\d+))?\s*頁?(?=\s|$)/), pages=[];if(m){let a=+(m[1]||m[3]),b=+(m[2]||m[4]||a);if(a>0&&b>=a&&b-a<500){pages=Array.from({length:b-a+1},(_,i)=>a+i);s=s.slice(0,m.index)+' '+s.slice(m.index+m[0].length)}}return {s,pages}}
function match(d,q){d=catalog(d);let {s,pages}=parse(q),rest=s,score=0,exact=true;for(let [k,vals] of Object.entries(groups)){let v=vals.filter(x=>x!=='其他').find(x=>rest.includes(x));if(v){rest=rest.replace(v,'');if(d[k]===v)score+=5;else exact=false}}let hay=norm((d.book||'')+' '+Object.values(labels).map((_,i)=>d[Object.keys(labels)[i]]).join(' ')+' '+d.name+' '+Object.values(d.marks||{}).join(' '));for(let w of rest.trim().split(/\s+/).filter(Boolean)){if(hay.includes(w))score+=2;else exact=false}let hits=[...new Set(pages.flatMap(p=>Object.entries(d.map||{}).filter(([k,v])=>v.includes(p)).map(([k])=>+k)))].sort((a,b)=>a-b);if(pages.length){if(!pages.every(p=>Object.values(d.map||{}).some(v=>v.includes(p))))exact=false;score+=hits.length}return {d,exact,score,hits,pages}}
const facets=new Map();
function accepts(d){d=catalog(d);
 if(filter==='我的收藏')return d.favorite;
 if(filter==='最近開啟')return d.opened;
 return [...facets].every(([k,v])=>d[k]===v);
}
function folders(){
 const panel=$('folders');
 const expanded=new Set([...panel.querySelectorAll('details[open]')].map(el=>el.dataset.key));
 if(!panel.children.length)expanded.add('publisher');
 $('scope').textContent=[...facets.values()].join(' / ')||filter;
 function row(name,count,active,key=''){
   return '<button data-key="'+key+'" data-name="'+esc(name)+'" aria-pressed="'+active+'" class="'+(active?'selected':'')+'">'+esc(name)+'<small>'+(count??'')+'</small></button>';
 }
 panel.innerHTML=['全部解答','我的收藏','最近開啟','搜尋紀錄'].map((n,i)=>
 row(n,[docs.length,docs.filter(d=>d.favorite).length,docs.filter(d=>d.opened).length,history.length][i],!facets.size&&filter===n)).join('')+
 Object.entries(groups).map(([k,values])=>{
   const pool=docs.map(catalog).filter(d=>[...facets].every(([f,v])=>f===k||d[f]===v));
   return '<details data-key="'+k+'" '+(expanded.has(k)?'open':'')+'><summary>'+labels[k]+(facets.has(k)?' · '+esc(facets.get(k)):'')+'</summary>'+
   values.map(v=>row(v,pool.filter(d=>d[k]===v).length,facets.get(k)===v,k)).join('')+'</details>';
 }).join('');
 panel.onclick=e=>{
   const b=e.target.closest('button');if(!b)return;
   const {key,name}=b.dataset;
   if(key){
     filter='全部解答';
     if(facets.get(key)===name)facets.delete(key);else facets.set(key,name);
   }else{facets.clear();filter=name;$('q').value=''}
   document.body.classList.remove('browse');showList();
 };
}
$('homeMobile').onclick=()=>{document.body.classList.remove('browse');$('q').focus()};
$('browseMobile').onclick=()=>document.body.classList.toggle('browse');
$('uploadMobile').onclick=()=>$('files').click();
matchMedia('(max-width:700px)').onchange=()=>{$('folders').hidden=false;document.body.classList.remove('browse')};
document.querySelector('nav').addEventListener('click',e=>{
 if(e.target.closest('button'))document.querySelector('nav details').open=false;
});
function showList(search=false){hideChoices();folders();renderToken++;$('viewer').style.display='none';$('list').style.display='block';document.body.classList.remove('reading');let q=$('q').value.trim();if(filter==='搜尋紀錄'&&!q){$('status').textContent='僅存此瀏覽器 ｜ '+history.length+' 筆搜尋紀錄';$('list').innerHTML=history.map((h,i)=>'<p><button data-history="'+i+'">'+esc(h.q)+'</button></p>').join('')||'<div id="empty">尚無搜尋紀錄</div>';return}let list=docs.filter(accepts).map(d=>match(d,q)).filter(x=>!q||x.exact||x.score>0).sort((a,b)=>Number(b.exact)-Number(a.exact)||b.score-a.score||(b.d.opened||0)-(a.d.opened||0));$('list').innerHTML=list.length?'<table><thead><tr><th>出版社</th><th>科目</th><th>年級</th><th>教材類型</th><th>狀態</th></tr></thead><tbody>'+list.map(({d,exact,hits,pages})=>'<tr data-id="'+esc(d.id)+'">'+cells(d)+'<td>'+(pages.length?(hits.length?'教材 '+pages.filter(p=>Object.values(d.map||{}).some(v=>v.includes(p))).join('、')+' 頁'+(!exact?'（請確認版本或缺頁）':''):'找不到指定教材頁碼'):q&&!exact?'相近結果':Object.keys(d.map||{}).length?'已索引':'待索引')+(filter==='資料管理'?' <button data-edit="'+esc(d.id)+'">編輯</button> <button data-delete="'+esc(d.id)+'">刪除</button>':'')+'</td></tr>').join('')+'</tbody></table>':'<div id="empty">'+(docs.length?'找不到符合的解答':'尚無解答，請上傳 PDF')+'</div>';$('status').textContent='僅存此瀏覽器 ｜ '+docs.length+' 個文件'+(q?' ｜ '+list.length+' 筆結果':'');let exact=list.filter(x=>x.exact);if(search===true&&q&&exact.length===1&&exact[0].pages.length)openDoc(exact[0].d,exact[0].hits)}
$('list').onclick=async e=>{let t=e.target;if(t.dataset.history!==undefined){let h=history[+t.dataset.history];$('q').value=h.q;facets.clear();filter='全部解答';folders();showList(true);return}if(t.dataset.delete){await removeBook(t.dataset.delete);return}if(t.dataset.edit){await editDoc(docs.find(d=>d.id===t.dataset.edit));docs=await all();showList();return}let id=t.closest('tr')?.dataset.id;if(id){let d=docs.find(d=>d.id===id);let m=match(d,$('q').value);if(m.pages.length&&!m.hits.length){if(!confirm('尚無指定教材頁碼的對照。是否開啟原始 PDF 查看並設定頁碼？'))return;}openDoc(d,m.hits)}};
async function record(q){if(!q)return;history=[{q},...history.filter(h=>h.q!==q)].slice(0,50);await store('settings','readwrite',s=>s.put(history,'history'));$('suggestions').innerHTML=history.map(h=>'<option value="'+esc(h.q)+'">').join('')}
document.querySelector('.search').onsubmit=e=>{e.preventDefault();if(filter==='搜尋紀錄')filter='全部解答';document.body.classList.remove('browse');folders();record($('q').value.trim());showList(true)};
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
function cells(d){
 return parts(d).map((v,i)=>'<td>'+(i===0?'<button class="swipeRemove" aria-label="刪除" data-delete="'+esc(d.id)+'"></button>':'')+esc(v||'待確認')+
 (i===3?'<small>'+esc([d.version,d.count?d.count+' 頁':''].filter(Boolean).join(' · '))+'</small>':'')+
 (i===3&&filter==='資料管理'?'<small>'+esc(d.name)+'</small>':'')+'</td>').join('');
}
function infer(name,text){let s=norm(name+' '+text),d={title:name.replace(/\.pdf$/i,'')};for(let [k,vals] of Object.entries(groups))d[k]=vals.find(x=>x!=='其他'&&norm(name).includes(x))||vals.find(x=>x!=='其他'&&s.includes(x))||'';d.version=s.match(/\d{3}學年度/)?.[0]||name.match(/^(\d{3})[上下]/)?.[1]||'';return d}
function pageMap(text){let out=[];for(let m of text.matchAll(/(?:\bp\.?\s*|第\s*)(\d{1,3})(?:\s*[-~～至–]\s*(\d{1,3}))?\s*頁?/gi)){let a=+m[1],b=+(m[2]||a);if(a>0&&b>=a&&b-a<20)for(let i=a;i<=b;i++)out.push(i)}return [...new Set(out)]}
async function upload(files,source=null){let shared=null;const reuse=files.length>1&&confirm('批次上傳：沿用第一份文件的出版社、年級、科目、教材類型及版本？');for(let f of files){try{$('status').textContent='解析 '+f.name;let bytes=await f.arrayBuffer(),hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(x=>x.toString(16).padStart(2,'0')).join('');if(source?.version)await store('settings','readwrite',s=>s.put({version:source.version,hash},source.cacheKey));if(source&&await ignored(hash))return false;if(source){const existing=docs.find(d=>d.hash===hash);if(existing){if(!existing.fromInbox){existing.fromInbox=true;await save(existing)}return false}}if(docs.some(d=>d.hash===hash)&&!confirm('可能重複上傳，仍要新增？'))continue;let p=await pdfjs.getDocument({data:new Uint8Array(bytes.slice(0)),isEvalSupported:false}).promise,map={},sample='';for(let i=1;i<=p.numPages;i++){$('status').textContent='解析 '+f.name+' '+i+'/'+p.numPages;let page=await p.getPage(i),t=(await page.getTextContent()).items.map(x=>x.str).join(' ');if(i<=3)sample+=t;let v=pageMap(t);if(v.length)map[i]=v}let d={id:crypto.randomUUID(),name:f.name,pdfBytes:bytes,hash,count:p.numPages,map,...infer(f.name,sample)};verifiedMap(d);await p.destroy();if(source){d.fromInbox=true;await save(d);docs.push(d);return true}if(shared)Object.assign(d,shared);if(await editDoc(d)){await store('settings','readwrite',s=>s.delete('removed:'+hash));if(reuse&&!shared)shared=Object.fromEntries(['publisher','grade','subject','type','version'].map(k=>[k,d[k]]));}docs=await all()}catch(e){if(source)throw e;alert('上傳失敗：'+f.name+' '+e.message)}}showList()}
function editDoc(d){editing=d;const shown=catalog(d);$('fields').innerHTML=Object.entries(labels).map(([k,v])=>'<label>'+v+(groups[k]?'<select name="'+k+'"><option value="">待確認</option>'+groups[k].map(x=>'<option '+(shown[k]===x?'selected':'')+'>'+x+'</option>').join('')+'</select>':'<input name="'+k+'" value="'+esc(d[k])+'">')+'</label>').join('');$('mapping').value=Object.entries(d.map||{}).map(([k,v])=>k+':'+v.join(',')).join('\n');$('metaNote').textContent='共 '+d.count+' 張 PDF 頁面。'+(Object.keys(d.map||{}).length?'請確認頁碼對照。':'未辨識印刷頁碼：請查看原始文件第一頁的印刷頁碼，再使用下方快速設定產生索引。');$('modal').showModal();return new Promise(ok=>resolveEdit=ok)}
$('generate').onclick=()=>{let a=+$('pdfStart').value,b=+$('bookStart').value,n=+$('perPage').value;if(a<1||b<1||n<1||n>20)return;let lines=[];for(let i=a;i<=editing.count;i++)lines.push(i+':'+Array.from({length:n},(_,j)=>b+(i-a)*n+j).join(','));$('mapping').value=lines.join('\n')};
$('meta').onsubmit=async e=>{e.preventDefault();try{let map={};for(let line of $('mapping').value.split('\n').filter(x=>x.trim())){let [k,v]=line.split(':');if(!v||+k<1||+k>editing.count||!Number.isInteger(+k))throw Error('頁碼格式錯誤');let nums=[];for(let part of v.split(',')){let m=part.trim().match(/^(\d+)(?:-(\d+))?$/);if(!m||+m[1]<1||+(m[2]||m[1])<+m[1]||+(m[2]||m[1])-+m[1]>500)throw Error('教材頁碼格式錯誤');for(let i=+m[1];i<=+(m[2]||m[1]);i++)nums.push(i)}map[+k]=nums}const values=Object.fromEntries(new FormData(e.target));if(values.type!==catalog(editing).type)editing.typeOverride=true;Object.assign(editing,values,{map});await save(editing);$('modal').close();resolveEdit(true)}catch(e){alert(e.message)}};$('cancel').onclick=()=>{$('modal').close();resolveEdit(false)};$('modal').oncancel=()=>resolveEdit(false);
async function openDoc(d,hits=[]){try{current=await store('docs','readonly',s=>s.get(d.id))||d;d=current;let stage='';let bytes=d.pdfBytes;if(!bytes){if(!d.blob)throw Error('本機資料庫找不到 PDF 原始檔');try{bytes=await d.blob.arrayBuffer()}catch(e){throw Error('本機 PDF 檔案已無法讀取，請使用修復原始檔功能重新選取同一份 PDF（保留分類及索引）。'+e.message)}}if(!bytes.byteLength)throw Error('PDF 原始檔為空');if(pdf){await pdf.destroy().catch(()=>{});pdf=null;}pdf=await pdfjs.getDocument({data:new Uint8Array(bytes.slice(0)),isEvalSupported:false}).promise;d.opened=Date.now();$('rail').hidden=true;requested=hits;pg=hits[0]||d.last||1;zoom=1;$('list').style.display='none';$('viewer').style.display='flex';document.body.classList.add('reading');$('docname').textContent=d.title;$('fav').textContent=d.favorite?'取消收藏':'收藏';await render()}catch(e){if(confirm('無法讀取 PDF：'+e.message+'\n是否重新選取原始 PDF 修復此文件？分類與頁碼索引將保留。')){let input=document.createElement('input');input.type='file';input.accept='application/pdf,.pdf';input.onchange=async()=>{try{let f=input.files[0];if(!f)return;let bytes=await f.arrayBuffer();let hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(x=>x.toString(16).padStart(2,'0')).join('');if(hash!==d.hash)throw Error('不是原本的 PDF，未修改資料');d.pdfBytes=bytes;delete d.blob;await save(d);docs=await all();await openDoc(d,hits)}catch(err){alert('修復失敗：'+err.message)}};input.click()}}}
async function render(){lastWidth=$('pages').clientWidth;remember();$('leaveFull').textContent=pg+' / '+pdf.numPages+'　退出全螢幕';let token=++renderToken,p=pdf;$('page').value=pg;$('total').textContent='/ '+p.numPages+' ｜ 教材 '+(current.map?.[pg]?.join(', ')||'未索引');$('pages').replaceChildren();let nums=requested.length?requested:dual?[pg,pg+1]:[pg];for(let i of nums.filter(x=>x<=p.numPages)){let page=await p.getPage(i);if(token!==renderToken)return;let base=page.getViewport({scale:1}),width=Math.max(200,$('pages').clientWidth-($('viewer').classList.contains('focusMode')?0:32))/(dual&&nums.length>1?2:1),scale=width/base.width*zoom,v=page.getViewport({scale:Math.min(scale*Math.min(devicePixelRatio,2),Math.sqrt(8000000/(base.width*base.height)),4096/Math.max(base.width,base.height))}),c=document.createElement('canvas');c.width=Math.max(1,Math.floor(v.width));c.height=Math.max(1,Math.floor(v.height));c.style.width=v.width/Math.min(devicePixelRatio,2)+'px';$('pages').append(c);await page.render({canvasContext:c.getContext('2d'),viewport:v}).promise}}
function go(n){if(!pdf)return;requested=[];pg=Math.max(1,Math.min(pdf.numPages,Math.floor(n)||1));render().catch(e=>alert(e.message))}
$('prev').onclick=()=>go(pg-1);$('next').onclick=()=>go(pg+1);$('page').onchange=()=>go(+$('page').value);$('plus').onclick=()=>{zoom=Math.min(3,zoom+.2);render()};$('minus').onclick=()=>{zoom=Math.max(.4,zoom-.2);render()};$('fit').onclick=()=>{zoom=1;render()};$('dual').onclick=()=>{dual=!dual;$('dual').textContent=dual?'單頁':'雙頁';render()};$('back').onclick=()=>{Object.assign(docs.find(d=>d.id===current.id),current);showList()};$('fav').onclick=async()=>{current.favorite=!current.favorite;await save(current);$('fav').textContent=current.favorite?'取消收藏':'收藏'};$('edit').onclick=async()=>{await editDoc(current);$('docname').textContent=current.title;outline();render()};
$('upload').onclick=$('quickUpload').onclick=()=>$('files').click();$('files').onchange=e=>{upload([...e.target.files]);e.target.value=''};document.ondragover=e=>e.preventDefault();document.ondrop=e=>{e.preventDefault();upload([...e.dataTransfer.files].filter(f=>/\.pdf$/i.test(f.name)))};$('toggle').onclick=()=>innerWidth<=700?document.body.classList.toggle('browse'):$('folders').hidden=!$('folders').hidden;$('manage').onclick=()=>{facets.clear();filter='資料管理';$('q').value='';folders();showList()};
$('backup').onclick=async()=>{try{let data=[];for(let d of await all()){let {blob,pdfBytes,...meta}=d;data.push({...meta,bytes:Array.from(new Uint8Array((d.pdfBytes||await blob.arrayBuffer())))})}let url=URL.createObjectURL(new Blob([JSON.stringify({version:1,docs:data,history})],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='answer-exe-backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}catch(e){alert(e.message)}};
$('restore').onclick=()=>$('restoreFile').click();$('restoreFile').onchange=async e=>{try{let b=JSON.parse(await e.target.files[0].text());if(b.version!==1||!Array.isArray(b.docs))throw Error('備份格式錯誤');if(!confirm('合併備份資料？相同文件 ID 將更新。'))return;for(let d of b.docs){let {bytes,...meta}=d;if(!Array.isArray(bytes)||!meta.id)throw Error('文件格式錯誤');await save({...meta,pdfBytes:new Uint8Array(bytes).buffer})}if(Array.isArray(b.history)){history=[...b.history,...history].filter((h,i,a)=>h&&typeof h.q==='string'&&a.findIndex(x=>x.q===h.q)===i).slice(0,50);await store('settings','readwrite',s=>s.put(history,'history'));$('suggestions').innerHTML=history.map(h=>'<option value="'+esc(h.q)+'">').join('')}docs=await all();showList()}catch(e){alert('還原失敗：'+e.message)}};
initChoices();folders();showList();$('suggestions').innerHTML=history.map(h=>'<option value="'+esc(h.q)+'">').join('');

let pinch=null;function distance(t){return Math.hypot(t[0].clientX-t[1].clientX,t[0].clientY-t[1].clientY)}$('pages').addEventListener('touchstart',e=>{if(e.touches.length===2)pinch={start:distance(e.touches),zoom}},{passive:true});$('pages').addEventListener('touchmove',e=>{if(pinch&&e.touches.length===2){e.preventDefault();pinch.target=Math.max(.4,Math.min(3,pinch.zoom*distance(e.touches)/pinch.start));}},{passive:false});$('pages').addEventListener('touchend',e=>{if(pinch&&e.touches.length<2){if(pinch.target){zoom=pinch.target;render().catch(e=>alert(e.message))}pinch=null}});

function remember(){
 $('book').value=current.map?.[pg]?.[0]||'';
 $('mark').textContent=current.marks?.[pg]?'編輯書籤':'＋ 書籤';
 if(current.last!==pg||current.savedOpen!==current.opened){
   current.last=pg;current.savedOpen=current.opened;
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
 $('marks').innerHTML=Object.entries(current.marks||{}).map(([n,t])=>'<button data-p="'+Number(n)+'">'+esc(t)+' · '+Number(n)+'</button>').join('')||'<p>點選「＋ 書籤」標記本頁</p>';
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

let token='',expires=0;
const driveUrl='https://www.googleapis.com/drive/v3/files';
$('apiKey').placeholder='只保留到此分頁關閉，選取 PDF 時需要';
const notice=s=>$('notice').textContent=s;
function session(value='',seconds=0){
 $('refreshInbox').disabled=true;$('refreshInbox').onclick=null;
 token=value;expires=Date.now()+seconds*1000;
 $('pick').disabled=$('sync').disabled=!token;
 notice(token?'已登入，請選取 PDF 或同步教材':'尚未連線');
}
function script(src){
 return new Promise((ok,no)=>{
  const s=document.createElement('script');s.src=src;s.onload=ok;
  s.onerror=()=>no(Error('無法載入 Google 服務'));document.head.append(s);
 });
}
$('client').value=localStorage.getItem('answer.client')||'';
$('apiKey').value=sessionStorage.getItem('answer.key')||'';
$('cloud').onclick=async()=>{
 $('drive').showModal();$('settings').open=!$('client').value||!$('apiKey').value;
 $('connect').disabled=true;
 try{
   if(!window.google?.accounts)await script('https://accounts.google.com/gsi/client');
   $('connect').disabled=false;
 }catch(e){notice(e.message)}
};
$('dismiss').onclick=()=>$('drive').close();
$('disconnect').onclick=()=>{if(token)google.accounts.oauth2.revoke(token,()=>{});session();sessionStorage.removeItem('answer.key');$('apiKey').value=''};
$('connect').onclick=()=>{
 const id=$('client').value.trim();
 if(!/^\d+-[\w-]+\.apps\.googleusercontent\.com$/.test(id))return notice('請先設定網頁 OAuth 用戶端 ID');
 localStorage.setItem('answer.client',id);sessionStorage.setItem('answer.key',$('apiKey').value.trim());
 const folder=$('autoScan').checked?folderId($('inbox').value):'';
 if($('autoScan').checked&&!folder)return notice('請填入有效的 Google Drive 資料夾連結或 ID');
 localStorage.setItem('answer.inbox',folder);
 session();
 google.accounts.oauth2.initTokenClient({
  client_id:id,scope:'https://www.googleapis.com/auth/drive.file'+(folder?' '+readScope:''),include_granted_scopes:false,
  callback:async r=>{
   if(r.error)return notice(r.error);
   session(r.access_token,+r.expires_in);
   if(!folder)return;
   if(!r.scope?.split(' ').includes(readScope))return notice('未取得唯讀授權，未掃描。可使用選取 PDF。');
   $('refreshInbox').onclick=()=>scan(folder);
   await scan(folder);
  },
  error_callback:()=>notice('登入取消或彈出視窗被阻擋')
 }).requestAccessToken({prompt:'select_account'});
};
async function api(url,options={}){
 if(!token||Date.now()>=expires){session();throw Error('請重新登入')}
 const res=await fetch(url,{...options,headers:{Authorization:'Bearer '+token,...options.headers}});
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
async function writeDrive(meta,blob,id){
 const boundary='answer'+crypto.randomUUID();
 const body=new Blob(['--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n',JSON.stringify(meta),'\r\n--'+boundary+'\r\nContent-Type: '+blob.type+'\r\n\r\n',blob,'\r\n--'+boundary+'--\r\n'],{type:'multipart/related; boundary='+boundary});
 return (await api('https://www.googleapis.com/upload/drive/v3/files'+(id?'/'+encodeURIComponent(id):'')+'?uploadType=multipart',{method:id?'PATCH':'POST',body})).json();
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
async function syncBooks(){
 const files=await inventory();
 let folder=files.find(f=>f.appProperties.kind==='folder');
 if(!folder)folder=await (await api(driveUrl,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'安親解答資料室',mimeType:'application/vnd.google-apps.folder',appProperties:{library:'answer8',kind:'folder'}})})).json();
 const local=new Map((await all()).map(d=>[d.hash,d]));
 const hashes=new Set([...local.keys(),...files.map(f=>f.appProperties.hash).filter(Boolean)]);
 let i=0;
 for(const hash of hashes){
  if(await ignored(hash)){hashes.delete(hash);continue}
  if(!/^[a-f0-9]{64}$/.test(hash))throw Error('缺少有效 PDF 指紋');
  notice('同步教材 '+(++i)+' / '+hashes.size);
  const d=local.get(hash),find=kind=>files.find(f=>f.appProperties.hash===hash&&f.appProperties.kind===kind);
  let file=find('pdf'),index=find('index');
  const meta=(kind,name)=>({name,parents:[folder.id],appProperties:{library:'answer8',hash,kind}});
  if(!file&&d&&!d.fromInbox)file=await writeDrive(meta('pdf',d.name),new Blob([d.pdfBytes||d.blob],{type:'application/pdf'}));
  if(!d&&(!index||!file))continue;
  const remote=index?await (await media(index.id)).json():null;
  if(remote&&(remote.hash!==hash||!Number.isInteger(remote.count)||remote.count<1||Object.values(remote.map||{}).some(v=>!Array.isArray(v)||!v.every(Number.isInteger))))throw Error('雲端索引格式錯誤');
  if(remote&&d&&remote.updated===d.updated)continue;
  if(remote&&(!d||confirm(d.name+'：兩端資料不同。確定使用雲端的分類、書籤與閱讀位置？取消則保留本機版本並詢問是否上傳。'))){
   const pdfBytes=d?.pdfBytes||await (await media(file.id)).arrayBuffer();
   const actual=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',pdfBytes)),x=>x.toString(16).padStart(2,'0')).join('');
   if(actual!==hash)throw Error('PDF 檢查失敗，未匯入');
   const row={...remote,fromInbox:!!d?.fromInbox,id:d?.id||crypto.randomUUID(),pdfBytes};
   await store('docs','readwrite',s=>s.put(row));
  }else if(d&&(!remote||confirm('以本機資料覆蓋雲端索引？取消會略過這份教材。'))){
   const {pdfBytes,blob,...info}=d;
   await writeDrive(index?{}:meta('index',hash+'.json'),new Blob([JSON.stringify(info)],{type:'application/json'}),index?.id);
  }
 }
 notice('同步流程結束，已處理 '+i+' 份教材');
}
$('sync').onclick=async()=>{
 if(!confirm('將本機解答備份（待匯入檔案只備份索引）到剛才選取的 Google 帳號，並下載雲端教材？'))return;
 $('drive').querySelectorAll('button').forEach(b=>b.disabled=true);
 $('drive').oncancel=e=>e.preventDefault();
 try{await syncBooks()}catch(e){notice('同步中斷：'+e.message)}
 finally{
  $('drive').oncancel=null;
  $('drive').querySelectorAll('button').forEach(b=>b.disabled=false);
  docs=await all();showList();
  $('refreshInbox').disabled=!token||!$('refreshInbox').onclick;
 }
};

const readScope='https://www.googleapis.com/auth/drive.readonly';
function folderId(value){
 const id=value.trim().match(/^(?:https:\/\/drive\.google\.com\/drive\/(?:u\/\d+\/)?folders\/)?([a-zA-Z0-9_-]{10,150})\/?(?:[?#].*)?$/);
 return id?.[1]||'';
}
const suggested=folderId(new URLSearchParams(location.hash.slice(1)).get('inbox')||'');
$('inbox').value=suggested||localStorage.getItem('answer.inbox')||'';
$('autoScan').checked=!suggested&&!!$('inbox').value;
for(const el of [$('inbox'),$('autoScan')])el.oninput=()=>{
 $('refreshInbox').disabled=true;$('refreshInbox').onclick=null;
 localStorage.removeItem('answer.inbox');
 notice('請按登入 Google 套用新設定');
};
async function scan(folder){
 if(!folder||folder!==folderId($('inbox').value)||!$('autoScan').checked)return;
 const dialog=$('drive');
 const controls=[...dialog.querySelectorAll('button,input')];
 const restore=controls.map(el=>el.disabled);
 controls.forEach(el=>el.disabled=true);
 dialog.oncancel=e=>e.preventDefault();
 let added=0,removed=0,skipped=0,failed=0,pageToken='';
 try{
  notice('正在確認資料夾…');
  const info=await (await api(driveUrl+'/'+folder+'?fields=name,mimeType,trashed')).json();
  if(info.trashed||info.mimeType!=='application/vnd.google-apps.folder')throw Error('請確認資料夾連結');
  const seen=new Set(docs.map(d=>d.hash));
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
     const fingerprint=f.sha256Checksum||(cached?.version===f.version?cached?.hash:null);
     if(fingerprint&&await ignored(fingerprint)){removed++;continue}
     if(fingerprint&&seen.has(fingerprint)){
      const d=docs.find(d=>d.hash===fingerprint);
      if(d&&!d.fromInbox){d.fromInbox=true;await save(d)}
      skipped++;continue;
     }
     notice('匯入 '+f.name);
     const blob=await (await media(f.id)).blob();
     if(await upload([new File([blob],f.name,{type:'application/pdf'})],{cacheKey,version:f.version})){
      added++;seen.add(docs.at(-1).hash);
     }else skipped++;
    }catch(e){if(!token)throw e;failed++}
   }
   pageToken=page.nextPageToken;
  }while(pageToken);
  notice(info.name+' ｜ 新增 '+added+'，重複 '+skipped+'，已移除 '+removed+'，失敗 '+failed+'。請核對分類和教材頁碼。');
 }catch(e){notice('掃描中斷，已新增 '+added+' 份。'+e.message)}
 finally{
  controls.forEach((el,i)=>el.disabled=restore[i]);
  $('refreshInbox').disabled=!token||!$('refreshInbox').onclick;
  if(!token)$('pick').disabled=$('sync').disabled=true;
  dialog.oncancel=null;showList();
 }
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
   box.style.left=q.offsetLeft+'px';box.style.width=q.offsetWidth+'px';
   box.hidden=false;box.scrollTop=0;q.setAttribute('aria-expanded','true');
 }
 function choose(i){q.value=values[i]+' ';q.focus();hideChoices();showList()}
 box.onmousedown=e=>e.preventDefault();
 box.onclick=e=>{if(e.target.dataset.i!==undefined)choose(+e.target.dataset.i)};
 q.oninput=q.onfocus=q.onclick=refresh;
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
 const row=e.target.closest('tr[data-id]');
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
 const row=e.target.closest('tr[data-id]');
 if(!row||e.target.closest('button'))return;
 if(row===preventOpen||row.classList.contains('revealed')){
  if(row!==preventOpen)row.classList.remove('revealed');
  preventOpen=null;e.stopImmediatePropagation();
 }
},true);
document.addEventListener('pointerdown',e=>{
 if(!e.target.closest('tr.revealed'))library.querySelector('.revealed')?.classList.remove('revealed');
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
