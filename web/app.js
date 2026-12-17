const S = {
  wl: {groups:[], stocks:[]},
  quotes: [], fields: [],
  group: 'all', selected: '', history: []
};

const $ = id => document.getElementById(id);
const api = (p, o) => fetch(p, o).then(r => r.json());

function fmt(v, key) {
  if (v === '' || v === undefined || v === null) return '—';
  const n = parseFloat(v);
  if (isNaN(n)) return v;
  if (['change','price','open','high','low','prev_close','avg_price'].includes(key)) return n.toFixed(2);
  if (['amount'].includes(key)) return (n/1e8).toFixed(2) + '亿';
  if (['total_market_cap'].includes(key)) return Number(n).toLocaleString('zh-CN');
  return String(Math.abs(n) >= 1000 ? Math.round(n) : n);
}
function cls(v){ const n=parseFloat(v); return isNaN(n)||n===0?'flat':n>0?'up':'down'; }
function sign(v){ const n=parseFloat(v); return isNaN(n)?'—':(n>0?'+':'')+n; }

const COLS = [
  {k:'name',t:'名称'}, {k:'code',t:'代码'}, {k:'price',t:'现价'},
  {k:'change_percent',t:'涨跌幅'}, {k:'change',t:'涨跌额'}, {k:'turnover_rate',t:'换手%'},
  {k:'volume_ratio',t:'量比'}, {k:'amount',t:'成交额'}, {k:'pe_ratio',t:'PE'},
  {k:'pb_ratio',t:'PB'}, {k:'_groups',t:'分组'}, {k:'chg_5d',t:'5日%'}, {k:'chg_20d',t:'20日%'}, {k:'chg_ytd',t:'年内%'}
];

// 一只自选股可同时属于多个分组：stock.group 存逗号分隔的 group id（兼容旧单值）
function stockGroups(s){ return String((s&&s.group)||'').split(',').map(x=>x.trim()).filter(Boolean); }
function inGroup(s,gid){ return gid==='all' || stockGroups(s).indexOf(gid)>=0; }
function joinGroups(arr){ return [...new Set(arr)].join(','); }
function groupName(id){ const g=S.wl.groups.find(x=>x.id===id); return g?g.name:id; }
function groupNames(s){ return stockGroups(s).map(groupName); }

async function loadWatchlist(){
  S.wl = await api('/api/watchlist');
  renderGroups(); renderSideStocks();
}
async function loadHistory(){ S.history = await api('/api/history'); }
async function loadPending(){
  const p = await api('/api/pending');
  $('queueNote').style.display = p.length ? 'block' : 'none';
  if (p.length) $('queueNote').textContent = `待处理队列：${p.length} 项。请在 WorkBuddy 对话中说明“处理盯盘分析队列”，我将读取并写回结果。`;
}

async function refreshQuotes(){
  setStatus('拉取中', true);
  const codes = S.wl.stocks.map(s=>s.code).join(',');
  if(!codes){ S.quotes=[]; renderTable(); setStatus('无自选'); return; }
  const r = await api('/api/quote?codes='+encodeURIComponent(codes));
  S.quotes = r.rows || []; S.fields = r.fields || [];
  renderTable();
  const t = S.quotes[0]?.time || '';
  $('quoteTime').textContent = t ? '行情时间 '+t : '';
  setStatus('已更新 '+new Date().toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}));
}
function setStatus(t, live){ $('statusText').textContent=t; $('dot').classList.toggle('live', !!live); }

function visibleStocks(){
  return S.group==='all' ? S.wl.stocks : S.wl.stocks.filter(s=>inGroup(s,S.group));
}
function quoteOf(code){ return S.quotes.find(q=>q.code===code) || {}; }

function renderGroups(){
  const el = $('groupList');
  el.innerHTML = '';
  const all = document.createElement('div');
  all.className = 'group-item'+(S.group==='all'?' active':'');
  all.innerHTML = `<span>全部自选</span><span class="cnt">${S.wl.stocks.length}</span>`;
  all.onclick = ()=>{ S.group='all'; renderGroups(); renderSideStocks(); renderTable(); };
  el.appendChild(all);
  S.wl.groups.forEach(g=>{
    const c = S.wl.stocks.filter(s=>inGroup(s,g.id)).length;
    const d = document.createElement('div');
    d.className='group-item'+(S.group===g.id?' active':'');
    d.innerHTML=`<span>${escapeHtml(g.name)}</span><span class="cnt">${c}</span>`;
    d.onclick=()=>{ S.group=g.id; renderGroups(); renderSideStocks(); renderTable(); };
    el.appendChild(d);
  });
}
function renderSideStocks(){
  const el=$('stockList'); el.innerHTML='';
  $('sideCount').textContent = S.wl.stocks.length;
  const list = visibleStocks();
  if(!list.length){ el.innerHTML='<div style="font-size:11px;color:var(--faint);padding:8px">暂无自选股</div>'; return; }
  list.forEach(s=>{
    const q=quoteOf(s.code), cp=q.change_percent||'';
    const showTags=S.group==='all'&&S.wl.groups.length>1;
    const gs=showTags?stockGroups(s):[];
    const tags=gs.length?`<div class="gtags">${gs.map(k=>`<span class="gtag">${escapeHtml(groupName(k))}</span>`).join('')}</div>`:'';
    const delTitle=S.group==='all'?'移除自选':'从当前分组移出';
    const d=document.createElement('div');
    d.className='stock-item'+(S.selected===s.code?' active':'');
    d.innerHTML=`<div class="info"><span class="nm">${escapeHtml(q.name||s.name)}</span><span class="cd">${s.code}</span>${tags}</div>
      <div><div class="px ${cls(cp)}">${fmt(q.price,'price')}</div>
      <div class="chg ${cls(cp)}">${cp!==''?sign(parseFloat(cp))+'%':'—'}</div></div>
      <span class="del" title="${delTitle}">×</span>`;
    d.onclick=async(e)=>{
      if(e.target.classList.contains('del')){ await removeStock(s.code); return; }
      selectStock(s.code);
    };
    el.appendChild(d);
  });
}
function renderTable(){
  $('tableHead').innerHTML = COLS.map(c=>`<th>${c.t}</th>`).join('');
  const body=$('quoteBody'); body.innerHTML='';
  const list=visibleStocks();
  if(!list.length){ body.innerHTML=`<tr><td colspan="${COLS.length}" class="empty">添加自选股后显示行情</td></tr>`; return; }
  list.forEach(s=>{
    const q=quoteOf(s.code);
    const tr=document.createElement('tr');
    if(S.selected===s.code) tr.className='active';
    tr.innerHTML=COLS.map(c=>{
      if(c.k==='name') return `<td class="name">${escapeHtml(q.name||s.name)}</td>`;
      if(c.k==='code') return `<td class="code">${s.code}</td>`;
      if(c.k==='_groups') return `<td class="code">${escapeHtml(groupNames(s).join(' / ')||'—')}</td>`;
      if(c.k==='change_percent') return `<td class="${cls(q.change_percent)}">${q.change_percent!==''?sign(parseFloat(q.change_percent))+'%':'—'}</td>`;
      if(c.k==='change') return `<td class="${cls(q.change)}">${q.change!==''?sign(parseFloat(q.change)):'—'}</td>`;
      return `<td class="${cls(q[c.k])}">${fmt(q[c.k],c.k)}</td>`;
    }).join('');
    tr.onclick=()=>selectStock(s.code);
    body.appendChild(tr);
  });
}

function selectStock(code){
  S.selected=code;
  renderSideStocks(); renderTable(); renderSelected();
}
function renderSelected(){
  const q=quoteOf(S.selected);
  const s=S.wl.stocks.find(x=>x.code===S.selected);
  const bar=$('selectedBar');
  if(!S.selected || !s){ bar.innerHTML='<span class="meta">请先在左侧或行情表中选择一只股票</span>'; return; }
  bar.innerHTML=`<span class="nm">${escapeHtml(q.name||s.name)}</span>
    <span class="cd" style="color:var(--faint)">${s.code}</span>
    <span class="meta">现价 ${fmt(q.price,'price')} · 涨跌幅 <b class="${cls(q.change_percent)}">${q.change_percent!==''?sign(parseFloat(q.change_percent))+'%':'—'}</b> · PE ${fmt(q.pe_ratio,'pe_ratio')} · PB ${fmt(q.pb_ratio,'pb_ratio')}</span>`;
  const h=S.history.find(x=>x.code===S.selected);
  if(h && h.result){ showResult(h); }
  else $('resultBox').style.display='none';
}

const CHIPS=[
  '从价值投资角度分析估值是否合理',
  '梳理近期上涨/下跌的核心驱动因素',
  '列出关键财务与经营风险点',
  '与同行业龙头做横向对比',
  '说明还需要补充哪些数据才能判断'
];
function renderChips(){
  $('reqChips').innerHTML=CHIPS.map((c,i)=>`<span class="chip" data-i="${i}">${c}</span>`).join('');
  $('reqChips').querySelectorAll('.chip').forEach(el=>{
    el.onclick=()=>{
      const t=CHIPS[el.dataset.i];
      const box=$('reqInput');
      box.value = box.value ? box.value+'；'+t : t;
      box.focus();
    };
  });
}

function escapeHtml(s){ return String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }
function simpleMd(text){
  let h=escapeHtml(text);
  h=h.replace(/^### (.+)$/gm,'<h4>$1</h4>').replace(/^## (.+)$/gm,'<h4>$1</h4>');
  h=h.replace(/\*\*(.+?)\*\*/g,'<strong>$1</strong>');
  h=h.replace(/^\d+\. (.+)$/gm,'<li>$1</li>').replace(/^- (.+)$/gm,'<li>$1</li>');
  h=h.split(/\n\n+/).map(b=>{
    if(b.startsWith('<h4>')||b.startsWith('<li>')) return b;
    return '<p>'+b.replace(/\n/g,'<br>')+'</p>';
  }).join('');
  return h;
}
function showResult(h){
  $('resultBox').style.display='block';
  $('resultMeta').textContent=(h.name||h.code)+' · '+h.created_at;
  $('resultBody').innerHTML=simpleMd(h.result);
}

async function addStock(){
  const inp=$('addCodeInput'); let input=inp.value.trim().toLowerCase();
  if(!input){ return; }
  if(!/^(sh|sz|hk|us)\d{4,6}$/.test(input) && !/^us[A-Z]/.test(input)){
    alert('代码格式示例：sh600519 / sz002594'); return;
  }
  // 纠正错误市场前缀（如 sh002594 -> sz002594）
  const m=input.match(/^(sh|sz|hk|us)(.+)$/);
  if(m && m[1]!=='hk' && m[1]!=='us'){
    const p=/^(6|9)/.test(m[2])?'sh':/^(0|3)/.test(m[2])?'sz':m[1];
    input=p+m[2];
  }
  const code=input;
  const cur=S.group!=='all'?S.group:'';
  const exist=S.wl.stocks.find(s=>s.code===code);
  if(exist){
    if(!cur){ alert('该股已在自选中；如需加入其他分组，请先点击左侧目标分组，再添加该代码'); return; }
    const gs=stockGroups(exist);
    if(gs.includes(cur)){ alert('该股已在当前分组中'); return; }
    exist.group=joinGroups([...gs,cur]);
    await saveWl(); inp.value=''; renderGroups(); renderSideStocks(); renderTable();
    return;
  }
  const r=await api('/api/quote?codes='+encodeURIComponent(code));
  const name=r.rows?.[0]?.name || code;
  const g=cur||(S.wl.groups[0]?.id||'');
  S.wl.stocks.push({code,name,group:g});
  await saveWl(); inp.value='';
  await refreshQuotes(); renderSideStocks();
}
async function removeStock(code){
  const s=S.wl.stocks.find(x=>x.code===code);
  if(!s) return;
  if(S.group!=='all' && inGroup(s,S.group)){
    const rest=stockGroups(s).filter(k=>k!==S.group);
    if(rest.length){
      s.group=joinGroups(rest);
      await saveWl(); renderGroups(); renderSideStocks(); renderTable();
      return;
    }
    if(!confirm(`「${s.name||s.code}」仅属于当前分组，将从自选中彻底移除，确定？`)) return;
  }
  S.wl.stocks=S.wl.stocks.filter(s=>s.code!==code);
  if(S.selected===code){ S.selected=''; renderSelected(); }
  await saveWl(); renderGroups(); renderSideStocks(); renderTable();
}
async function addGroup(){
  const inp=$('newGroupInput'), name=inp.value.trim();
  if(!name) return;
  if(S.wl.groups.some(g=>g.name===name)){ alert('分组已存在'); return; }
  S.wl.groups.push({id:'g'+Date.now().toString(36),name});
  await saveWl(); inp.value=''; renderGroups();
}
async function saveWl(){ await api('/api/watchlist',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(S.wl)}); }

async function submitAnalyze(){
  if(!S.selected){ alert('请先选择股票'); return; }
  const req=$('reqInput').value.trim();
  if(!req){ alert('请输入分析需求'); return; }
  const q=quoteOf(S.selected);
  await api('/api/analyze',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({code:S.selected,name:q.name||S.selected,quote:q,requirement:req})});
  $('reqInput').value='';
  await loadPending();
  alert('已提交分析队列。请在 WorkBuddy 对话中说明“处理盯盘分析队列”，我将读取并写回结果。');
}

$('refreshBtn').onclick=refreshQuotes;
$('addStockBtn').onclick=addStock;
$('addGroupBtn').onclick=addGroup;
$('analyzeBtn').onclick=submitAnalyze;
$('addCodeInput').addEventListener('keydown',e=>{if(e.key==='Enter')addStock();});
$('newGroupInput').addEventListener('keydown',e=>{if(e.key==='Enter')addGroup();});

(async function init(){
  renderChips();
  await loadWatchlist();
  await loadHistory();
  await loadPending();
  await refreshQuotes();
  if(S.wl.stocks.length) selectStock(S.wl.stocks[0].code);
  setInterval(refreshQuotes, 60000);
})();
