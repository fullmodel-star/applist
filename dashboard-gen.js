// App 管理儀表板產生器 — 掃描桌面所有 App 專案，輸出 index.html
// 用法：在此資料夾按「重新整理.bat」，或執行  node dashboard-gen.js
// 待辦/分類可編輯同資料夾的 todos.json
const fs=require("fs"),cp=require("child_process"),path=require("path");

const ROOTS=["C:/Users/c0787/Desktop","C:/Users/c0787/Desktop/英語單字APP","C:/Users/c0787/Desktop/其他APP"];
const OUT=path.join(__dirname,"index.html");
let TODOS={};try{TODOS=JSON.parse(fs.readFileSync(path.join(__dirname,"todos.json"),"utf8"));}catch(e){}

function sh(cmd,cwd){try{return cp.execSync(cmd,{cwd,stdio:["ignore","pipe","ignore"]}).toString().trim();}catch(e){return null;}}
function isApp(d){try{return fs.existsSync(path.join(d,"index.html"))||fs.existsSync(path.join(d,".git"));}catch(e){return false;}}

// 1) 蒐集專案
const seen=new Set(),apps=[];
for(const root of ROOTS){
  let kids=[];try{kids=fs.readdirSync(root,{withFileTypes:true});}catch(e){continue;}
  for(const k of kids){
    if(!k.isDirectory())continue;
    const name=k.name;
    if(name.startsWith(".")||name.startsWith("_"))continue;
    if(/backup|封存|舊版|\bbak\b/i.test(name))continue;
    const full=path.join(root,name);
    if(full===__dirname||name==="App管理")continue; // 排除儀表板本身
    if(seen.has(full)||!isApp(full))continue;
    seen.add(full);apps.push({name,path:full});
  }
}

function readVer(dir){
  for(const f of ["sw.js","service-worker.js"]){
    const p=path.join(dir,f);
    if(fs.existsSync(p)){const t=fs.readFileSync(p,"utf8");
      const m=t.match(/['"`]([^'"`]*v\d[\w.\-]*)['"`]/i);if(m)return m[1];}
  }
  const mp=path.join(dir,"manifest.json");
  if(fs.existsSync(mp)){try{const j=JSON.parse(fs.readFileSync(mp,"utf8"));if(j.version)return "v"+j.version;}catch(e){}}
  return null;
}
function pagesUrl(remote){
  if(!remote)return null;
  const m=remote.match(/github\.com[/:]([^/]+)\/([^/.]+)(?:\.git)?/i);
  if(!m)return null;return `https://${m[1].toLowerCase()}.github.io/${m[2]}/`;
}

// 2) 逐專案取狀態
const rows=apps.map(a=>{
  const d=a.path, git=fs.existsSync(path.join(d,".git"));
  const key=a.name.replace(/^\d+_/,""); // 去掉編號前綴再對 todos.json
  const meta=TODOS[key]||TODOS[a.name]||{};
  const pfx=a.name.match(/^(\d+)_/); // 資料夾既有編號前綴
  const no=meta.no!=null?meta.no:(pfx?parseInt(pfx[1]):999);
  const bare=a.name.replace(/^\d+_/,"");
  let r={name:a.name,path:d,git,ver:readVer(d),cat:meta.cat||"其他",todo:(meta.todo||"").trim(),
         no,disp:`${String(no).padStart(2,"0")}_${bare}`,note:(meta.note||"").trim()};
  try{r.fileDate=fs.statSync(path.join(d,"index.html")).mtime.toISOString();}catch(e){r.fileDate=null;}
  if(git){
    const head=sh("git log -1 --format=%cI%x1f%s",d);
    if(head){const[iso,msg]=head.split("\x1f");r.commitDate=iso;r.commitMsg=msg;}
    r.branch=sh("git rev-parse --abbrev-ref HEAD",d);
    r.remote=sh("git config --get remote.origin.url",d);
    r.url=pagesUrl(r.remote);
    const st=sh("git status --porcelain",d);r.dirty=st?st.split("\n").filter(Boolean).length:0;
    const ahead=sh("git rev-list --count @{u}..HEAD",d);r.ahead=ahead==null?null:parseInt(ahead)||0;
  }
  if(!git){r.status="local";r.slabel="本機檔（無版控）";}
  else if(r.dirty>0){r.status="dirty";r.slabel=`未提交 ${r.dirty} 項`;}
  else if(r.ahead>0){r.status="ahead";r.slabel=`未推送 ${r.ahead} 個`;}
  else if(!r.remote){r.status="norepo";r.slabel="未設遠端";}
  else{r.status="synced";r.slabel="已同步";}
  r.isEng=r.cat!=="其他";
  return r;
});

// 3) 排序：依編號由小到大
const byNo=(a,b)=>(a.no-b.no)||a.name.localeCompare(b.name);
const eng=rows.filter(r=>r.isEng).sort(byNo);
const other=rows.filter(r=>!r.isEng).sort(byNo);

// 4) HTML
const now=new Date();
const fmtD=iso=>{if(!iso)return "—";const dt=new Date(iso);const p=n=>String(n).padStart(2,"0");return `${dt.getFullYear()}-${p(dt.getMonth()+1)}-${p(dt.getDate())}`;};
const daysAgo=iso=>{if(!iso)return null;return Math.floor((now-new Date(iso))/864e5);};
const esc=s=>String(s==null?"":s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const badge={dirty:["🔴","需提交"],ahead:["🟠","需推送"],norepo:["🟡","未設遠端"],synced:["🟢","已同步"],local:["⚪","無版控"]};
const catColor={"單字":"#0ea5e9","題庫":"#8b5cf6","會話":"#10b981","句型":"#f59e0b","入口":"#ec4899","其他":"#94a3b8"};

const shortUrl=u=>u?u.replace(/^https?:\/\//,"").replace(/\/$/,""):"";
function rowHtml(r,showTodo){
  const [ic]=badge[r.status];
  const da=daysAgo(r.commitDate||r.fileDate);
  const stale=da!=null&&da>30;
  const todoCell=r.todo?`<span class="todo pending">⏳ ${esc(r.todo)}</span>`:`<span class="todo ok">✅ 無待辦</span>`;
  return `<tr class="s-${r.status}">
    <td class="nm"><b>${esc(r.disp)}</b>${r.branch&&r.branch!=="main"?`<span class="br">${esc(r.branch)}</span>`:""}</td>
    <td><span class="cat" style="--c:${catColor[r.cat]||"#94a3b8"}">${esc(r.cat)}</span></td>
    <td><span class="stat s-${r.status}">${ic} ${esc(r.slabel)}</span></td>
    <td class="ver">${r.ver?esc(r.ver):"—"}</td>
    <td class="date ${stale?"stale":""}">${fmtD(r.commitDate||r.fileDate)}${da!=null?`<span class="ago">${da} 天前</span>`:""}</td>
    <td class="note">${esc(r.note||r.commitMsg||"—")}</td>
    ${showTodo?`<td>${todoCell}</td>`:""}
    <td class="url">${r.url?`<a href="${esc(r.url)}" target="_blank">${esc(shortUrl(r.url))}</a>`:"—"}</td>
  </tr>`;
}
function table(list,showTodo){
  return `<div class="tablewrap"><table>
  <thead><tr><th>App</th><th>分類</th><th>版控狀態</th><th>版本</th><th>最後更新</th><th>版本更新摘要</th>${showTodo?"<th>內容待辦（尚差什麼）</th>":""}<th>線上（連結）</th></tr></thead>
  <tbody>${list.map(r=>rowHtml(r,showTodo)).join("")}</tbody></table></div>`;
}

const engPending=eng.filter(r=>r.todo).length;
const engDirty=eng.filter(r=>r.status==="dirty"||r.status==="ahead").length;

const html=`<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>App 管理儀表板</title>
<style>
:root{--bg:#f5f7fb;--card:#fff;--ink:#0f172a;--sub:#64748b;--line:#e2e8f0;--sky:#0ea5e9}
@media(prefers-color-scheme:dark){:root{--bg:#0b1220;--card:#131c2e;--ink:#e8eefc;--sub:#94a3b8;--line:#233047}}
*{box-sizing:border-box}body{margin:0;font-family:-apple-system,"Segoe UI","Noto Sans TC","Microsoft JhengHei",sans-serif;background:var(--bg);color:var(--ink);padding:22px 16px 60px}
.wrap{max-width:1040px;margin:0 auto}
h1{font-size:1.5rem;margin:0 0 4px}.sub{color:var(--sub);font-size:.85rem;margin-bottom:16px}
h2{font-size:1.05rem;margin:26px 0 10px;display:flex;align-items:center;gap:8px}
.sum{display:flex;gap:10px;flex-wrap:wrap;margin-bottom:6px}
.pill{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:9px 13px;font-weight:700;font-size:.86rem;display:flex;align-items:center;gap:7px;box-shadow:0 2px 8px rgba(2,132,199,.06)}
.pill b{font-size:1.15rem}
.tablewrap{background:var(--card);border:1px solid var(--line);border-radius:16px;overflow-x:auto;box-shadow:0 4px 18px rgba(2,132,199,.07)}
table{width:100%;border-collapse:collapse;font-size:.85rem;min-width:920px}
th{text-align:left;padding:11px 12px;color:var(--sub);font-weight:700;border-bottom:2px solid var(--line);white-space:nowrap;font-size:.76rem}
td{padding:11px 12px;border-bottom:1px solid var(--line);vertical-align:middle}
tr:last-child td{border-bottom:none}
.nm b{font-size:.93rem}.br{display:inline-block;margin-left:6px;font-size:.66rem;background:#f59e0b;color:#fff;padding:1px 6px;border-radius:6px}
.cat{font-size:.74rem;font-weight:800;color:#fff;background:var(--c);padding:2px 9px;border-radius:999px;white-space:nowrap}
.stat{white-space:nowrap;font-weight:700;font-size:.8rem}
.s-dirty .stat{color:#ef4444}.s-ahead .stat{color:#f97316}.s-synced .stat{color:#10b981}.s-norepo .stat{color:#eab308}.s-local .stat{color:#94a3b8}
.ver{font-family:ui-monospace,monospace;color:var(--sky);font-weight:700;white-space:nowrap}
.date{white-space:nowrap}.date .ago{display:block;color:var(--sub);font-size:.7rem}.date.stale{color:#ef4444}
.todo{font-size:.8rem;line-height:1.4}.todo.pending{color:#b45309;font-weight:600}.todo.ok{color:#94a3b8}
@media(prefers-color-scheme:dark){.todo.pending{color:#fbbf24}}
.note{font-size:.78rem;color:var(--sub);line-height:1.45;min-width:230px;max-width:340px}
.url a{color:var(--sky);text-decoration:none;font-weight:600;font-size:.76rem;word-break:break-all}
.url a:hover{text-decoration:underline}
tr.s-dirty td,tr.s-ahead td{background:rgba(239,68,68,.045)}
.foot{color:var(--sub);font-size:.78rem;margin-top:20px;line-height:1.7}
.legend{display:flex;gap:14px;flex-wrap:wrap;margin-top:6px}
</style></head><body><div class="wrap">
<h1>📊 App 管理儀表板</h1>
<div class="sub">共 ${rows.length} 支（英語 ${eng.length}／其他 ${other.length}）　·　產生 ${fmtD(now.toISOString())} ${String(now.getHours()).padStart(2,"0")}:${String(now.getMinutes()).padStart(2,"0")}　·　按「重新整理.bat」更新　·　待辦改 todos.json</div>

<h2>📚 英語 App　<span style="font-size:.8rem;font-weight:400;color:var(--sub)">${engDirty?`🔴 ${engDirty} 支需版控處理・`:""}${engPending?`⏳ ${engPending} 支有內容待辦`:"全部無待辦 ✅"}</span></h2>
<div class="sum">
  <div class="pill">⏳ <b>${engPending}</b> 有待辦</div>
  <div class="pill">🟢 <b>${eng.filter(r=>r.status==="synced").length}</b> 已同步</div>
  <div class="pill">🔴 <b>${eng.filter(r=>r.status==="dirty").length}</b> 需提交</div>
</div>
${table(eng,true)}

<h2>🗂️ 其他 App</h2>
${table(other,false)}

<div class="foot">
<b>版控狀態：</b>
<div class="legend"><span>🔴 有未提交變更</span><span>🟠 已提交未推送</span><span>🟡 沒設遠端</span><span>🟢 已同步</span><span>⚪ 無 git</span></div>
<div style="margin-top:6px">「內容待辦」＝這支 App 內容/功能還缺什麼（來自 todos.json，可自行編輯）；⏳=有待辦、✅=無。版控超過 30 天標紅。</div>
</div>
</div></body></html>`;

fs.writeFileSync(OUT,html);
console.log("已產生:",OUT);
console.log(`英語 App ${eng.length} 支｜有待辦 ${engPending}｜需版控處理 ${engDirty}`);
eng.forEach(r=>console.log(`  [${r.cat}] ${badge[r.status][0]} ${r.name.padEnd(10)} ${(r.ver||"—").padEnd(14)} ${r.todo?"⏳ "+r.todo:"✅"}`));
console.log("其他:",other.map(r=>badge[r.status][0]+r.name).join("  "));
