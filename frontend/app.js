const API = 'http://127.0.0.1:8000/api';
const $ = selector => document.querySelector(selector);
const labels = {productivity:'效率工具',entertainment:'影音娱乐',storage:'云端存储',learning:'学习教育',other:'其他',bank:'银行卡',alipay:'支付宝',wechat:'微信支付'};
const state = {subscriptions:[],payments:[],dashboard:null,events:[],report:null};
const demoDate = () => $('#as-of').value;
const money = value => '¥' + Number(value).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function notice(message,error=false){const el=$('#notice');el.hidden=false;el.className=error?'error':'';el.textContent=message;}
async function api(path,options={}){const response=await fetch(API+path,{...options,headers:{'Content-Type':'application/json',...options.headers}});const data=await response.json();if(!response.ok){const message=Array.isArray(data.detail)?data.detail.map(x=>`${x.loc.at(-1)}: ${x.msg}`).join('；'):data.detail;throw new Error(message||'请求失败');}return data;}
async function load(){
  const month=$('#month').value,asOf=demoDate();if(!$('#month').validity.valid||!$('#as-of').validity.valid||!month)return;
  const revision=++load.revision;
  try{const period=`month=${month}&as_of=${asOf}`;
    const [subscriptions,payments,dashboard,events,report]=await Promise.all([api('/subscriptions'),api('/payments'),api(`/dashboard?${period}`),api(`/calendar?month=${month}`),api(`/reports/monthly?${period}`)]);
    if(revision!==load.revision)return;
    Object.assign(state,{subscriptions,payments,dashboard,events,report});render();$('#notice').hidden=true;return true;
  }catch(error){if(revision!==load.revision)return;notice('加载失败：'+error.message+'。请确认数据库和后端已启动。',true);const retry=document.createElement('button');retry.className='secondary';retry.textContent='重新加载';retry.onclick=load;$('#notice').append(retry);$('#subscription-rows').innerHTML='<tr><td colspan="6" class="empty">数据加载失败，请重新加载。</td></tr>';}
}
load.revision=0;
function render(){const d=state.dashboard;$('#spending').textContent=money(d.spending);$('#active-count').textContent=d.active_count;$('#monthly-estimate').textContent=money(d.monthly_estimate);$('#idle-count').textContent=d.assets.filter(a=>a.usage_state==='idle').length;
  $('#budget-spent').textContent=money(d.spending);$('#budget-limit').textContent=d.budget===null?'/ 本月未设置预算':'/ '+money(d.budget);
  const ratio=d.budget===null?0:Number(d.spending)/Number(d.budget)*100;
  $('#budget-progress').style.width=Math.min(100,ratio)+'%';$('#budget-progress').style.background=ratio>100?'#c57e65':'#3e9373';$('.progress').setAttribute('aria-valuenow',String(Math.min(100,Math.round(ratio))));$('.progress').setAttribute('aria-valuetext',d.budget===null?'未设置预算':`实际使用 ${ratio.toFixed(1)}%`);
  $('#budget-rate').textContent=d.budget===null?'暂无预算':`已使用 ${ratio.toFixed(1)}%`;$('#budget-remaining').textContent=d.budget===null?'可点击「设置预算」':Number(d.budget)>=Number(d.spending)?'剩余 '+money(Number(d.budget)-Number(d.spending)):'超出 '+money(Number(d.spending)-Number(d.budget));
  const max=Math.max(...d.categories.map(c=>Number(c.total)),1);$('#categories').innerHTML=d.categories.map(c=>`<div class="category-row"><span>${labels[c.category]}</span><div class="category-bar"><i style="width:${Number(c.total)/max*100}%"></i></div><strong>${money(c.total)}</strong></div>`).join('')||'<p class="empty">本月尚无扣费</p>';
  renderSubscriptions();renderCalendar();renderAssets();renderMonthlyReport();
  $('#reminders').innerHTML=d.reminders.map(r=>`<div class="reminder"><span class="reminder-icon">◷</span><div><p>${escapeHTML(r.message)}</p><small>提醒日期 · ${escapeHTML(r.due_on)}</small></div><button type="button" class="link-button" data-done="${r.id}">标记完成</button></div>`).join('')||'<p class="empty">没有待处理提醒</p>';
  $('#asset-records').innerHTML=d.assets.map(a=>`<div class="payment-card"><div><strong>${escapeHTML(a.name)}</strong><small>${escapeHTML(a.subscription_name)} · 活跃基准 ${escapeHTML(a.effective_last_used)}</small></div><button class="link-button" data-used="${a.id}">记录使用</button></div>`).join('')||'<p class="empty">还没有资产，可先添加一项。</p>';
  $('#payment-list').innerHTML=state.payments.map(p=>`<div class="payment-card"><span class="service-icon">▣</span><div><strong>${escapeHTML(p.label)}</strong><small>${labels[p.channel]}${p.last_four?' · '+escapeHTML(p.last_four):''}</small></div><button class="link-button danger" data-delete-payment="${p.id}" aria-label="删除${escapeHTML(p.label)}">删除</button></div>`).join('')||'<p class="empty">先添加一种支付方式</p>';
}
function renderSubscriptions(){const needle=$('#search').value.trim().toLowerCase();const rows=state.subscriptions.filter(s=>s.name.toLowerCase().includes(needle));$('#subscription-count').textContent=state.subscriptions.length;$('#subscription-rows').innerHTML=rows.map(s=>`<tr><td><div class="service"><span class="service-icon">${escapeHTML(s.name[0])}</span><div><strong>${escapeHTML(s.name)}</strong><small>${labels[s.category]}</small></div></div></td><td>${money(s.amount)}<small> / ${s.cycle_months} 个月</small></td><td>${escapeHTML(s.next_billing_date)}<small>${s.auto_renew?'':' · 不自动续费'}</small></td><td>${escapeHTML(s.payment_label)}</td><td><span class="status ${s.status}">${s.status==='active'?'使用中':'已取消'}</span></td><td><div class="row-actions">${s.status==='active'?`<button class="link-button" data-edit="${s.id}">编辑</button>${s.auto_renew&&s.next_billing_date<=demoDate()?`<button class="link-button" data-renew="${s.id}">模拟续费</button>`:''}<button class="link-button danger" data-cancel="${s.id}">取消订阅</button>`:''}<button class="link-button danger" data-delete="${s.id}">删除</button></div></td></tr>`).join('')||'<tr><td colspan="6" class="empty">没有匹配的订阅</td></tr>';}
function renderCalendar(){const [year,month]=$('#month').value.split('-').map(Number),days=new Date(year,month,0).getDate(),offset=(new Date(year,month-1,1).getDay()+6)%7;let html='<span></span>'.repeat(offset);for(let day=1;day<=days;day++){const date=`${year}-${String(month).padStart(2,'0')}-${String(day).padStart(2,'0')}`,events=state.events.filter(e=>e.next_billing_date===date);html+=`<button class="day ${date===demoDate()?'today':''} ${events.length?'has-events':''}" data-day="${date}" aria-label="${date}${events.length?`，${events.length} 项预计续费`:''}">${day}${events.length?'<i class="day-dot"></i>':''}</button>`;}$('#calendar').innerHTML=html;$('#calendar-detail').textContent=state.events.length?'选择有标记的日期，查看续费安排。':'本月暂无自动续费安排。';}
function renderAssets(){const assets=state.dashboard.assets,counts={used:0,idle:0,inactive:0};assets.forEach(a=>counts[a.usage_state]++);const total=assets.length,used=total?counts.used/total*100:0,idle=total?counts.idle/total*100:0;$('#asset-total').textContent=total;$('#asset-chart').style.background=total?`conic-gradient(#75aa91 0 ${used}%,#e7ba7d ${used}% ${used+idle}%,#dce4e0 ${used+idle}% 100%)`:'#e8eeeb';$('#asset-chart').setAttribute('aria-label',`资产使用情况：近期使用 ${counts.used} 项，闲置续费 ${counts.idle} 项，非自动续费 ${counts.inactive} 项`);$('#asset-legend').innerHTML=[['used','近期使用','#75aa91'],['idle','闲置续费','#e7ba7d'],['inactive','非自动续费','#dce4e0']].map(([key,label,color])=>`<div class="asset-key"><i style="background:${color}"></i>${label}<strong>${counts[key]} 项</strong></div>`).join('');$('#idle-assets').innerHTML=assets.filter(a=>a.usage_state==='idle').map(a=>`<span class="idle-chip">${escapeHTML(a.name)} · 建议检查续费</span>`).join('')||'<span class="muted small">暂未发现闲置且自动续费的资产。</span>';}
function openSubscription(id){const form=$('#subscription-form');form.reset();form.querySelector('.form-error').textContent='';const s=state.subscriptions.find(s=>s.id===id);form.elements.id.value=s?.id||'';$('#subscription-form-title').textContent=s?'编辑订阅':'添加订阅';form.querySelectorAll('.create-only').forEach(el=>{el.hidden=!!s;el.querySelectorAll('input,select').forEach(i=>i.disabled=!!s);});form.elements.payment_id.innerHTML=state.payments.map(p=>`<option value="${p.id}">${escapeHTML(p.label)}</option>`).join('');if(s){form.elements.name.value=s.name;form.elements.amount.value=s.amount;form.elements.next_billing_date.value=s.next_billing_date;form.elements.auto_renew.checked=!!s.auto_renew;}else{form.elements.next_billing_date.value='2026-11-20';}$('#subscription-dialog').showModal();}
$('#open-subscription').onclick=()=>{if(!state.payments.length){notice('请先添加支付方式。',true);return;}openSubscription();};
$('#open-payment').onclick=()=>{$('#payment-form').reset();$('#payment-form .form-error').textContent='';$('#payment-dialog').showModal();};
document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>$('#'+b.dataset.close).close());
$('#subscription-form').onsubmit=async event=>{event.preventDefault();const form=event.currentTarget,button=form.querySelector('[type=submit]'),id=form.elements.id.value;const body={name:form.elements.name.value.trim(),amount:form.elements.amount.value,next_billing_date:form.elements.next_billing_date.value,auto_renew:form.elements.auto_renew.checked};if(!id)Object.assign(body,{payment_id:Number(form.elements.payment_id.value),category:form.elements.category.value,cycle_months:Number(form.elements.cycle_months.value)});button.disabled=true;try{await api('/subscriptions'+(id?'/'+id:''),{method:id?'PATCH':'POST',body:JSON.stringify(body)});$('#subscription-dialog').close();await load();}catch(error){form.querySelector('.form-error').textContent=error.message;}finally{button.disabled=false;}};
$('#payment-form').onsubmit=async event=>{event.preventDefault();const form=event.currentTarget,button=form.querySelector('[type=submit]');button.disabled=true;try{await api('/payments',{method:'POST',body:JSON.stringify({label:form.elements.label.value.trim(),channel:form.elements.channel.value,last_four:form.elements.last_four.value||null})});$('#payment-dialog').close();await load();}catch(error){form.querySelector('.form-error').textContent=error.message;}finally{button.disabled=false;}};
document.addEventListener('click',async event=>{const button=event.target.closest('button');if(!button)return;if(button.dataset.edit)openSubscription(Number(button.dataset.edit));if(button.dataset.day){document.querySelectorAll('.day.selected').forEach(e=>e.classList.remove('selected'));button.classList.add('selected');const events=state.events.filter(e=>e.next_billing_date===button.dataset.day);$('#calendar-detail').textContent=events.length?events.map(e=>e.name+' · '+money(e.amount)).join('；'):'当天没有预计续费。';}if(button.dataset.delete||button.dataset.deletePayment){const payment=!!button.dataset.deletePayment,id=button.dataset.deletePayment||button.dataset.delete;if(!confirm(payment?'删除这个支付方式？已有订阅或流水引用时将被阻止。':'只允许删除无资产、流水和提醒关联的误建订阅。继续？'))return;button.disabled=true;try{await api(`/${payment?'payments':'subscriptions'}/${id}`,{method:'DELETE'});await load();}catch(error){notice(error.message,true);}finally{button.disabled=false;}}});
function renderMonthlyReport(){
  const report=state.report;
  const items=(selector,values)=>{$(selector).innerHTML=values.map(value=>`<li>${value}</li>`).join('')||'<li class="muted">暂无记录</li>';};
  $('#report-period').textContent=`${report.month} · 资产基准 ${report.as_of}`;
  items('#report-payment',report.by_payment.map(row=>`${escapeHTML(row.label)} · ${money(row.total)}`));
  items('#report-category',report.by_category.map(row=>`${labels[row.category]} · ${money(row.total)}`));
  items('#report-idle',report.idle_assets.map(row=>`${escapeHTML(row.name)} · ${escapeHTML(row.effective_last_used)}`));
  $('#report-history').innerHTML=report.history.map(row=>`<tr><td>${escapeHTML(row.occurred_on)}</td><td>${escapeHTML(row.name)}</td><td>${row.event_type==='CHARGE'?'扣费':'取消订阅'}</td><td>${escapeHTML(row.payment_label||'—')}</td><td>${row.event_type==='CHARGE'?money(row.amount):'—'}</td></tr>`).join('')||'<tr><td colspan="5" class="empty">本月暂无流水</td></tr>';
}

function datedBody(extra={}){return {as_of:demoDate(),...extra};}

async function runAction(button,path,body,onSuccess){
  if(body?.as_of!==undefined&&!$('#as-of').reportValidity())return;
  button.disabled=true;
  try{const result=await api(path,{method:'POST',body:body?JSON.stringify(body):undefined});if(await load())notice(onSuccess(result));}
  catch(error){notice(error.message,true);}
  finally{button.disabled=false;}
}

$('#scan-reminders').onclick=event=>runAction(event.currentTarget,'/reminders/scan',datedBody(),result=>`扫描完成：新增 ${result.created} 条续费提醒。`);
document.addEventListener('click',event=>{
  const button=event.target.closest('button');if(!button)return;
  const {renew,cancel,done,used}=button.dataset;
  if(renew||cancel){
    const subscription=state.subscriptions.find(row=>row.id===Number(renew||cancel));
    if(!subscription||!$('#as-of').reportValidity())return;
    if(renew&&confirm(`按 ${demoDate()} 模拟续费「${subscription.name}」${money(subscription.amount)}？不会实际付款。`))
      runAction(button,`/subscriptions/${renew}/renew`,datedBody({expected_seq:subscription.renewal_seq,expected_due:subscription.next_billing_date}),result=>`已记账。下次续费：${result.next_billing_date}。`);
    if(cancel&&confirm(`取消「${subscription.name}」？历史保留，未完成提醒将撤销。`))
      runAction(button,`/subscriptions/${cancel}/cancel`,datedBody(),()=> '已取消订阅，历史已保留。');
  }
  if(done)runAction(button,`/reminders/${done}/done`,null,()=> '已标记完成。');
  if(used)runAction(button,`/assets/${used}/used`,datedBody(),()=> '已记录资产使用。');
});

function showForm(id){const form=$(`#${id}-form`);form.reset();form.querySelector('.form-error').textContent='';$(`#${id}-dialog`).showModal();return form;}
$('#open-budget').onclick=()=>{
  if(!state.dashboard||!$('#month').reportValidity())return;
  const form=showForm('budget');$('#budget-month').textContent=$('#month').value;form.elements.amount.value=state.dashboard.budget??'';
};
$('#open-asset').onclick=()=>{
  if(!state.subscriptions.length){notice('请先添加订阅。',true);return;}
  if(!$('#as-of').reportValidity())return;
  const form=showForm('asset');form.elements.acquired_on.value=demoDate();
  form.elements.subscription_id.innerHTML=state.subscriptions.map(s=>`<option value="${s.id}">${escapeHTML(s.name)}</option>`).join('');
};

function bindForm(id,request){
  $(`#${id}-form`).onsubmit=async event=>{
    event.preventDefault();const form=event.currentTarget,button=form.querySelector('[type=submit]');button.disabled=true;
    try{const [path,method,body]=request(form.elements);await api(path,{method,body:JSON.stringify(body)});$(`#${id}-dialog`).close();if(await load())notice('已保存。');}
    catch(error){form.querySelector('.form-error').textContent=error.message;}
    finally{button.disabled=false;}
  };
}
bindForm('budget',fields=>[`/budget?month=${$('#budget-month').textContent}`,'PUT',{amount:fields.amount.value}]);
bindForm('asset',fields=>['/assets','POST',{subscription_id:Number(fields.subscription_id.value),name:fields.name.value,acquired_on:fields.acquired_on.value}]);
$('#month').onchange=load;$('#as-of').onchange=load;$('#search').oninput=renderSubscriptions;
document.querySelectorAll('nav a').forEach(a=>a.onclick=()=>{document.querySelectorAll('nav a').forEach(n=>n.classList.remove('active'));a.classList.add('active');});
load();
