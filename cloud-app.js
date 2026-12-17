const $ = id => document.getElementById(id);
const CLOUD = (typeof WorkBuddyCloud !== 'undefined')
  ? WorkBuddyCloud.createWorkBuddyCloud({ endpoint: publicConfig.endpoint, publishableKey: publicConfig.publishableKey })
  : null;

const DEMO = (typeof location !== 'undefined') &&
  /^(127\.0\.0\.1|localhost)$/.test(location.hostname || '');

const STATE = {
  groups: [], stocks: [], history: [], quotes: {}, group: 'all', selected: '', model: null,
  minutes: {}, prevClose: {}, bench: {}, market: {}, resonance: {}, alpha: {}, status: {},
  view: 'group', failCount: 0, lastSnapAt: 0, lastMinAt: 0, timerSnap: null, timerMin: null
};

const INDEX_CODES = [
  {code:'sh000001',name:'上证'},{code:'sz399001',name:'深成'},
  {code:'sz399006',name:'创业板'},{code:'sh000300',name:'沪深300'}
];
const RES_W = {D:0.25,S:0.30,V:0.15,B:0.15,M:0.15};
const ALPHA_TH = 1.5, VR_CONFIRM = 1.2, MIN_SAMPLE = 30, MIN_VALID = 3;

const SYSTEM_PROMPT = [
  '你是一名严谨的证券信息整理助手。',
  '严格要求：',
  '1. 只基于用户提供的行情数据与公开事实做客观整理、多空事实呈现与风险提示。',
  '2. 禁止出现"买入""卖出""推荐""目标价""建议操作""稳赚"等措辞，禁止给出任何买卖结论或点位。',
  '3. 结论必须由用户自行作出；凡涉及判断，使用"需关注""可能""取决于"等中性表述。',
  '4. 明确说明数据可能存在延迟或误差，以交易所与上市公司披露为准。',
  '5. 输出使用中文、分级标题与要点，末尾附一句"本内容不构成投资建议"。'
].join(' ');

const CHIPS = [
  '从价值投资角度梳理当前估值水平与关键风险点',
  '梳理近期上涨/下跌的客观驱动因素',
  '列出需要补充哪些数据才能进一步判断',
  '与同行业公司做公开数据横向对比',
  '整理技术面与资金面的客观指标'
];
const COLS = [
  {k:'name',t:'名称'},{k:'code',t:'代码'},{k:'price',t:'现价'},{k:'change_percent',t:'涨跌幅'},
  {k:'change',t:'涨跌额'},{k:'turnover_rate',t:'换手%'},{k:'volume_ratio',t:'量比'},
  {k:'amount',t:'成交额'},{k:'pe_ratio',t:'PE'},{k:'pb_ratio',t:'PB'},{k:'_groups',t:'分组'}
];

function esc(s){return String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))}

// 一只自选股可同时属于多个分组：watch_stocks.group_key 存逗号分隔的 gkey 列表（兼容旧单值）
function stockGroups(s){return String((s&&s.group_key)||'').split(',').map(x=>x.trim()).filter(Boolean)}
function inGroup(s,gkey){return gkey==='all'||stockGroups(s).indexOf(gkey)>=0}
function joinGroups(arr){return Array.from(new Set(arr)).join(',')}
function groupName(k){const g=STATE.groups.find(x=>x.gkey===k);return g?g.name:k}
function groupNames(s){return stockGroups(s).map(groupName)}
function nf(v,k){if(v===''||v==null)return '—';const n=parseFloat(v);if(isNaN(n))return v;
  if(['price','change','open','high','low'].includes(k))return n.toFixed(2);
  if(k==='amount')return (n/1e8).toFixed(2)+'亿';return String(n)}
function cl(v){const n=parseFloat(v);return isNaN(n)||n===0?'flat':n>0?'up':'down'}
function sg(v){const n=parseFloat(v);return isNaN(n)?'—':(n>0?'+':'')+n}

function authMsg(t,ok){const e=$('authMsg');e.textContent=t;e.className='auth-msg'+(ok?' ok':'')}
function setStatus(t,live){$('statusText').textContent=t;$('dot').classList.toggle('live',!!live)}
function formVal(form,f){const el=form.querySelector('[data-f="'+f+'"]');return el?el.value.trim():''}

function switchTab(tab){
  document.querySelectorAll('.tab').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));
  ['login','otp','signup','reset'].forEach(t=>{$(''+t+'Form').style.display = t===tab?'flex':'none'});
  authMsg('');
}

function wireAuth(){
  document.querySelectorAll('.tab').forEach(b=>b.onclick=()=>switchTab(b.dataset.tab));

  $('loginForm').onsubmit=async e=>{e.preventDefault();authMsg('登录中…');
    const r=await CLOUD.auth.signInWithPassword({email:formVal(e.target,'email'),password:formVal(e.target,'password')});
    if(r.error){authMsg('账号或密码错误');return} await enterApp()};

  const otpState={verificationId:'',isExisting:false};
  $('otpForm').querySelector('[data-act="sendotp"]').onclick=async()=>{
    const email=formVal($('otpForm'),'email');if(!email){authMsg('请填写邮箱');return}
    authMsg('发送中…');const s=await CLOUD.auth.signInWithOtp({email});
    if(s.error){authMsg(s.error.message||'发送失败');return}
    if(s.data&&s.data.verify){otpState.verify=s.data.verify;authMsg('验证码已发送，请输入后点登录',true)}
    else if(s.data){otpState.verificationId=s.data.verificationId;authMsg('验证码已发送',true)}
  };
  $('otpForm').onsubmit=async e=>{e.preventDefault();
    try{
      let res;
      if(otpState.verify){res=await otpState.verify({token:formVal(e.target,'code')})}
      else{res=await CLOUD.auth.verifyOtp({verificationId:otpState.verificationId,token:formVal(e.target,'code')})}
      if(res&&res.error){authMsg(res.error.message||'验证失败');return}
      await enterApp();
    }catch(err){authMsg('验证失败，请检查验证码')}
  };

  const suState={verificationId:'',isExisting:false};
  $('signupForm').querySelector('[data-act="sendotp-signup"]').onclick=async()=>{
    const email=formVal($('signupForm'),'email');const pw=formVal($('signupForm'),'password');
    if(!email||!pw){authMsg('请填写邮箱与密码');return}
    authMsg('发送中…');const s=await CLOUD.auth.sendOtp({email});
    if(s.error){authMsg(s.error.message||'发送失败');return}
    suState.verificationId=s.data.verificationId;suState.isExisting=s.data.isExistingUser;
    authMsg('验证码已发送',true);
  };
  $('signupForm').onsubmit=async e=>{e.preventDefault();
    if(!suState.verificationId){authMsg('请先发送验证码');return}
    const r=await CLOUD.auth.verifyOtp({verificationId:suState.verificationId,token:formVal(e.target,'code'),
      email:formVal(e.target,'email'),password:suState.isExisting?undefined:formVal(e.target,'password')});
    if(r.error){authMsg(r.error.message||'注册失败');return}
    await enterApp();
  };

  const rsState={verificationId:''};
  $('resetForm').querySelector('[data-act="sendotp-reset"]').onclick=async()=>{
    const email=formVal($('resetForm'),'email');if(!email){authMsg('请填写邮箱');return}
    const s=await CLOUD.auth.resetPasswordForEmail(email);
    if(s.error){authMsg(s.error.message||'发送失败');return}
    rsState.verificationId=s.data.verificationId;authMsg('验证码已发送',true);
  };
  $('resetForm').onsubmit=async e=>{e.preventDefault();
    if(!rsState.verificationId){authMsg('请先发送验证码');return}
    const s=await CLOUD.auth.verifyOtp({verificationId:rsState.verificationId,token:formVal(e.target,'code')});
    if(s.error){authMsg(s.error.message||'验证失败');return}
    const r=await s.data.updateUser({nonce:formVal(e.target,'code'),password:formVal(e.target,'newpw')});
    if(r.error){authMsg(r.error.message||'重置失败');return}
    authMsg('密码已重置，请登录',true);switchTab('login');
  };

  $('logoutBtn').onclick=async()=>{await CLOUD.auth.signOut();$('appView').style.display='none';$('authView').style.display='flex'};
}

async function currentSession(){
  const {data,error}=await CLOUD.auth.getSession();
  return (!error&&data)?data:null;
}

async function enterApp(){
  const session=await currentSession();
  if(!session){$('authView').style.display='flex';$('appView').style.display='none';return}
  $('authView').style.display='none';$('appView').style.display='block';
  const u=(await CLOUD.auth.getUser()).data?.user;
  $('userEmail').textContent=u?.email||'已登录';
  setStatus('已连接云端',true);
  try{const m=await CLOUD.llm.models.list();STATE.model=(m||[]).find(x=>x.disabled!==true)||null}catch(e){STATE.model=null}
  await loadCloudData();
  recalcAll();renderMonitor();
  refreshQuotes();
  refreshMinutes();
  startMonitorTimers();
}

async function loadCloudData(){
  setStatus('同步中',true);
  const g=await CLOUD.database.from('watch_groups').select('*').order('sort_order',{ascending:true});
  const s=await CLOUD.database.from('watch_stocks').select('*').order('sort_order',{ascending:true});
  const h=await CLOUD.database.from('analysis_history').select('*').order('created_at',{ascending:false}).limit(50);
  STATE.groups=g.data||[];STATE.stocks=s.data||[];STATE.history=h.data||[];
  if(g.error||s.error||h.error){setStatus('同步异常');return}
  // 自动纠正历史遗留的错误市场前缀（如 sh002261 -> sz002261）
  for(const st of STATE.stocks){
    const fixed=correctCode(st.code);
    if(fixed!==st.code){
      const r=await CLOUD.database.from('watch_stocks').update({code:fixed}).eq('id',st.id).select();
      if(r.data&&r.data.length){st.code=fixed}
    }
  }
  if(STATE.groups.length===0&&STATE.stocks.length===0){await seedDefaults()}
  renderGroups();renderSideStocks();renderTable();renderHistory();renderSelected();
  setStatus('已同步 '+new Date().toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}),true);
}

async function seedDefaults(){
  const gs=[{gkey:'core',name:'核心持仓',sort_order:1},{gkey:'watch',name:'重点关注',sort_order:2}];
  const r=await CLOUD.database.from('watch_groups').insert(gs).select();
  if(r.data){
    STATE.groups=r.data;
    const ss=[['sz002594','比亚迪','core'],['sz300124','汇川技术','core'],['sz002050','三花智控','core'],
      ['sh600989','宝丰能源','core'],['sh603986','兆易创新','watch'],['sh688111','金山办公','watch']]
      .map((x,i)=>({code:x[0],name:x[1],group_key:x[2],sort_order:i+1}));
    const r2=await CLOUD.database.from('watch_stocks').insert(ss).select();
    if(r2.data)STATE.stocks=r2.data;
  }
}

function visibleStocks(){return STATE.group==='all'?STATE.stocks:STATE.stocks.filter(s=>inGroup(s,STATE.group))}
function quoteOf(code){return STATE.quotes[code]||{}}

function renderGroups(){
  const el=$('groupList');el.innerHTML='';
  const badge=r=>{if(!r||r.score==null)return '';
    const c=r.score>=75?'b-strong':r.score>=55?'b-mid':r.score>=35?'b-weak':'b-none';
    return '<span class="rbadge '+c+'">'+r.score.toFixed(0)+'</span>'};
  const pick=k=>{STATE.group=k;renderGroups();renderSideStocks();renderTable();recalcAll();renderMonitor()};
  const all=document.createElement('div');all.className='group-item'+(STATE.group==='all'?' active':'');
  all.innerHTML='<span>全部自选'+badge(STATE.resonance.all)+'</span><span class="cnt">'+STATE.stocks.length+'</span>';
  all.onclick=()=>pick('all');el.appendChild(all);
  STATE.groups.forEach(g=>{
    const c=STATE.stocks.filter(s=>inGroup(s,g.gkey)).length;
    const d=document.createElement('div');d.className='group-item'+(STATE.group===g.gkey?' active':'');
    d.innerHTML='<span>'+esc(g.name)+badge(STATE.resonance[g.gkey])+'</span><span class="cnt">'+c+'</span>';
    d.onclick=()=>pick(g.gkey);el.appendChild(d);
  });
}
function renderSideStocks(){
  const el=$('stockList');el.innerHTML='';$('sideCount').textContent=STATE.stocks.length;
  const list=visibleStocks();
  if(!list.length){el.innerHTML='<div style="font-size:11px;color:var(--faint);padding:8px">暂无自选股</div>';return}
  list.forEach(s=>{
    const q=quoteOf(s.code),cp=q.change_percent||'';
    const showTags=STATE.group==='all'&&STATE.groups.length>1;
    const gs=showTags?stockGroups(s):[];
    const tags=gs.length?'<div class="gtags">'+gs.map(k=>'<span class="gtag">'+esc(groupName(k))+'</span>').join('')+'</div>':'';
    const delTitle=STATE.group==='all'?'移除自选':'从当前分组移出';
    const d=document.createElement('div');d.className='stock-item'+(STATE.selected===s.code?' active':'');
    d.innerHTML='<div class="info"><span class="nm">'+esc(q.name||s.name)+'</span><span class="cd">'+s.code+'</span>'+tags+'</div>'+
      '<div><div class="px '+cl(cp)+'">'+nf(q.price,'price')+'</div><div class="chg '+cl(cp)+'">'+(cp!==''?sg(parseFloat(cp))+'%':'—')+'</div></div><span class="del" title="'+delTitle+'">×</span>';
    d.onclick=async ev=>{if(ev.target.classList.contains('del')){await removeStock(s);return}selectStock(s.code)};
    el.appendChild(d);
  });
}
function renderTable(){
  $('tableHead').innerHTML=COLS.map(c=>'<th>'+c.t+'</th>').join('');
  const body=$('quoteBody');body.innerHTML='';const list=visibleStocks();
  if(!list.length){body.innerHTML='<tr><td colspan="'+COLS.length+'" class="empty">添加自选股后显示行情</td></tr>';return}
  list.forEach(s=>{
    const q=quoteOf(s.code),tr=document.createElement('tr');if(STATE.selected===s.code)tr.className='active';
    tr.innerHTML=COLS.map(c=>{
      if(c.k==='name')return '<td class="name">'+esc(q.name||s.name)+'</td>';
      if(c.k==='code')return '<td class="code">'+s.code+'</td>';
      if(c.k==='_groups')return '<td class="code">'+esc(groupNames(s).join(' / ')||'—')+'</td>';
      if(c.k==='change_percent')return '<td class="'+cl(q.change_percent)+'">'+(q.change_percent!==''?sg(parseFloat(q.change_percent))+'%':'—')+'</td>';
      if(c.k==='change')return '<td class="'+cl(q.change)+'">'+(q.change!==''?sg(parseFloat(q.change)):'—')+'</td>';
      return '<td class="'+cl(q[c.k])+'">'+nf(q[c.k],c.k)+'</td>';
    }).join('');
    tr.onclick=()=>selectStock(s.code);body.appendChild(tr);
  });
}

function parseQt(code,txt){
  const f=txt.split('~');if(f.length<40)return null;
  let tm=f[30]||'';if(tm.length>=14)tm=tm.slice(0,4)+'-'+tm.slice(4,6)+'-'+tm.slice(6,8)+' '+tm.slice(8,10)+':'+tm.slice(10,12);
  return {code:code,name:f[1],price:f[3],prev_close:f[4],open:f[5],volume:f[6],change:f[31],change_percent:f[32],
    high:f[33],low:f[34],amount:String((parseFloat(f[37])||0)*10000),turnover_rate:f[38],pe_ratio:f[39],
    total_market_cap:f[45],pb_ratio:f[46],volume_ratio:f[49],time:tm};
}

// 名称/代码 -> 标准代码（腾讯搜索接口，GBK，返回 v_hint="市场~代码~\\u名称~拼音~类型^..."）
function searchSymbol(q){
  return new Promise(resolve=>{
    try{delete window.v_hint}catch(e){window.v_hint=undefined}
    const sc=document.createElement('script');sc.charset='GBK';
    sc.src='https://smartbox.gtimg.cn/s3/?q='+encodeURIComponent(q)+'&t=all&_='+Date.now();
    sc.onload=()=>{
      const raw=window.v_hint;try{delete window.v_hint}catch(e){window.v_hint=undefined}sc.remove();
      if(!raw||raw==='N'){resolve([]);return}
      const list=String(raw).split('^').map(x=>{
        const p=x.split('~');
        let nm=p[2]||'';try{nm=JSON.parse('"'+nm+'"')}catch(e){}
        return {code:(p[0]||'')+(p[1]||''),name:nm,type:p[4]||''};
      });
      resolve(list);
    };
    sc.onerror=()=>{sc.remove();resolve([])};
    document.head.appendChild(sc);
  });
}

// 把用户输入（名称/6位代码/带前缀代码）解析为 {code,name}；返回 null 表示无法识别
async function resolveInput(input){
  let s=String(input||'').trim();if(!s)return null;
  s=s.toLowerCase().replace(/\s+/g,'');
  if(/^(sh|sz|hk|us)\d{4,6}$/.test(s)||/^us[a-z.]+$/.test(s)){return {code:s,name:''}}
  if(/^\d{6}$/.test(s)){
    const prefix=/^(6|9)/.test(s)?'sh':/^(0|3)/.test(s)?'sz':'';
    return {code:(prefix||'sh')+s,name:''};
  }
  const list=await searchSymbol(s);
  if(!list.length)return null;
  const aStock=list.find(x=>x.type==='GP-A')||list.find(x=>/^(sh|sz)\d{6}$/.test(x.code))||list[0];
  return {code:aStock.code,name:aStock.name};
}

// 依据代码首位推断正确市场前缀，修正错误前缀（如 sh002261 -> sz002261）
function correctCode(code){
  const m=String(code||'').match(/^(sh|sz|hk|us)(.+)$/);if(!m)return code;
  const prefix=m[1],num=m[2];
  if(prefix==='hk'||prefix==='us')return code;
  const right=/^(6|9)/.test(num)?'sh':/^(0|3)/.test(num)?'sz':prefix;
  return right===prefix?code:right+num;
}
function refreshQuotes(){
  const codes=STATE.stocks.map(s=>s.code);
  if(!codes.length){STATE.quotes={};renderTable();renderSideStocks();renderSelected();return}
  document.querySelectorAll('script.qt').forEach(s=>s.remove());
  let ok=0,fail=0;
  codes.forEach(code=>{
    try{delete window['v_'+code]}catch(e){window['v_'+code]=undefined}
    const sc=document.createElement('script');sc.className='qt';sc.charset='GBK';
    sc.src='https://qt.gtimg.cn/q='+code+'&r='+Date.now();
    sc.onload=async()=>{
      const raw=window['v_'+code];
      try{delete window['v_'+code]}catch(e){window['v_'+code]=undefined}
      if(raw&&parseQt(code,raw)){
        const q=parseQt(code,raw);STATE.quotes[code]=q;ok++;
        // 用行情返回的权威名称回填云端 stock.name（若缺失或仍是代码）
        const st=STATE.stocks.find(x=>x.code===code);
        if(st&&q.name&&(!st.name||st.name===st.code)){
          st.name=q.name;
          if(!DEMO)CLOUD.database.from('watch_stocks').update({name:q.name}).eq('id',st.id);
        }
        $('quoteTime').textContent='行情时间 '+(q.time||'');
      }else{fail++}
      if(ok+fail===codes.length){
        renderTable();renderSideStocks();renderSelected();
        STATE.lastSnapAt=Date.now();STATE.failCount=fail?STATE.failCount+1:0;
        if(STATE.failCount>=3)setStatus('数据延迟（连续 '+STATE.failCount+' 次不完整）');
        else setStatus(fail?'部分行情不可用（'+fail+'只）':'行情已刷新',true);
        if(fail)$('quoteTime').textContent='有 '+fail+' 只未取到行情，请检查代码/市场是否正确';
        loadMarket(()=>{recalcAll();renderMonitor()});
      }
    };
    sc.onerror=()=>{fail++;if(ok+fail===codes.length){renderTable();setStatus('行情加载失败，请稍后重试')}};
    document.head.appendChild(sc);
  });
}

function selectStock(code){
  STATE.selected=code;
  renderSideStocks();renderTable();renderSelected();
  if(STATE.view==='group'){drawMinuteChart();renderCompareTable()}
}
function renderSelected(){
  const s=STATE.stocks.find(x=>x.code===STATE.selected),q=quoteOf(STATE.selected),bar=$('selectedBar');
  if(!s){bar.innerHTML='<span class="meta">请先选择一只自选股</span>';$('resultBox').style.display='none';return}
  bar.innerHTML='<span class="nm">'+esc(q.name||s.name)+'</span><span style="color:var(--faint)">'+s.code+'</span>'+
    '<span class="meta">现价 '+nf(q.price,'price')+' · 涨跌幅 <b class="'+cl(q.change_percent)+'">'+(q.change_percent!==''?sg(parseFloat(q.change_percent))+'%':'—')+'</b> · PE '+nf(q.pe_ratio,'pe_ratio')+' · PB '+nf(q.pb_ratio,'pb_ratio')+'</span>';
  const h=STATE.history.find(x=>x.code===STATE.selected&&x.result);
  if(h){$('resultBox').style.display='block';$('resultMeta').textContent=(h.name||h.code)+' · '+fmtTime(h.created_at);$('resultBody').textContent=h.result}
  else $('resultBox').style.display='none';
}
function fmtTime(t){if(!t)return '';const d=new Date(t);return isNaN(d)?String(t):d.toLocaleString('zh-CN')}

function renderHistory(){
  const el=$('histList');$('histCount').textContent=STATE.history.length+' 条';
  el.innerHTML='';if(!STATE.history.length){el.innerHTML='<div class="empty">暂无分析记录</div>';return}
  STATE.history.forEach(h=>{
    const d=document.createElement('div');d.className='hist-item';
    d.innerHTML='<div><div class="ht">'+esc(h.name||h.code)+' · '+esc((h.requirement||'').slice(0,40))+'</div><div class="hm">'+fmtTime(h.created_at)+'</div></div><button class="sm">查看</button>';
    d.onclick=()=>{selectStock(h.code);$('resultBox').style.display='block';$('resultMeta').textContent=(h.name||h.code)+' · '+fmtTime(h.created_at);$('resultBody').textContent=h.result||''};
    el.appendChild(d);
  });
}

function renderChips(){
  $('reqChips').innerHTML=CHIPS.map((c,i)=>'<span class="chip" data-i="'+i+'">'+c+'</span>').join('');
  $('reqChips').querySelectorAll('.chip').forEach(el=>el.onclick=()=>{
    const b=$('reqInput'),t=CHIPS[el.dataset.i];b.value=b.value?b.value+'；'+t:t;b.focus();
  });
}

async function addStock(){
  const inp=$('addCodeInput'),raw=inp.value.trim();if(!raw)return;
  const btn=$('addStockBtn');btn.disabled=true;btn.textContent='解析中';
  let resolved;
  try{resolved=await resolveInput(raw)}finally{btn.disabled=false;btn.textContent='添加'}
  if(!resolved){alert('无法识别「'+raw+'」，请输入股票名称或 6 位代码');return}
  const code=correctCode(resolved.code);
  const cur=STATE.group!=='all'?STATE.group:'';
  const exist=STATE.stocks.find(s=>s.code===code);
  if(exist){
    // 已在自选中：在具体分组下添加 = 追加该分组归属；在「全部自选」下无法判断目标分组
    if(!cur){alert('该股已在自选中；如需加入其他分组，请先点击左侧目标分组，再添加该代码/名称');return}
    const gs=stockGroups(exist);
    if(gs.indexOf(cur)>=0){alert('该股已在当前分组中');return}
    const next=joinGroups(gs.concat([cur]));
    if(!DEMO){
      const r=await CLOUD.database.from('watch_stocks').update({group_key:next}).eq('id',exist.id).select();
      if(r.error){alert('加入分组失败：'+(r.error.message||'请重试'));return}
    }
    exist.group_key=next;inp.value='';
    renderGroups();renderSideStocks();renderTable();recalcAll();renderMonitor();
    setStatus('已将「'+(exist.name||code)+'」加入「'+groupName(cur)+'」分组',true);
    return;
  }
  let name=resolved.name||'';
  if(!name){const list=await searchSymbol(code.slice(2));const hit=list.find(x=>x.code===code);if(hit)name=hit.name}
  const g=cur||(STATE.groups[0]?.gkey||'');
  const max=Math.max(0,...STATE.stocks.map(s=>s.sort_order||0));
  const row={code,name:name||code,group_key:g,sort_order:max+1};
  if(DEMO){row.id='demo-'+Date.now();STATE.stocks.push(row);demoFallback()}
  else{
    const r=await CLOUD.database.from('watch_stocks').insert(row).select();
    if(r.error){alert('添加失败：'+r.error.message);return}
    if(r.data)STATE.stocks.push(r.data[0]);
  }
  inp.value='';renderGroups();renderSideStocks();renderTable();refreshQuotes();renderMonitor();
  // 新加入的自选立即拉取分时，避免要等下一轮定时刷新
  fetchMinutes(code).then(md=>{
    if(!md)return;STATE.minutes[code]=md;
    if(code===STATE.selected){recalcAll();renderMonitor()}
  }).catch(()=>{});
}
async function removeStock(s){
  const cur=STATE.group;
  if(cur!=='all'&&inGroup(s,cur)){
    const rest=stockGroups(s).filter(k=>k!==cur);
    if(rest.length){
      // 仍属于其他分组：只移出当前分组，不删除自选
      if(!DEMO){
        const r=await CLOUD.database.from('watch_stocks').update({group_key:joinGroups(rest)}).eq('id',s.id).select();
        if(r.error){alert('移出分组失败：'+(r.error.message||'请重试'));return}
      }
      s.group_key=joinGroups(rest);
      renderGroups();renderSideStocks();renderTable();recalcAll();renderMonitor();
      setStatus('已从「'+groupName(cur)+'」移出（仍保留在其他分组）',true);
      return;
    }
    if(!confirm('「'+(s.name||s.code)+'」仅属于当前分组，将从自选中彻底移除，确定？'))return;
  }
  if(!DEMO){
    const r=await CLOUD.database.from('watch_stocks').delete().eq('id',s.id).select();
    if(r.error){alert('删除失败');return}
  }
  STATE.stocks=STATE.stocks.filter(x=>x.code!==s.code);
  if(STATE.selected===s.code){STATE.selected='';renderSelected()}
  renderGroups();renderSideStocks();renderTable();recalcAll();renderMonitor();
}
async function addGroup(){
  const inp=$('newGroupInput'),name=inp.value.trim();if(!name)return;
  if(STATE.groups.some(g=>g.name===name)){alert('分组已存在');return}
  const row={gkey:'g'+Date.now().toString(36),name:name,sort_order:STATE.groups.length+1};
  if(DEMO){STATE.groups.push(row)}
  else{
    const r=await CLOUD.database.from('watch_groups').insert(row).select();
    if(r.error){alert('创建失败');return}
    if(r.data)STATE.groups.push(r.data[0]);
  }
  inp.value='';renderGroups();renderMonitor();
}

async function analyze(){
  if(!STATE.selected){alert('请先选择股票');return}
  const req=$('reqInput').value.trim();if(!req){alert('请输入分析需求');return}
  if(!STATE.model){alert('暂无可用模型，请稍后再试');return}
  const s=STATE.stocks.find(x=>x.code===STATE.selected),q=quoteOf(STATE.selected);
  const dataText=JSON.stringify({名称:q.name||s.name,代码:s.code,现价:q.price,涨跌幅:q.change_percent,
    换手率:q.turnover_rate,量比:q.volume_ratio,市盈率:q.pe_ratio,市净率:q.pb_ratio,总市值亿:q.total_market_cap,
    时间:q.time},null,1);
  const prompt='【股票数据】\n'+dataText+'\n\n【用户需求】\n'+req+'\n\n请按你的职责做客观整理。';
  const btn=$('analyzeBtn');btn.disabled=true;btn.textContent='生成中…';
  $('resultBox').style.display='block';$('resultBody').textContent='';
  let answer='';
  try{
    const stream=CLOUD.llm.chat.completions.create({model:STATE.model.id,
      messages:[{role:'system',content:SYSTEM_PROMPT},{role:'user',content:prompt}],
      stream:true,stream_options:{include_usage:true}});
    for await(const chunk of stream){const d=chunk.choices[0]?.delta;if(d?.content){answer+=d.content;$('resultBody').textContent=answer}}
    const r=await CLOUD.database.from('analysis_history').insert({code:s.code,name:q.name||s.name,
      requirement:req,quote_json:q,result:answer,status:'done',done_at:new Date().toISOString()}).select();
    if(r.data)STATE.history.unshift(r.data[0]);
    renderHistory();$('resultMeta').textContent=(q.name||s.name)+' · 刚刚';
    $('reqInput').value='';setStatus('分析已存云端',true);
  }catch(err){$('resultBody').textContent=answer||'生成失败：'+(err?.error?.message||err?.message||'网络异常，请重试')}
  finally{btn.disabled=false;btn.textContent='生成分析'}
}

/* ==================== 行情监控模块 · 计算引擎 ==================== */

function clamp(x,lo,hi){return Math.max(lo,Math.min(hi,x))}
function mean(a){if(!a||!a.length)return 0;let s=0;for(const x of a)s+=x;return s/a.length}
function stddev(a){if(!a||a.length<2)return 0;const m=mean(a);let s=0;for(const x of a)s+=(x-m)*(x-m);return Math.sqrt(s/a.length)}
function corr(a,b){
  const n=Math.min(a.length,b.length);if(n<2)return 0;
  const ma=mean(a.slice(0,n)),mb=mean(b.slice(0,n));let num=0,da=0,db=0;
  for(let i=0;i<n;i++){const x=a[i]-ma,y=b[i]-mb;num+=x*y;da+=x*x;db+=y*y}
  const den=Math.sqrt(da*db);return den>0?num/den:0;
}
function isTradingNow(){
  const d=new Date(),day=d.getDay();if(day===0||day===6)return false;
  const t=d.getHours()*60+d.getMinutes();return (t>=570&&t<=690)||(t>=780&&t<=900);
}

// 分时数组 -> {code,date,prevClose,points:[{t,p,cv,ca}]}
function parseMinute(code,json){
  const node=json&&json.data&&json.data[code];
  if(!node||!node.data||!Array.isArray(node.data.data))return null;
  const qt=node.qt&&node.qt[code],prev=parseFloat(qt&&qt[4])||0,pts=[];
  node.data.data.forEach(line=>{
    const f=String(line).trim().split(/\s+/);if(f.length<3)return;
    const p=parseFloat(f[1]);if(!(p>0))return;
    pts.push({t:f[0],p,cv:parseFloat(f[2])||0,ca:parseFloat(f[3])||0});
  });
  return pts.length?{code,date:node.data.date||'',prevClose:prev,points:pts}:null;
}
async function fetchMinutes(code){
  const r=await fetch('https://web.ifzq.gtimg.cn/appstock/app/minute/query?code='+code+'&_='+Date.now(),{cache:'no-store'});
  if(!r.ok)throw new Error('http '+r.status);
  return parseMinute(code,await r.json());
}
function volSeries(points){
  const out=[];let prev=0;
  points.forEach(p=>{const d=p.cv-prev;out.push({t:p.t,v:d>0?d:0});prev=p.cv});return out;
}

// 大盘指数快照（GBK script 标签）
function loadMarket(cb){
  document.querySelectorAll('script.mkt').forEach(s=>s.remove());
  const codes=INDEX_CODES.map(x=>x.code);let done=0;
  codes.forEach(code=>{
    try{delete window['v_'+code]}catch(e){window['v_'+code]=undefined}
    const sc=document.createElement('script');sc.className='mkt';sc.charset='GBK';
    sc.src='https://qt.gtimg.cn/q='+code+'&r='+Date.now();
    const fin=()=>{const raw=window['v_'+code];try{delete window['v_'+code]}catch(e){window['v_'+code]=undefined}
      if(raw){const q=parseQt(code,raw);if(q)STATE.market[code]=q}
      sc.remove();if(++done===codes.length&&cb)cb()};
    sc.onload=fin;sc.onerror=()=>{sc.remove();if(++done===codes.length&&cb)cb()};
    document.head.appendChild(sc);
  });
}

// 状态: ok / delay / halt / nodata
function detectStatus(code){
  const q=STATE.quotes[code];if(!q||!(parseFloat(q.price)>0))return 'nodata';
  const t=String(q.time||''),dm=t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if(dm){
    const now=new Date(),qd=new Date(+dm[1],+dm[2]-1,+dm[3]);
    const today=new Date(now.getFullYear(),now.getMonth(),now.getDate());
    if(qd.getTime()<today.getTime())return 'halt';
    if(isTradingNow()){
      const hm=t.match(/(\d{2}):(\d{2})$/);
      if(hm){const ts=new Date(+dm[1],+dm[2]-1,+dm[3],+hm[1],+hm[2],0).getTime();
        if(Date.now()-ts>2*60*1000)return 'delay'}
    }
  }
  return 'ok';
}
function validStock(code){const s=detectStatus(code);return s==='ok'||s==='delay'}
function groupStocks(gkey){return STATE.stocks.filter(s=>validStock(s.code)&&inGroup(s,gkey))}

function groupChange(gkey){
  const list=groupStocks(gkey);if(!list.length)return null;
  const chs=list.map(s=>parseFloat(quoteOf(s.code).change_percent)).filter(x=>isFinite(x));
  return chs.length?mean(chs):null;
}
function groupSeries(gkey){
  const list=groupStocks(gkey);if(!list.length)return null;
  const maps=[];
  list.forEach(s=>{const md=STATE.minutes[s.code];if(!md||!(md.prevClose>0))return;
    const mp={};md.points.forEach(p=>{mp[p.t]=(p.p/md.prevClose-1)*100});maps.push(mp)});
  if(!maps.length)return null;
  const times=Object.keys(maps[0]).sort(),out=[];
  times.forEach(t=>{const vs=maps.map(m=>m[t]).filter(x=>x!==undefined&&isFinite(x));
    if(vs.length>=Math.max(1,Math.ceil(maps.length/2)))out.push({t,v:mean(vs)})});
  return out.length>=2?out:null;
}
function corrWithBench(code,gkey){
  const gs=groupSeries(gkey);if(!gs||gs.length<MIN_SAMPLE)return 0;
  const md=STATE.minutes[code];if(!md||!(md.prevClose>0))return 0;
  const mp={};md.points.forEach(p=>{mp[p.t]=(p.p/md.prevClose-1)*100});
  const a=[],b=[];gs.forEach(g=>{if(mp[g.t]!==undefined){a.push(mp[g.t]);b.push(g.v)}});
  return a.length>=MIN_SAMPLE?corr(a,b):0;
}

function calcResonance(gkey){
  const list=groupStocks(gkey),n=list.length;
  if(n<MIN_VALID)return {score:null,level:'样本不足',validCount:n};
  const gch=groupChange(gkey);if(gch===null)return {score:null,level:'无有效数据',validCount:0};
  const gs=groupSeries(gkey);
  const chs=list.map(s=>parseFloat(quoteOf(s.code).change_percent)).filter(x=>isFinite(x));
  if(!chs.length)return {score:null,level:'无有效数据',validCount:0};
  const up=chs.filter(x=>x>0).length,dn=chs.filter(x=>x<0).length;
  const D=Math.max(up,dn)/chs.length;
  let S=0.5;
  if(gs&&gs.length>=MIN_SAMPLE){
    const cs=[];
    list.forEach(s=>{const md=STATE.minutes[s.code];if(!md||!(md.prevClose>0))return;
      const mp={};md.points.forEach(p=>{mp[p.t]=(p.p/md.prevClose-1)*100});
      const a=[],b=[];gs.forEach(g=>{if(mp[g.t]!==undefined){a.push(mp[g.t]);b.push(g.v)}});
      if(a.length>=MIN_SAMPLE)cs.push(clamp(Math.max(0,corr(a,b)),0,1))});
    if(cs.length)S=clamp(mean(cs),0,1);
  }
  let V=0.5;
  if(gs&&gs.length>=MIN_SAMPLE){
    const vmaps=[];
    list.forEach(s=>{const md=STATE.minutes[s.code];if(!md)return;
      const mp={};volSeries(md.points).forEach(p=>{mp[p.t]=p.v});vmaps.push(mp)});
    if(vmaps.length){
      const times=gs.map(g=>g.t),bv=times.map(t=>vmaps.reduce((acc,m)=>acc+(m[t]||0),0)),cs=[];
      vmaps.forEach(m=>{const a=times.map(t=>m[t]||0);
        if(a.filter(x=>x>0).length>=MIN_SAMPLE)cs.push(clamp(Math.max(0,corr(a,bv)),0,1))});
      if(cs.length)V=clamp(mean(cs),0,1);
    }
  }
  const gsign=Math.sign(gch);
  const B=chs.filter(x=>gch===0?Math.abs(x)<0.1:Math.sign(x)===gsign).length/chs.length;
  const M=clamp(Math.abs(gch)/3,0,1);
  const score=100*(RES_W.D*D+RES_W.S*S+RES_W.V*V+RES_W.B*B+RES_W.M*M);
  const level=score>=75?'强共振':score>=55?'中共振':score>=35?'弱共振':'无共振/分化';
  return {score,level,validCount:n,D,S,V,B,M,gch};
}
function calcAlpha(gkey){
  const list=groupStocks(gkey),bch=groupChange(gkey);
  const mch=parseFloat(quoteOf('sh000001').change_percent)||0;
  if(bch===null)return;
  list.forEach(s=>{
    const q=quoteOf(s.code),r=parseFloat(q.change_percent);if(!isFinite(r))return;
    const md=STATE.minutes[s.code];let sigma=0;
    if(md&&md.prevClose>0&&md.points.length>2){
      const rets=md.points.map(p=>(p.p/md.prevClose-1)*100);sigma=stddev(rets)||0;
    }
    const a=r-bch;
    STATE.alpha[s.code]={a,ir:sigma>0?a/sigma:0,sigma,vsMarket:r-mch,r};
  });
}
function screenAnomalies(gkey){
  const list=groupStocks(gkey),bch=groupChange(gkey);
  if(bch===null)return {strong:[],weak:[],top:[]};
  const strong=[],weak=[];
  list.forEach(s=>{
    const A=STATE.alpha[s.code],q=quoteOf(s.code);if(!A)return;
    const vr=parseFloat(q.volume_ratio)||0;
    if(bch<=0&&A.r>0&&A.a>=ALPHA_TH&&vr>=VR_CONFIRM)strong.push({s,A,q,vr});
    if(bch>=0&&A.r<0&&A.a<=-ALPHA_TH&&vr>=VR_CONFIRM)weak.push({s,A,q,vr});
  });
  strong.sort((x,y)=>y.A.ir-x.A.ir||y.A.a-x.A.a||y.vr-x.vr);
  weak.sort((x,y)=>x.A.ir-y.A.ir||x.A.a-y.A.a||y.vr-x.vr);
  const top=list.slice().sort((a,b)=>corrWithBench(b.code,gkey)-corrWithBench(a.code,gkey));
  return {strong:strong.slice(0,5),weak:weak.slice(0,5),top:top.slice(0,5)};
}
function recalcAll(){
  STATE.status={};STATE.stocks.forEach(s=>{STATE.status[s.code]=detectStatus(s.code)});
  Object.keys(STATE.resonance).forEach(k=>delete STATE.resonance[k]);
  const keys=STATE.groups.map(g=>g.gkey).concat(['all']);
  keys.forEach(k=>{STATE.resonance[k]=calcResonance(k)});
  calcAlpha(STATE.group==='all'?'all':STATE.group);
  STATE.groups.forEach(g=>calcAlpha(g.gkey));
}
/* ==================== 计算引擎 END ==================== */

/* ==================== 行情监控模块 · 渲染与调度 ==================== */

const SESSION_TIMES=(function(){
  const a=[],push=m=>a.push(String(Math.floor(m/60)).padStart(2,'0')+String(m%60).padStart(2,'0'));
  for(let m=570;m<=690;m++)push(m);
  for(let m=780;m<=900;m++)push(m);
  return a;
})();
const STATUS_LABEL={ok:'正常',delay:'延迟',halt:'停牌',nodata:'无数据'};

function renderBenchmarkBar(){
  const el=$('benchItems');if(!el)return;
  el.innerHTML=INDEX_CODES.map(x=>{
    const q=STATE.market[x.code],cp=q?parseFloat(q.change_percent):NaN;
    const cls=isFinite(cp)?(cp>0?'up':cp<0?'down':'flat'):'flat';
    return '<span class="bench-item"><b>'+x.name+'</b> '+(q?nf(q.price,'price'):'—')+
      ' <span class="'+cls+'">'+(isFinite(cp)?sg(cp)+'%':'—')+'</span></span>';
  }).join('');
  const t=Object.values(STATE.market).map(q=>q.time).filter(Boolean).sort().pop();
  $('benchTime').textContent=t?('数据 '+t.slice(5)):'';
}

function renderOverview(){
  const grid=$('overviewGrid');if(!grid)return;
  const gkey=STATE.group,g=STATE.groups.find(x=>x.gkey===gkey);
  const r=STATE.resonance[gkey]||{},chg=groupChange(gkey);
  const all=STATE.stocks.filter(s=>inGroup(s,gkey));
  const valid=all.filter(s=>validStock(s.code)).length;
  const halt=all.filter(s=>STATE.status[s.code]==='halt').length;
  const nodata=all.filter(s=>STATE.status[s.code]==='nodata').length;
  const lvl=r.score>=75?'lv-strong':r.score>=55?'lv-mid':r.score>=35?'lv-weak':'lv-none';
  $('overviewSub').textContent=(g?g.name:'全部自选')+' · '+
    (r.score!=null?'共振 '+r.score.toFixed(1)+' 分（'+r.level+'）':'共振 '+r.level);
  const dims=[['方向一致性','D',r.D],['时序同步性','S',r.S],['量能协同性','V',r.V],['广度','B',r.B],['强度','M',r.M]];
  let html='<div class="ov-main '+lvl+'"><div class="ov-score">'+(r.score!=null?r.score.toFixed(1):'—')+'</div>'+
    '<div class="ov-label">共振分 · '+(r.level||'—')+'</div>'+
    '<div class="ov-chg '+(isFinite(chg)?cl(chg):'flat')+'">基准 '+(isFinite(chg)?sg(chg)+'%':'—')+'</div></div>';
  html+='<div class="ov-dims">'+dims.map(d=>{
    const v=isFinite(d[2])?d[2]:0;
    return '<div class="ov-dim"><span>'+d[0]+'</span><div class="ov-bar"><i style="width:'+(v*100).toFixed(0)+'%"></i></div><b>'+(isFinite(d[2])?(v*100).toFixed(0):'—')+'</b></div>';
  }).join('')+'</div>';
  html+='<div class="ov-stat"><div><b>'+all.length+'</b><span>成分</span></div><div><b>'+valid+'</b><span>有效</span></div>'+
    '<div><b>'+halt+'</b><span>停牌</span></div><div><b>'+nodata+'</b><span>无数据</span></div></div>';
  grid.innerHTML=html;
}

function seriesOnAxis(md){
  if(!md||!(md.prevClose>0))return null;
  const mp={};md.points.forEach(p=>{mp[p.t]=(p.p/md.prevClose-1)*100});
  return SESSION_TIMES.map(t=>mp[t]!==undefined?mp[t]:null);
}
function drawMinuteChart(){
  const cvs=$('minuteChart');if(!cvs)return;
  const ctx=cvs.getContext('2d'),W=cvs.width,H=cvs.height;
  ctx.clearRect(0,0,W,H);ctx.fillStyle='#ffffff';ctx.fillRect(0,0,W,H);
  const code=STATE.selected,empty=$('chartEmpty'),md=code?STATE.minutes[code]:null;
  if(!md||!md.points.length){
    cvs.style.display='none';empty.style.display='block';
    empty.textContent=code?'该股暂无分时数据（新股 / 停牌 / 接口无返回）':'请在左侧选择一只自选股';return;
  }
  cvs.style.display='block';empty.style.display='none';
  const gkey=STATE.group,gs=groupSeries(gkey),gmap={};(gs||[]).forEach(g=>{gmap[g.t]=g.v});
  const gsAxis=SESSION_TIMES.map(t=>gmap[t]!==undefined?gmap[t]:null);
  const mkAxis=seriesOnAxis(STATE.minutes['sh000001']),stAxis=seriesOnAxis(md);
  const pad={l:52,r:16,t:14,b:26},cw=W-pad.l-pad.r,ch=H-pad.t-pad.b;
  let lo=0,hi=0;
  [stAxis,gsAxis,mkAxis].forEach(arr=>{if(!arr)return;arr.forEach(v=>{
    if(v===null||!isFinite(v))return;lo=Math.min(lo,v);hi=Math.max(hi,v)})});
  const span=Math.max(1,(hi-lo)*1.15),mid=(lo+hi)/2;lo=mid-span/2;hi=mid+span/2;
  const X=i=>pad.l+cw*(i/(SESSION_TIMES.length-1)),Y=v=>pad.t+ch*(1-(v-lo)/(hi-lo));
  ctx.strokeStyle='#eef0f4';ctx.lineWidth=1;ctx.font='10px sans-serif';ctx.fillStyle='#9ca3af';
  for(let k=0;k<=4;k++){
    const v=lo+(hi-lo)*k/4,y=Y(v);ctx.beginPath();ctx.moveTo(pad.l,y);ctx.lineTo(W-pad.r,y);ctx.stroke();
    ctx.textAlign='right';ctx.textBaseline='middle';ctx.fillText((v>0?'+':'')+v.toFixed(2)+'%',pad.l-6,y);
  }
  if(lo<0&&hi>0){ctx.strokeStyle='#c7ccd6';ctx.setLineDash([4,3]);ctx.beginPath();
    ctx.moveTo(pad.l,Y(0));ctx.lineTo(W-pad.r,Y(0));ctx.stroke();ctx.setLineDash([])}
  const lunch=SESSION_TIMES.indexOf('1130');
  if(lunch>0){ctx.strokeStyle='#f0f2f6';ctx.setLineDash([3,4]);ctx.beginPath();
    ctx.moveTo(X(lunch),pad.t);ctx.lineTo(X(lunch),H-pad.b);ctx.stroke();ctx.setLineDash([])}
  ctx.fillStyle='#9ca3af';ctx.textAlign='center';ctx.textBaseline='top';
  [['0930','09:30'],['1030','10:30'],['1130','11:30'],['1330','13:30'],['1430','14:30'],['1500','15:00']].forEach(p=>{
    const i=SESSION_TIMES.indexOf(p[0]);if(i>=0)ctx.fillText(p[1],X(i),H-pad.b+6)});
  function line(arr,color,width,dash){
    if(!arr)return;ctx.strokeStyle=color;ctx.lineWidth=width;ctx.setLineDash(dash||[]);
    ctx.beginPath();let started=false;
    arr.forEach((v,i)=>{if(v===null||!isFinite(v)){started=false;return}
      const x=X(i),y=Y(v);if(!started){ctx.moveTo(x,y);started=true}else ctx.lineTo(x,y)});
    ctx.stroke();ctx.setLineDash([]);
  }
  line(mkAxis,'#93b8e8',1.4,[5,3]);
  line(gsAxis,'#9ca3af',1.5,[2,3]);
  const an=screenAnomalies(gkey),topCode=an.top.length?an.top[0].code:'';
  line(stAxis,'#2563eb',code===topCode?2.6:2,[]);
}

const CMP_COLS=[{k:'name',t:'名称'},{k:'code',t:'代码'},{k:'price',t:'现价'},{k:'chg',t:'涨跌幅'},
  {k:'alpha',t:'α'},{k:'ir',t:'IR'},{k:'vr',t:'量比'},{k:'contrib',t:'共振贡献'},{k:'status',t:'状态'}];
function renderCompareTable(){
  const gkey=STATE.group,g=STATE.groups.find(x=>x.gkey===gkey),chg=groupChange(gkey);
  $('compareSub').textContent=(g?g.name:'全部自选')+' · 基准 '+(isFinite(chg)?sg(chg)+'%':'—')+
    ' · α 相对组基准，按共振贡献排序';
  $('cmpHead').innerHTML=CMP_COLS.map(c=>'<th>'+c.t+'</th>').join('');
  const body=$('cmpBody');body.innerHTML='';
  const list=STATE.stocks.filter(s=>inGroup(s,gkey))
    .sort((a,b)=>corrWithBench(b.code,gkey)-corrWithBench(a.code,gkey));
  if(!list.length){body.innerHTML='<tr><td colspan="'+CMP_COLS.length+'" class="empty">该组暂无个股</td></tr>';return}
  const topCode=list.length?list[0].code:'';
  list.forEach(s=>{
    const q=quoteOf(s.code),A=STATE.alpha[s.code]||{},st=STATE.status[s.code]||detectStatus(s.code);
    const cc=corrWithBench(s.code,gkey),cp=parseFloat(q.change_percent);
    const isAnom=(isFinite(cp)&&Math.abs(cp)>=5)||(parseFloat(q.volume_ratio)||0)>=2;
    const tr=document.createElement('tr');if(STATE.selected===s.code)tr.className='active';
    tr.innerHTML='<td class="name">'+esc(q.name||s.name)+(s.code===topCode&&isFinite(cc)?' <span class="crown">★</span>':'')+'</td>'+
      '<td class="code">'+s.code+'</td><td class="'+cl(q.price)+'">'+nf(q.price,'price')+'</td>'+
      '<td class="'+cl(q.change_percent)+'">'+(isFinite(cp)?sg(cp)+'%':'—')+'</td>'+
      '<td class="'+(isFinite(A.a)?cl(A.a):'flat')+'">'+(isFinite(A.a)?sg(A.a)+'%':'—')+'</td>'+
      '<td>'+(isFinite(A.ir)?A.ir.toFixed(2):'—')+'</td>'+
      '<td>'+nf(q.volume_ratio,'volume_ratio')+'</td>'+
      '<td>'+(isFinite(cc)?cc.toFixed(2):'—')+'</td>'+
      '<td><span class="badge '+(st==='delay'?'warn':st==='halt'?'muted':st==='nodata'?'err':'')+'">'+
        (STATUS_LABEL[st]||st)+'</span>'+(isAnom?'<span class="badge anom">异动</span>':'')+'</td>';
    tr.onclick=()=>selectStock(s.code);body.appendChild(tr);
  });
}

function renderCrossMatrix(){
  $('crossHead').innerHTML='<th>分组</th><th>成分</th><th>有效</th><th>基准涨跌</th><th>共振分</th><th>档位</th><th>领先标的</th>';
  const body=$('crossBody');body.innerHTML='';
  const rows=STATE.groups.map(g=>({name:g.name,key:g.gkey,r:STATE.resonance[g.gkey]||{},lead:screenAnomalies(g.gkey).top[0]}));
  rows.push({name:'全部自选',key:'all',r:STATE.resonance.all||{},lead:screenAnomalies('all').top[0]});
  rows.sort((a,b)=>(b.r.score!=null?b.r.score:-1)-(a.r.score!=null?a.r.score:-1));
  rows.forEach(row=>{
    const chg=row.r.gch!==undefined?row.r.gch:groupChange(row.key);
    const tr=document.createElement('tr');
    tr.innerHTML='<td class="name">'+esc(row.name)+'</td>'+
      '<td>'+STATE.stocks.filter(s=>inGroup(s,row.key)).length+'</td>'+
      '<td>'+groupStocks(row.key).length+'</td>'+
      '<td class="'+(isFinite(chg)?cl(chg):'flat')+'">'+(isFinite(chg)?sg(chg)+'%':'—')+'</td>'+
      '<td><b>'+(row.r.score!=null?row.r.score.toFixed(1):'—')+'</b></td>'+
      '<td>'+esc(row.r.level||'—')+'</td>'+
      '<td>'+(row.lead?esc(quoteOf(row.lead.code).name||row.lead.name):'—')+'</td>';
    body.appendChild(tr);
  });
}

function renderAnomalyBoard(){
  const gkey=STATE.group,an=screenAnomalies(gkey),g=STATE.groups.find(x=>x.gkey===gkey);
  $('anomalySub').textContent=(g?g.name:'全部自选')+' · 相对组基准 · 走强/走弱需 α≥±1.5% 且量比≥1.2';
  const fmt=(s,extra,cls)=>{
    const q=quoteOf(s.code),cp=parseFloat(q.change_percent);
    return '<div class="anom-item" data-code="'+s.code+'"><span class="anom-nm">'+esc(q.name||s.name)+'</span>'+
      '<span class="anom-chg '+cl(cp)+'">'+(isFinite(cp)?sg(cp)+'%':'—')+'</span>'+
      '<span class="anom-meta '+cls+'">'+extra+'</span></div>';
  };
  const rTop=$('resonanceTop'),sTop=$('strongTop'),wTop=$('weakTop');
  rTop.innerHTML=an.top.length?an.top.map(s=>fmt(s,'相关 '+corrWithBench(s.code,gkey).toFixed(2),'')).join(''):'<div class="anom-empty">样本不足或无有效数据</div>';
  sTop.innerHTML=an.strong.length?an.strong.map(x=>fmt(x.s,'α '+sg(x.A.a)+'% · IR '+x.A.ir.toFixed(2),'up')).join(''):'<div class="anom-empty">当前无逆势走强标的</div>';
  wTop.innerHTML=an.weak.length?an.weak.map(x=>fmt(x.s,'α '+sg(x.A.a)+'% · IR '+x.A.ir.toFixed(2),'down')).join(''):'<div class="anom-empty">当前无逆势走弱标的</div>';
  [rTop,sTop,wTop].forEach(el=>el.querySelectorAll('.anom-item').forEach(it=>{
    it.onclick=()=>{if(STATE.view!=='group')switchView('group');selectStock(it.dataset.code)};
  }));
}

function switchView(v){
  STATE.view=v;
  document.querySelectorAll('.vtab').forEach(b=>b.classList.toggle('active',b.dataset.view===v));
  const g=v==='group'?'':'none',c=v==='cross'?'':'none';
  ['overviewCard','chartCard','compareCard'].forEach(id=>$(id).style.display=g);
  $('crossCard').style.display=c;$('anomalyCard').style.display='';
  $('viewHint').textContent=v==='group'?'以当前分组为基准，展示分时、共振与逆势':'同时合成所有分组，按共振分排序对比';
  renderMonitor();
}
function renderMonitor(){
  renderBenchmarkBar();
  if(STATE.view==='group'){renderOverview();drawMinuteChart();renderCompareTable();renderAnomalyBoard()}
  else{renderCrossMatrix();renderAnomalyBoard()}
  renderGroups();
}

async function mapLimit(items,limit,fn){
  const out=new Array(items.length);let idx=0;
  const worker=async()=>{while(idx<items.length){const i=idx++;out[i]=await fn(items[i],i)}};
  await Promise.all(Array.from({length:Math.min(limit,items.length)},worker));return out;
}
async function refreshMinutes(){
  const hasMin=Object.keys(STATE.minutes).length>0;
  const need=isTradingNow()?(Date.now()-STATE.lastMinAt>=30000):(!hasMin||Date.now()-STATE.lastMinAt>=300000);
  if(!need)return 0;
  // 不依赖 quotes/validStock：页面首次加载时行情快照可能尚未返回，
  // 否则会只拉到指数分时、个股分时全部缺失（演示模式还会被内置示例数据顶替）。
  const codes=['sh000001'].concat(STATE.stocks.map(s=>s.code));
  const uniq=[...new Set(codes)];
  const res=await mapLimit(uniq,4,async(code,i)=>{
    await new Promise(r=>setTimeout(r,(i%4)*200));
    try{return await fetchMinutes(code)}catch(e){return null}
  });
  let ok=0;res.forEach((md,i)=>{if(md){STATE.minutes[uniq[i]]=md;ok++}});
  STATE.lastMinAt=Date.now();
  if(ok){recalcAll();renderMonitor()}
  return ok;
}
function startMonitorTimers(){
  stopMonitorTimers();
  STATE.timerSnap=setInterval(()=>{
    if(isTradingNow()){
      refreshQuotes();
      if(Date.now()-STATE.lastMinAt>=30000)refreshMinutes();
    }else if(new Date().getSeconds()<15){
      refreshQuotes();refreshMinutes();
    }
  },15000);
  refreshMinutes();
}
function stopMonitorTimers(){if(STATE.timerSnap){clearInterval(STATE.timerSnap);STATE.timerSnap=null}}
/* ==================== 渲染与调度 END ==================== */

/* ==================== 本地演示模式（仅 localhost / ?demo=1 生效，不触云端） ==================== */
const DEMO_STOCKS = [
  ['sz002594','比亚迪','core'],['sz300124','汇川技术','core'],
  ['sz002050','三花智控','core'],['sh600989','宝丰能源','core'],
  ['sh603986','兆易创新','watch'],['sh688111','金山办公','watch']
];
function demoSeed(){
  STATE.groups=[{gkey:'core',name:'核心持仓',sort_order:1},{gkey:'watch',name:'重点关注',sort_order:2}];
  STATE.stocks=DEMO_STOCKS.map((x,i)=>({code:x[0],name:x[1],group_key:x[2],sort_order:i+1}));
  STATE.history=[];STATE.selected='sz002594';STATE.group='core';
}
function demoBanner(){
  const appView=$('appView');
  const b=document.createElement('div');b.className='demo-banner';
  b.innerHTML='<b>本地演示模式</b> · 无需登录 · 行情为腾讯公开接口实时数据 · 自选改动仅本地生效、不写云端 · 支持按名称/代码添加自选，分析功能需登录后使用';
  appView.insertBefore(b,appView.firstChild);
}
function demoFallback(){
  const specs=[['sz002594','比亚迪',280.15,0.021],['sz300124','汇川技术',58.30,-0.008],
    ['sz002050','三花智控',26.80,0.015],['sh600989','宝丰能源',15.60,0.006],
    ['sh603986','兆易创新',108.50,0.043],['sh688111','金山办公',295.20,-0.012]];
  const now=new Date(),dstr=now.getFullYear()+'-'+('0'+(now.getMonth()+1)).slice(-2)+'-'+('0'+now.getDate()).slice(-2)+' 15:00';
  const series=(prev,drift)=>SESSION_TIMES.map((t,i)=>({t,
    p:+(prev*(1+drift*i/(SESSION_TIMES.length-1)+0.002*Math.sin(i/7))).toFixed(2),
    cv:100000+i*1200,ca:i*250000}));
  let filled=false;
  STATE.stocks.forEach(s=>{
    const hit=specs.find(x=>x[0]===s.code);
    const seed=s.code.split('').reduce((a,c)=>a+c.charCodeAt(0),0);
    const prev=hit?hit[2]:(10+seed%240),drift=hit?hit[3]:(((seed%7)-3)/100);
    if(!STATE.quotes[s.code]||!parseFloat(STATE.quotes[s.code].price)){
      const pts=series(prev,drift),last=pts[pts.length-1];
      STATE.quotes[s.code]={name:hit?hit[1]:s.name,price:last.p,prev_close:prev,
        change:+(last.p-prev).toFixed(2),change_percent:+(drift*100).toFixed(2),
        volume:'500000',volume_ratio:'1.35',turnover_rate:'1.80',amount:'2200000000',
        pe_ratio:'18.5',pb_ratio:'2.4',time:dstr};filled=true;
    }
    if(!STATE.minutes[s.code]||!STATE.minutes[s.code].points){
      STATE.minutes[s.code]={code:s.code,date:'',prevClose:prev,points:series(prev,drift),demo:true};filled=true;
    }
  });
  if(!STATE.minutes['sh000001']||!STATE.minutes['sh000001'].points){
    STATE.minutes['sh000001']={code:'sh000001',date:'',prevClose:3620,
      points:series(3620,0.0035),demo:true};filled=true;
  }
  if(!Object.keys(STATE.market).length){
    INDEX_CODES.forEach((x,i)=>{STATE.market[x.code]={code:x.code,name:x.name,
      price:3600+i,change_percent:(0.35-i*0.2).toFixed(2),time:dstr}});filled=true;
  }
  if(filled){recalcAll();renderMonitor();renderTable();renderSideStocks();renderSelected();
    setStatus('演示数据（内置示例）',true)}
}
async function demoLoad(){
  demoSeed();demoBanner();
  $('authView').style.display='none';$('appView').style.display='block';
  $('userEmail').textContent='演示模式';setStatus('演示数据加载中',true);
  $('logoutBtn').style.display='none';
  $('analyzeBtn').disabled=true;
  renderGroups();renderSideStocks();renderTable();renderSelected();renderHistory();
  refreshQuotes();refreshMinutes();
  loadMarket(()=>{recalcAll();renderMonitor()});
  setTimeout(demoFallback,3500);
  // 若兜底示例分时仍在，约 4 秒后再尝试一次真实接口，避免示例数据长期顶替真实走势
  setTimeout(()=>{
    if(Object.values(STATE.minutes).some(m=>m&&m.demo)){STATE.lastMinAt=0;refreshMinutes()}
  },7500);
}
/* ==================== 演示模式 END ==================== */

function wireApp(){
  $('refreshBtn').onclick=()=>{refreshQuotes();refreshMinutes();loadMarket(()=>{recalcAll();renderMonitor()})};
  document.querySelectorAll('.vtab').forEach(b=>b.onclick=()=>switchView(b.dataset.view));
  $('addStockBtn').onclick=addStock;
  $('addGroupBtn').onclick=addGroup;
  $('analyzeBtn').onclick=analyze;
  $('addCodeInput').addEventListener('keydown',e=>{if(e.key==='Enter')addStock()});
  $('newGroupInput').addEventListener('keydown',e=>{if(e.key==='Enter')addGroup()});
}

(async function init(){
  wireApp();wireAuth();renderChips();
  if(DEMO){await demoLoad();return}
  if(!CLOUD){$('authView').style.display='flex';authMsg('云端组件加载失败，请刷新页面');return}
  const session=await currentSession();
  if(session)await enterApp();else{$('authView').style.display='flex'}
})();
