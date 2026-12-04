/* 本地业务原型。页面和提交均读取同一模型，平台动作通过明确的演示边界进入。 */
const e = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]))
const people = ['爸爸','妈妈','爷爷','未分配']
const baseTask = {id:'S01', title:'接小宝放学', date:'2026-12-04', start:'16:30', end:'17:00', place:'学校东门', owner:'爸爸', status:'待处理'}
const model = {
  tasks:[{...baseTask}, {id:'S02',title:'游泳课',date:'2026-12-04',start:'18:00',end:'19:00',place:'体育馆东门',owner:'妈妈',status:'待处理'}, {id:'S03',title:'周五接小宝',date:'2026-12-11',start:'16:30',end:'17:00',place:'学校东门',owner:'未分配',status:'待处理'}],
  ack:{爸爸:0,妈妈:3,爷爷:0}, version:3, filter:'全部家人',from:'2026-12-03',showStatus:'全部',
  templates:[{id:'T01',name:'游泳课',title:'游泳课',start:'18:00',place:'体育馆东门',owner:'妈妈',checklist:'泳衣、泳帽、毛巾'}],
  announcements:[{id:'A01',title:'本周接送地点调整',body:'周四起在学校东门接小宝，北门施工。',pinned:true,version:1,ack:['妈妈'],linked:'S01'}],
  events:[{actor:'妈妈',text:'接小宝地点变更',before:'学校北门',after:'学校东门',type:'时间地点',time:'12月2日 10:32'},{actor:'爸爸',text:'确认接手接小宝',before:'待确认',after:'已确认',type:'负责人',time:'12月2日 09:15'}],
  locations:[{id:'L01',name:'体育馆东门',address:'幸福路28号',note:'从东侧停车场进入，上二楼。',lat:'31.2304',lng:'121.4737'}],
  files:[{id:'I01',name:'学校入口图',status:'已上传'},{id:'I02',name:'活动通知截图',status:'待上传'}],
  ride:{step:0,history:[]}, parts:[{id:'C01',name:'报名缴费',owner:'爸爸',done:true},{id:'C02',name:'泳衣泳帽',owner:'妈妈',done:false},{id:'C03',name:'带水与毛巾',owner:'未分配',done:false}],
  lists:[{id:'Q01',name:'周末出门准备',archived:false,items:[{id:'Q1',name:'证件',done:true},{id:'Q2',name:'充电器',done:false},{id:'Q3',name:'孩子的水壶',done:false}]}],
  inbox:[{id:'B01',title:'给小宝换大一码的鞋',note:'试一下29码',owner:'未分配',date:''},{id:'B02',title:'修理阳台纱窗',note:'',owner:'爸爸',date:''}],
  rota:{name:'整理客厅',members:['爸爸','妈妈','爷爷'],start:'2026-12-06',every:7,active:true,instances:[]},
  courses:[{id:'O01',title:'游泳课',date:'2026-12-04',start:'18:00',end:'19:00',place:'体育馆东门',owner:'妈妈',checked:false,imported:false},{id:'O02',title:'绘画课',date:'2026-12-05',start:'10:00',end:'11:00',place:'少儿中心',owner:'爸爸',checked:true,imported:false}],
  voice:{permission:false,recording:false,transcript:'下周五六点妈妈带小宝去体育馆游泳',fields:{title:'小宝游泳课',date:'2026-12-11',start:'18:00',end:'19:00',place:'体育馆',owner:'妈妈'},savedId:''},
  menu:{date:'2026-12-04',meal:'晚餐',cook:'妈妈',confirmed:false,version:1,wishes:['清蒸鱼'],dishes:[{id:'D01',name:'番茄炒蛋',ingredients:[{name:'番茄',qty:2,unit:'个'},{name:'鸡蛋',qty:3,unit:'个'}]},{id:'D02',name:'清蒸鱼',ingredients:[{name:'鲈鱼',qty:1,unit:'条'}]}],shopping:[],manual:[]},
  copyId:'',selectedTemplate:'T01',selectedLocation:'L01', selectedInbox:'B01',selectedPart:'C02', query:'游泳', searchOwner:'全部家人',searchStart:'2026-11-01',searchEnd:'2026-12-31',searchStatus:'全部',eventType:'全部',posterTime:'',shareGroup:'',savedImage:false,selectedFile:'I01',importResult:[],conflictAllowed:false
}
let current=1, pageIndex=0, phase='all', modal=null, fault=null, message='', draft={}, modalSnapshot=null
const getFeature=()=>roadmap.find(f=>f.id===current)
const task=()=>model.tasks[0]
const activeList=()=>model.lists.find(x=>x.id===(model.selectedList||'Q01'))||model.lists[0]
const selectedPart=()=>model.parts.find(x=>x.id===model.selectedPart)
const selectedInbox=()=>model.inbox.find(x=>x.id===model.selectedInbox)
const datePlus=(date,days)=>new Date(Date.parse(date+'T00:00:00Z')+days*86400000).toISOString().slice(0,10)
const uid=prefix=>prefix+(Date.now().toString(36))+Math.random().toString(36).slice(2,5)
function btn(text,action,primary=false,disabled=false){return `<button data-action="${e(action)}" ${primary?'class="primary"':''} ${disabled?'disabled':''}>${e(text)}</button>`}
function input(key,label,value='',type='text',options={}){
  const val=draft[key]??value
  let control=type==='select'?`<select name="${e(key)}">${options.values.map(v=>`<option ${v===val?'selected':''}>${e(v)}</option>`).join('')}</select>`:type==='textarea'?`<textarea name="${e(key)}" rows="3" maxlength="${options.max||200}">${e(val)}</textarea>`:`<input name="${e(key)}" type="${type}" value="${e(val)}" ${options.max?`maxlength="${options.max}"`:''} ${type==='number'?'min="0.01" step="0.01"':''}>`
  return `<label>${e(label)}${options.required?' <span class="required">*</span>':''}${control}</label>`
}
const select=(key,label,value,values)=>input(key,label,value,'select',{values})
const card=(title,body='')=>`<article class="card"><h3>${e(title)}</h3>${body}</article>`
const pair=(label,value)=>`<div class="kv"><span>${e(label)}</span><strong>${e(value)}</strong></div>`
const hint=text=>`<p class="caption">${e(text)}</p>`
const notice=text=>`<div class="notice">${e(text)}</div>`
const empty=(title,action,label)=>card(title,action?btn(label,action,true):hint('返回上一步继续操作。'))
function taskCard(t,action){return card(t.title,pair('日期与时间',`${t.date} ${t.start||'当天'}${t.end?'–'+t.end:''}`)+pair('地点',t.place||'未填写')+pair('负责人',t.owner)+`<span class="badge">${e(t.status)}</span>`+(action?btn('查看安排',action):''))}
function taskForm(t=task(),prefix=''){
 return input(prefix+'title','事项',t.title,'text',{max:30,required:true})+input(prefix+'date','日期',t.date,'date',{required:true})+input(prefix+'start','开始时间',t.start,'time')+input(prefix+'end','结束时间',t.end,'time')+input(prefix+'place','地点',t.place,'text',{max:50})+select(prefix+'owner','负责人',t.owner,people)
}
function taskValues(t=task()){return {...t,title:draft.title??t.title,date:draft.date??t.date,start:draft.start??t.start,end:draft.end??t.end,place:draft.place??t.place,owner:draft.owner??t.owner}}
function validateTask(t){if(!t.title.trim()||!t.date)return '请填写事项和日期';if([...t.title].length>30)return '事项最多30字';if(t.end&&(!t.start||t.end<=t.start))return '结束时间须晚于开始时间';return ''}
function go(index){pageIndex=index;fault=null;message='';modal=null;draft={}}
function log(text,before,after,type='状态'){model.events.unshift({actor:'爸爸',text,before,after,type,time:'本次操作'})}
function checks(items,scope){return items.map(x=>`<label class="check"><input type="checkbox" data-toggle="${scope}:${x.id}" ${x.done?'checked':''}> <span>${e(x.name)}${x.owner?' · '+e(x.owner):''}</span></label>`).join('')}
function newShopping(){const combined=new Map();for(const dish of model.menu.dishes)for(const ing of dish.ingredients){const key=ing.name+'|'+ing.unit;const found=combined.get(key);if(found)found.qty+=Number(ing.qty);else combined.set(key,{...ing,qty:Number(ing.qty),done:false,id:key})}return [...combined.values()]}
function shoppingHtml(items){return items.length?items.map(x=>`<label class="check"><input type="checkbox" data-toggle="buy:${e(x.id)}" ${x.done?'checked':''}>${e(x.name)} ${x.qty}${e(x.unit)}${x.manual?' · 手动添加':''}</label>`).join(''):empty('还没有采购项','menu-confirm','确认菜单并生成')}
function pages1(p){if(p===0)return notice(`第${model.version}版安排 · ${model.ack.爸爸===model.version?'爸爸已知晓':'等待爸爸知晓'}`)+taskCard(task())+btn('查看变更','goto:1',true);if(p===1)return card('本次变更',pair('时间','16:00 → '+task().start)+pair('地点','学校北门 → '+task().place))+btn(model.ack.爸爸===model.version?'已知晓':'我已知晓','open:ack',true,model.ack.爸爸===model.version);return card('家人知晓情况',Object.entries(model.ack).map(([name,version])=>pair(name,version===model.version?'已知晓第'+version+'版':'待知晓')).join(''))+btn('模拟地点再次变更','ack-version')}
function pages2(p){if(p===0)return ['待安排','待确认','已到时间'].map((g,i)=>card(g,taskCard(i===0?model.tasks[2]:i===1?model.tasks[1]:task())+btn('处理'+g,'goto:'+(i===0?1:2)))).join('');if(p===1)return taskCard(model.tasks[2])+btn('选择负责人','open:assign',true);return taskCard(task())+notice(task().status==='已完成'?'此项已从待处理移出':'已到开始时间，家人可以更新完成情况')+btn('标记完成','open:complete',true,task().status==='已完成')}
function pages3(p){if(p===0)return input('from','起始日期',model.from,'date')+select('showStatus','显示状态',model.showStatus,['全部','待处理','已完成','已取消'])+btn('更新七天列表','week-filter',true)+Array.from({length:7},(_,i)=>{const date=datePlus(model.from,i);const items=model.tasks.filter(t=>t.date===date&&(model.showStatus==='全部'||t.status===model.showStatus));return card(date,items.length?items.map(t=>taskCard(t,'day-task:'+t.id)).join(''):hint('这一天没有安排'))}).join('');return p===1?card(model.viewDay||model.from,model.tasks.filter(t=>t.date===(model.viewDay||model.from)).map(t=>taskCard(t,'day-task:'+t.id)).join('')||hint('当天暂无安排')):taskCard(model.tasks.find(x=>x.id===model.viewTask)||task())}
function pages4(p){if(p===0)return btn('选择家人','open:filter',true)+notice('当前筛选 · '+model.filter)+model.tasks.filter(t=>model.filter==='全部家人'||t.owner===model.filter).map(t=>taskCard(t,'family-task:'+t.id)).join('');if(p===1){const list=model.tasks.filter(t=>model.filter==='全部家人'||t.owner===model.filter);return card(model.filter+'的安排',list.length?list.map(t=>taskCard(t)).join(''):hint('这个范围没有安排'))+btn('重置筛选','filter-reset')+btn('查看成员历史','goto:2')}return card('成员历史安排',model.tasks.filter(t=>model.filter==='全部家人'||t.owner===model.filter).map(t=>taskCard(t)).join('')||hint('当前无历史记录'))}
function pages5(p){if(p===0)return taskCard(task())+btn('复制到新日期','goto:1',true);if(p===1)return notice('复制后生成独立事项，准备清单重新开始')+taskForm({...task(),date:'2026-12-10'})+input('copyChecks','准备清单','水壶、接送卡')+btn('创建新安排','copy-save',true)+btn('放弃复制','open:discard');const t=model.tasks.find(x=>x.id===model.copyId);return t?taskCard(t)+card('准备清单',checks(t.items||[],'copy')):empty('还未创建复制安排','goto:1','填写新安排')}
function pages6(p){if(p===0)return model.templates.map(t=>card(t.name,pair('默认地点',t.place)+pair('准备项',t.checklist)+btn('编辑模板','template-edit:'+t.id)+btn('套用模板','template-use:'+t.id)+btn('删除模板','template-delete-open:'+t.id))).join('')+btn('新建模板','template-new',true);const t=model.templates.find(x=>x.id===model.selectedTemplate)||{name:'',title:'',start:'18:00',place:'',owner:'未分配',checklist:''};if(p===1)return input('templateName','模板名称',t.name,'text',{max:30,required:true})+input('title','默认事项',t.title,'text',{max:30,required:true})+input('start','默认时间',t.start,'time')+input('place','地点',t.place)+select('owner','默认负责人',t.owner,people)+input('checklist','准备项，以顿号分隔',t.checklist)+btn('保存模板','template-save',true);return taskForm({...task(),...t,end:'',date:'2026-12-11'})+notice('日期本次选择，清单为未完成')+btn('按模板创建','template-create',true)}
function pages7(p){const pending=model.tasks.filter(t=>t.groupId==='G01'&&t.status==='待处理');if(p===0)return taskCard(model.tasks[1])+btn('修改本次及后续','goto:1',true);if(p===1)return input('start','新开始时间',model.tasks[1].start,'time')+input('end','新结束时间',model.tasks[1].end,'time')+input('place','新地点',model.tasks[1].place)+select('scope','修改范围','本次及后续',['仅本次','本次及后续'])+btn('预览影响范围','batch-preview',true);if(p===2)return notice('将修改'+pending.length+'项，完成或取消项将跳过')+pending.map(t=>taskCard(t)).join('')+btn('确认改期','open:batch',true);return card('改期执行结果',model.batchResult?pair('成功',model.batchResult.success)+pair('跳过',model.batchResult.skipped)+pair('失败',model.batchResult.failed):hint('先预览并确认改期'))+pending.map(t=>taskCard(t)).join('')}
function pages8(p){const t=model.tasks[2];if(p===0)return taskCard(t)+btn(t.owner==='未分配'?'我来做':'已由'+t.owner+'负责','open:claim',true,t.owner!=='未分配');if(p===1)return taskCard(t)+notice('认领后由当前家人爸爸负责本次安排')+btn('确认我来做','claim',true,t.owner!=='未分配');return taskCard(t)+card('交接记录',hint(t.owner==='未分配'?'尚未认领':t.owner+'已主动认领本次事项'))}
function overlaps(t){return model.tasks.filter(x=>x.id!==t.id&&x.owner===t.owner&&x.date===t.date&&x.status==='待处理'&&t.start&&x.start&&(t.end&&x.end?t.start<x.end&&x.start<t.end:t.start===x.start))}
function pages9(p){if(p===0)return taskForm({id:'new',title:'家长会',date:'2026-12-04',start:'18:30',end:'19:30',place:'学校礼堂',owner:'妈妈'})+btn('检查时间并保存','conflict-check',true);const t=model.conflictTask;if(!t)return empty('先填写待保存安排','goto:0','填写安排');if(p===1)return notice('与同一负责人的'+overlaps(t).length+'项安排时间重叠')+overlaps(t).map(x=>taskCard(x)).join('')+btn('返回修改','goto:0')+btn('仍然保存','open:conflict',true);return model.conflictSaved?taskCard(model.tasks.find(x=>x.id===model.conflictSaved)):empty('尚未确认保存','goto:1','查看冲突')}
function pages10(p){const a=(p===2&&model.editingNewNotice)?null:model.announcements[0];if(p===0)return (a?card((a.pinned?'置顶 · ':'')+a.title,hint(a.body)+btn('查看公告','goto:1')):hint('还没有公告'))+btn('发布公告','notice-new',true);if(p===1)return a?card(a.title,hint(a.body)+pair('关联安排',a.linked?task().title:'无')+pair('已知晓',a.ack.join('、'))+btn('我已知晓','notice-ack',true)+btn('编辑公告','goto:2')+btn(a.pinned?'取消置顶':'置顶公告','notice-pin')+btn('删除公告','open:notice-delete')+btn('查看知晓名单','goto:3')):empty('公告已删除','goto:0','返回公告列表');if(p===2)return input('noticeTitle','公告标题',a?.title||'','text',{max:60,required:true})+input('noticeBody','公告正文',a?.body||'','textarea',{max:2000,required:true})+select('noticeLink','关联事项',a?.linked?'接小宝放学':'不关联',['不关联','接小宝放学'])+btn('发布并更新版本','notice-save',true);return a?card('第'+a.version+'版知晓名单',people.filter(x=>x!=='未分配').map(n=>pair(n,a.ack.includes(n)?'已知晓':'待知晓')).join('')):empty('公告已删除','goto:0','返回列表')}
function pages11(p){const events=model.events.filter(x=>model.eventType==='全部'||x.type===model.eventType);if(p===0)return select('eventType','变更类型',model.eventType,['全部','时间地点','负责人','状态','清单'])+btn('应用筛选','events-filter')+events.map((x,i)=>card(x.text,hint(x.actor+' · '+x.time)+btn('查看前后对照','event-select:'+i))).join('');const x=model.selectedEvent||events[0];return p===1?card(x?.text||'暂无记录',x?pair('变更前',x.before)+pair('变更后',x.after)+hint(x.actor+' · '+x.time)+btn('打开关联事项','goto:2'):hint('暂无记录')):taskCard(task())}
function searchTasks(){return model.tasks.filter(t=>(t.title+t.place).includes(model.query)&&t.date>=model.searchStart&&t.date<=model.searchEnd&&(model.searchOwner==='全部家人'||t.owner===model.searchOwner)&&(model.searchStatus==='全部'||t.status===model.searchStatus))}
function pages12(p){if(p===0)return input('query','关键词',model.query)+input('searchStart','起始日期',model.searchStart,'date')+input('searchEnd','截止日期',model.searchEnd,'date')+select('searchOwner','负责人',model.searchOwner,['全部家人',...people])+select('searchStatus','状态',model.searchStatus,['全部','待处理','已完成','已取消'])+btn('搜索安排','search',true);if(p===1){const matches=searchTasks();return card('找到'+matches.length+'项',matches.length?matches.map(t=>taskCard(t,'search-select:'+t.id)).join(''):btn('清除条件','search-clear'))}return taskCard(model.tasks.find(t=>t.id===model.searchSelected)||searchTasks()[0]||task())}
function pages13(p){const l=model.locations.find(x=>x.id===model.selectedLocation);if(p===0)return model.locations.map(x=>card(x.name,hint(x.address)+hint(x.note)+btn('查看地点','location-select:'+x.id))).join('')+btn('添加地点','location-new',true);if(p===1)return input('locationName','地点名称',l?.name||'','text',{max:30,required:true})+input('address','详细地址',l?.address||'')+input('locationNote','入口备注',l?.note||'','textarea')+input('lat','纬度（选填）',l?.lat||'')+input('lng','经度（选填）',l?.lng||'')+btn('保存地点','location-save',true);return l?card(l.name,pair('地址',l.address)+hint(l.note)+btn('用于当前安排','location-apply',true)+btn('编辑地点','goto:1')+btn('查看地图位置','open:map')+btn('删除地点','open:location-delete')):empty('地点已删除','goto:0','选择其他地点')}
function pages14(p){if(p===0)return taskCard(task())+btn('生成单条分享图','poster-build',true);if(p===1)return model.posterTime?`<div class="preview-img"><div class="poster-top">我的家<h2>家庭安排</h2>${e(task().date)}</div>${taskCard(task())}<p class="caption">生成于 ${e(model.posterTime)} · 变更后请重新发送</p></div>`+btn('发到微信','open:share',true)+btn('保存到相册','poster-save')+btn('重新生成','poster-build'):empty('还未生成图片','poster-build','生成图片');return card(model.savedImage?'图片已保存到相册':'尚未保存图片',model.savedImage?hint('可以从手机相册选择并发送。'):btn('返回预览','goto:1'))+card('分享记录',hint(model.shareGroup?'本地选群演示已发送给 '+model.shareGroup:'尚未选择发送对象'))}
function pages15(p){if(p===0)return model.files.map(x=>card(x.name,pair('上传状态',x.status)+btn('预览','file-preview:'+x.id)+btn('删除','file-delete:'+x.id))).join('')+btn('添加图片','open:files',true);if(p===1)return model.files.map(x=>card(x.name,`<progress max="100" value="${x.status==='已上传'?100:0}"></progress>`+hint(x.status)+(x.status!=='已上传'?btn('上传此图','file-upload:'+x.id):''))).join('')+btn('上传全部待上传图片','files-upload',true);const f=model.files.find(x=>x.id===model.selectedFile);return f?card(f.name,`<div class="attachment-art">学校东门<br>← 临时接送区<br><small>入口示意 · 点击附件列表切换</small></div>`+btn('返回附件','goto:0')):empty('图片已被删除','goto:0','返回附件')}
function pages16(p){const steps=['未出发','已出发','已接到','已送达'];return taskCard(task())+card('接送进度',steps.map((name,i)=>pair(name,i<=model.ride.step?'已记录':'待更新')).join(''))+model.ride.history.map(x=>hint(x)).join('')+(model.ride.step<3?btn('确认'+steps[model.ride.step+1],'open:ride',true):notice('事项已完成，已从首页待处理移出'))+btn('更正进度','open:ride-correct')}
function pages17(p){if(p===0)return card('比赛准备 · '+model.parts.filter(x=>x.done).length+'/'+model.parts.length,checks(model.parts,'parts'))+model.parts.map(x=>btn('分工 · '+x.name,'part-select:'+x.id)).join('');const x=selectedPart();if(p===1)return card(x.name,pair('负责人',x.owner)+pair('准备情况',x.done?'已完成':'待准备')+btn('指定负责人','open:part',true)+btn('取消分配','part-clear'));return card('妈妈的清单待处理',model.parts.filter(x=>x.owner==='妈妈'&&!x.done).map(x=>hint(x.name+' · 周末比赛')).join('')||hint('没有待处理准备项'))}
function pages18(p){const list=activeList();if(p===0)return model.lists.filter(x=>!x.archived).map(x=>card(x.name,pair('进度',x.items.filter(i=>i.done).length+'/'+x.items.length)+btn('打开清单','list-open:'+x.id))).join('')+btn('新建共享清单','open:list-new',true);if(p===1)return card(list.name,checks(list.items,'list'))+input('newItem','添加条目','')+btn('添加','list-add',true)+btn('归档清单','open:list-archive')+btn('删除最后一项','open:list-delete',false,!list.items.length)+(model.deletedListItem?btn('撤销删除','list-undo'):'');return model.lists.filter(x=>x.archived).map(x=>card(x.name,pair('保留条目',x.items.length)+btn('恢复清单','list-restore:'+x.id))).join('')||empty('还没有已归档清单','goto:1','查看当前清单')}
function pages19(p){if(p===0)return model.inbox.filter(x=>!x.date).map(x=>card(x.title,pair('负责人',x.owner)+btn('打开待办','inbox-select:'+x.id))).join('')+btn('添加待办','inbox-new',true);const x=selectedInbox();if(p===1)return input('inboxTitle','待办内容',x?.title||'','text',{max:30,required:true})+input('inboxNote','备注',x?.note||'','textarea')+select('inboxOwner','负责人',x?.owner||'未分配',people)+btn('保存待办','inbox-save')+btn('安排日期','open:schedule',true);return x?.date?card('已排入日历',taskCard(model.tasks.find(t=>t.id===x.id))+btn('移回收集箱','open:unschedule')):empty('还未安排日期','goto:1','选择日期')}
function pages20(p){const r=model.rota;if(p===0)return card(r.name,pair('轮值状态',r.active?'启用':'暂停')+pair('成员顺序',r.members.join(' → '))+btn('编辑规则','goto:1')+btn('预览排班','goto:2',true)+btn(r.active?'暂停轮值':'恢复轮值','rota-toggle'));if(p===1)return input('rotaName','家务名称',r.name,'text',{required:true})+select('first','第一位',r.members[0],people.slice(0,3))+select('second','第二位',r.members[1],people.slice(0,3))+select('third','第三位',r.members[2],people.slice(0,3))+select('period','周期',r.every===7?'每周':'每两周',['每周','每两周'])+input('rotaStart','开始日期',r.start,'date')+btn('保存并预览','rota-save',true);const preview=Array.from({length:4},(_,i)=>({date:datePlus(r.start,i*r.every),owner:r.members[i%r.members.length]}));return preview.map(x=>card(x.date,pair(r.name,x.owner))).join('')+notice('已生成'+r.instances.length+'项，同一规则再次确认不会重复生成')+btn('确认生成四次','rota-generate',true,!r.active)}
function pages21(p){if(p===0)return card('选择课表照片',`<input type="file" name="timetable" accept="image/*" aria-label="选择课表图片">`+hint(model.ocrFile||'也可以使用本页示例课表')+btn('开始识别','ocr-start',true));if(p===1)return notice('正在读取示例课表，完成后进入逐条核对')+btn('完成识别','goto:2',true);if(p===2)return model.courses.map((c,i)=>card(c.title,notice(c.checked?'已核对':'开始时间需要人工核对')+input('courseTitle'+i,'课程',c.title)+input('courseDate'+i,'日期',c.date,'date')+input('courseStart'+i,'开始时间',c.start,'time')+input('courseEnd'+i,'结束时间',c.end,'time')+input('coursePlace'+i,'地点',c.place)+btn('确认这一节','course-check:'+i))).join('')+btn('导入已核对课程','courses-import',true);return card('导入结果',pair('成功',model.courses.filter(c=>c.imported).length)+pair('待核对',model.courses.filter(c=>!c.checked).length)+pair('失败',0))+model.courses.filter(c=>c.imported).map(c=>taskCard(c)).join('')+btn('返回核对剩余课程','goto:2')}
function pages22(p){const v=model.voice;if(p===0)return card('说出一条安排',hint('例如：下周五18点妈妈带小宝去体育馆游泳')+btn('开始录音',v.permission?'voice-start':'open:microphone',true));if(p===1)return `<div class="wave">▂ ▃ ▆ █ ▅ ▂</div>`+notice(v.recording?'录音中 · 点击结束后核对':'录音已停止')+btn('结束并转写','voice-stop',true)+btn('放弃录音','open:voice-discard');if(p===2)return input('transcript','录音转写',v.transcript,'textarea')+taskForm(v.fields)+notice('日期与时间必须核对后保存')+btn('确认保存安排','voice-save',true);const t=model.tasks.find(t=>t.id===v.savedId);return t?taskCard(t):empty('尚未保存语音安排','goto:2','核对后保存')}
function pages23(p){const m=model.menu;if(p===0)return input('mealDate','用餐日期',m.date,'date')+select('meal','餐次',m.meal,['早餐','午餐','晚餐'])+btn('切换餐次','meal-change')+card(m.date+' '+m.meal,pair('做饭人',m.cook)+hint(m.confirmed?'菜单已确认':'菜单待确认')+m.dishes.map(x=>hint(x.name)).join(''))+btn('家人提菜','goto:1')+btn('编辑菜谱','goto:2')+btn('确认菜单','goto:3',true)+btn('打开采购清单','goto:4');if(p===1)return card('想吃什么',m.wishes.map(x=>hint(x)).join(''))+input('wish','我想吃','')+btn('提交提菜','wish-add',true)+btn('加入当前菜单','wish-menu');if(p===2){const dish=m.dishes.find(x=>x.id===model.selectedDishId)||m.dishes[0];return select('dishChoice','选择菜谱',dish?.name||'新建菜谱',[...m.dishes.map(x=>x.name),'新建菜谱'])+btn('载入菜谱','dish-load')+input('dishName','菜名',dish?.name||'','text',{max:30,required:true})+(dish?.ingredients||[]).map((ing,i)=>card('食材'+(i+1),input('ingredientName'+i,'食材名称',ing.name)+input('ingredientQty'+i,'数量',ing.qty,'number')+select('ingredientUnit'+i,'单位',ing.unit,['个','克','千克','条','份'])+btn('移除此项','ingredient-remove:'+i))).join('')+btn('添加食材行','ingredient-add')+btn('保存菜谱','dish-save',true)+btn('删除当前菜谱','open:dish-delete',false,!dish);}if(p===3)return select('cook','谁来做饭',m.cook,people.slice(0,3))+m.dishes.map(x=>card(x.name,x.ingredients.map(i=>pair(i.name,i.qty+i.unit)).join(''))).join('')+btn('确认并生成采购','menu-confirm',true,!m.dishes.length);if(p===4)return card('采购进度 '+m.shopping.filter(x=>x.done).length+'/'+m.shopping.length,shoppingHtml(m.shopping))+input('manualName','手动补充食材','')+input('manualQty','数量',1,'number')+select('manualUnit','单位','份',['份','个','克','千克'])+btn('添加手动采购项','buy-add')+btn('核对菜单变化','goto:5');const fresh=newShopping();return notice('菜单重新计算前核对差异，已购和手动项保留')+card('当前菜单需求',fresh.map(x=>pair(x.name,x.qty+x.unit)).join(''))+card('已购及手动记录',m.shopping.filter(x=>x.done||x.manual).map(x=>pair(x.name,x.qty+x.unit)).join('')||hint('暂无'))+btn('确认更新采购清单','open:buy-diff',true)}
const pageRenderers=[pages1,pages2,pages3,pages4,pages5,pages6,pages7,pages8,pages9,pages10,pages11,pages12,pages13,pages14,pages15,pages16,pages17,pages18,pages19,pages20,pages21,pages22,pages23]
// 同组实例用于演示批量改期、跳过已完成和分页历史。
model.tasks[1].groupId='G01'
for(let i=1;i<4;i++)model.tasks.push({...model.tasks[1],id:'SW'+i,date:datePlus(model.tasks[1].date,i*7),status:i===3?'已完成':'待处理'})
const dialogs={
 ack:['确认已知晓',()=>taskCard(task())+hint('确认当前第'+model.version+'版时间与地点。'),'ack'],
 assign:['安排负责人',()=>taskCard(model.tasks[2])+select('assignOwner','负责人','爸爸',people),'assign'],
 complete:['完成这项安排',()=>taskCard(task())+hint('确认后移出待处理，历史仍可查看。'),'complete'],
 filter:['按家人筛选',()=>select('familyFilter','查看谁的安排',model.filter,['全部家人',...people]),'filter'],
 discard:['放弃复制',()=>hint('放弃本次未提交表单，原事项继续保留。'),'discard'],
 'template-delete':['删除模板',()=>hint('删除选中的模板，已创建事项保留。'),'template-delete'],
 batch:['确认修改后续',()=>notice('按预览修改待处理实例，已完成和取消实例跳过。'),'batch-commit'],
 claim:['我来负责这次接送',()=>taskCard(model.tasks[2])+hint('当前家人爸爸认领，其他家人可查看。'),'claim'],
 conflict:['仍然保存重叠安排',()=>taskCard(model.conflictTask||task())+hint('确认你可以处理两个重叠安排。'),'conflict-save'],
 'notice-delete':['删除公告',()=>hint(model.announcements[0]?.title||'此公告已不存在'),'notice-delete'],
 map:['地点位置',()=>{const l=model.locations.find(x=>x.id===model.selectedLocation);return l?pair('地址',l.address)+pair('纬度',l.lat||'未填写')+pair('经度',l.lng||'未填写')+hint('开发时交接微信地图，坐标缺失时仅显示文字。'):hint('地点已删除')},'close'],
 'location-delete':['删除常用地点',()=>hint('历史事项的地点文字继续保留。'),'location-delete'],
 share:['发送图片给家人',()=>select('group','选择聊天','家庭群',['家庭群','爸爸','妈妈'])+hint('此处演示选群与取消状态，正式版调用微信原生图片菜单。'),'share'],
 files:['添加事项图片',()=>'<input type="file" name="attachments" accept="image/*" multiple aria-label="选择事项附件">'+hint('每项最多6张，每张10MB，也可添加示例入口图。'),'files-add'],
 'file-delete':['删除附件',()=>hint(model.files.find(x=>x.id===model.selectedFile)?.name||'图片已删除'),'file-delete'],
 ride:['更新接送进度',()=>hint('下一步 '+['已出发','已接到','已送达'][model.ride.step])+hint(model.ride.step===2?'送达后将事项标记完成。':'保存操作者和时间。'),'ride'],
 'ride-correct':['更正接送进度',()=>select('rideStep','更正为',['未出发','已出发','已接到','已送达'][model.ride.step],['未出发','已出发','已接到','已送达'])+input('reason','更正原因','','textarea'),'ride-correct'],
 part:['指定准备项负责人',()=>hint(selectedPart().name)+select('partOwner','负责人',selectedPart().owner,people),'part-assign'],
 'list-new':['新建共享清单',()=>input('listName','清单名称','','text',{max:30,required:true}),'list-new'],
 'list-archive':['归档清单',()=>hint('保留所有条目和勾选记录，可从归档恢复。'),'list-archive'],
 'list-delete':['删除最后一项',()=>hint(activeList().items.at(-1)?.name||'没有条目'),'list-delete'],
 schedule:['排入日历',()=>input('scheduleDate','安排日期','2026-12-06','date',{required:true})+input('scheduleTime','开始时间','','time'),'schedule'],
 unschedule:['移回收集箱',()=>hint('从月历移出，保留同一条记录及历史。'),'unschedule'],
 microphone:['使用麦克风',()=>hint('录音只用于填写安排，识别后由你核对。正式版使用微信权限弹窗。'),'microphone'],
 'voice-discard':['放弃本次录音',()=>hint('丢弃转写草稿并返回语音入口。'),'voice-discard'],
 'dish-delete':['删除当前菜谱',()=>hint((model.menu.dishes.find(x=>x.id===model.selectedDishId)||model.menu.dishes[0])?.name||'菜单为空')+hint('采购清单先保留，请核对差异后更新。'),'dish-delete'],
 'buy-diff':['确认采购差异',()=>hint('合并同名同单位食材，保留已买和手动项。'),'buy-diff']
}
const additions = {...roadmapP1Additions, ...roadmapP2Additions, ...roadmapP3Additions}
for (const [key, addition] of Object.entries(additions)) {
  const id = Number(key)
  roadmap.push({...addition,id,addition,screens:addition.screens.map((screen,i)=>({...screen,id:'F'+id+'-P'+(i+1)}))})
}
roadmap.sort((a,b)=>a.phase-b.phase || ((a.id>=24)!==(b.id>=24) && a.phase===1 ? (a.id>=24 ? -1 : 1) : a.id-b.id))
const commonFaults = {
  loading:{title:'正在读取最新数据',body:'请稍候。正在读取当前家庭的数据。',label:'演示加载完成'},
  empty:{title:'当前范围没有内容',body:'先确认筛选和日期，或从正常入口添加记录。',label:'返回当前页面'},
  network:{title:'暂时无法连接',body:'你填写的内容已保留。网络恢复后可以重试。',label:'重试'},
  permission:{title:'你已无法访问此家庭',body:'已隐藏此家庭的内容。请从家庭选择入口返回有权限的家庭。',label:'返回家庭入口'},
}
let problem = false
function getDialog(feature, key) {
  if (feature.addition) return feature.addition.dialogs[key]
  const def = dialogs[key]
  return def && {title:def[0],body:def[1],action:def[2],confirm:def[2]==='close'?'知道了':'确认'}
}
function renderFault(feature) {
  const info = commonFaults[fault] || (feature.addition?feature.addition.faults[Number(fault)]:{
    title:feature.errors[Number(fault)],body:feature.edge,label:feature.recover[Number(fault)],
  })
  const normal = fault==='empty'||fault==='loading'
  return `<section class="state ${normal?'':'error'}" role="${normal?'status':'alert'}"><strong>${e(info.title)}</strong><p>${e(info.body)}</p>${btn(info.label,'recover',true)}${fault==='permission'?'':btn('退出异常预览','fault-close')}</section>`
}
function render() {
  const f=getFeature(), screen=f.screens[pageIndex]
  document.getElementById('tools').innerHTML=['all','0','1','2','3','4'].map(x=>btn(x==='all'?'全部 '+roadmap.length+' 项':'P'+x,'phase:'+x,x===phase)).join('')+btn('重置本项表单','reset')
  document.getElementById('sidebar').innerHTML=roadmap.filter(x=>phase==='all'||String(x.phase)===phase).map(x=>btn(String(x.id).padStart(2,'0')+' '+x.name,'feature:'+x.id,x.id===current)).join('')
  const dialog = modal && !fault && getDialog(f,modal)
  const layer = dialog ? `<div class="scrim"><section class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title"><div class="handle"></div><h3 id="sheet-title" tabindex="-1">${e(dialog.title)}</h3>${dialog.body()}${message?`<p class="inline-error" role="alert">${e(message)}</p>`:''}<div class="modal-actions">${btn('取消','close')}${btn(dialog.confirm,dialog.action,true)}</div></section></div>` : ''
  const content = fault ? renderFault(f) : (f.addition ? screen.render() : pageRenderers[current-1](pageIndex))
  const faultButtons = f.addition ? f.addition.faults.map((x,i)=>btn(x.title,'fault:'+i)) : f.errors.map((x,i)=>btn(x,'fault:'+i))
  const faultLabels = {loading:'加载',empty:'空态',network:'网络失败',permission:'权限失效'}
  const modalPreview = f.addition ? `<h3>弹层预览</h3><div class="state-selector">${Object.entries(f.addition.dialogs).map(([key,def])=>btn(def.title,'inspect-modal:'+key)).join('')}</div>` : ''
  const feedback = message&&!dialog ? `<p class="${problem||!f.addition?'inline-error':'notice'}" role="${problem?'alert':'status'}">${e(message)}</p>` : ''
  document.getElementById('workspace').innerHTML=`<h2>${f.id} · P${f.phase} ${e(f.name)}</h2><p class="caption">入口 ${e(f.entry)}</p><div class="diagram">${f.screens.map((x,i)=>btn(x.id+' '+x.name,'page:'+i,i===pageIndex)).join('')}</div><div class="screen-grid"><div><p class="screen-label">${screen.id} · ${e(screen.name)}</p><div class="phone" data-screen="${screen.id}"><div class="status"><span>9:41</span><span>微信 ▰</span></div><div class="nav">${btn('‹','back')}<span>${e(screen.name)}</span><span>•••</span></div><div class="body" ${dialog?'inert':''}>${feedback}${content}</div><div class="foot" ${dialog?'inert':''}>${btn('返回','back')}${f.addition?'':`<span class="caption">${model.tasks.length}项家庭安排</span>`}</div>${layer}</div></div><aside><h3>页面交互</h3><p>${e(f.flow)}</p>${modalPreview}<h3>异常状态</h3><div class="state-selector">${faultButtons.join('')}${Object.entries(faultLabels).map(([key,label])=>btn(label,'fault:'+key)).join('')}</div><h3>业务规则</h3><p>${e(f.rule)}</p><p>${e(f.edge)}</p><p class="caption">表单和确认操作会更新此处的演示数据，刷新可重新开始。</p></aside></div>`
  if(dialog) document.getElementById('sheet-title').focus({preventScroll:true})
}
function required(value,label,max=200){if(!String(value||'').trim())throw Error('请填写'+label);if([...value].length>max)throw Error(label+'最多'+max+'字')}
function saveTask(t){const error=validateTask(t);if(error)throw Error(error);model.tasks.push({...t,id:uid('S'),status:'待处理'});return model.tasks.at(-1)}
function commit(action,arg){
 switch(action){
 case 'day-task':model.viewTask=arg;go(2);break
 case 'family-task':model.viewTask=arg;go(1);break
 case 'ack':model.ack.爸爸=model.version;go(2);break
 case 'ack-version':model.version++;task().place=task().place==='学校东门'?'学校南门':'学校东门';log('接送地点更新','原地点',task().place,'时间地点');break
 case 'assign':model.tasks[2].owner=draft.assignOwner||'爸爸';log('安排接送负责人','未分配',model.tasks[2].owner,'负责人');go(1);break
 case 'complete':task().status='已完成';log('完成安排','待处理','已完成');go(2);break
 case 'filter':model.filter=draft.familyFilter||model.filter;go(1);break
 case 'filter-reset':model.filter='全部家人';go(0);break
 case 'week-filter':model.from=draft.from||model.from;model.showStatus=draft.showStatus||model.showStatus;draft={};break
 case 'discard':go(0);break
 case 'copy-save':{const values=taskValues({...task(),date:'2026-12-10'});const saved=saveTask(values);saved.items=(draft.copyChecks??'水壶、接送卡').split('、').filter(Boolean).map((name,i)=>({id:'CP'+i,name,done:false}));model.copyId=saved.id;go(2);break}
 case 'template-delete-open':model.selectedTemplate=arg;modal='template-delete';break
 case 'template-new':model.selectedTemplate='';go(1);break
 case 'template-edit':model.selectedTemplate=arg;go(1);break
 case 'template-use':model.selectedTemplate=arg;go(2);break
 case 'template-save':{required(draft.templateName??model.templates.find(x=>x.id===model.selectedTemplate)?.name,'模板名称',30);const old=model.templates.find(x=>x.id===model.selectedTemplate);const t={id:old?.id||uid('T'),name:draft.templateName??old?.name,title:draft.title??old?.title??'',start:draft.start??old?.start,place:draft.place??old?.place,owner:draft.owner??old?.owner,checklist:draft.checklist??old?.checklist};required(t.title,'默认事项',30);if(old)Object.assign(old,t);else model.templates.push(t);model.selectedTemplate=t.id;go(0);break}
 case 'template-delete':model.templates=model.templates.filter(t=>t.id!==model.selectedTemplate);go(0);break
 case 'template-create':{const t=model.templates.find(x=>x.id===model.selectedTemplate);const saved=saveTask(taskValues({...task(),...t,end:'',date:'2026-12-11'}));saved.items=t.checklist.split('、').filter(Boolean).map((name,i)=>({id:'TC'+i,name,done:false}));model.copyId=saved.id;message='已创建 '+saved.date+' '+saved.title;break}
 case 'batch-preview':{const t={...model.tasks[1],start:draft.start||model.tasks[1].start,end:draft.end||model.tasks[1].end,place:draft.place??model.tasks[1].place};const err=validateTask(t);if(err)throw Error(err);model.batchDraft={...t,scope:draft.scope||'本次及后续'};go(2);break}
 case 'batch-commit':{if(!model.batchDraft)throw Error('请先预览改期范围');let success=0,skipped=0;for(const t of model.tasks.filter(x=>x.groupId==='G01')){if(t.status!=='待处理'){skipped++;continue}if(model.batchDraft.scope==='仅本次'&&t.id!==model.tasks[1].id)continue;Object.assign(t,{start:model.batchDraft.start,end:model.batchDraft.end,place:model.batchDraft.place});success++}model.batchResult={success,skipped,failed:0};go(3);break}
 case 'claim':if(model.tasks[2].owner!=='未分配')throw Error('家人已认领，请查看最新负责人');model.tasks[2].owner='爸爸';log('主动认领', '未分配','爸爸','负责人');go(2);break
 case 'conflict-check':{const t=taskValues({id:'new',title:'家长会',date:'2026-12-04',start:'18:30',end:'19:30',place:'学校礼堂',owner:'妈妈'});const err=validateTask(t);if(err)throw Error(err);model.conflictTask=t;if(overlaps(t).length)go(1);else{model.conflictSaved=saveTask(t).id;go(2)}break}
 case 'conflict-save':model.conflictSaved=saveTask(model.conflictTask).id;go(2);break
 case 'notice-new':model.editingNewNotice=true;go(2);draft={noticeTitle:'',noticeBody:'',noticeLink:'不关联'};break
 case 'notice-ack':if(!model.announcements[0].ack.includes('爸爸'))model.announcements[0].ack.push('爸爸');go(3);break
 case 'notice-pin':model.announcements[0].pinned=!model.announcements[0].pinned;break
 case 'notice-delete':model.announcements.shift();go(0);break
 case 'notice-save':{const old=model.editingNewNotice?null:model.announcements[0];const title=draft.noticeTitle??old?.title;const body=draft.noticeBody??old?.body;required(title,'公告标题',60);required(body,'正文',2000);const a={id:old?.id||uid('A'),title,body,pinned:old?.pinned||false,version:(old?.version||0)+1,ack:['爸爸'],linked:(draft.noticeLink??(old?.linked?'接小宝放学':'不关联'))==='不关联'?'':'S01'};if(old)Object.assign(old,a);else model.announcements.unshift(a);model.editingNewNotice=false;go(1);break}
 case 'events-filter':model.eventType=draft.eventType||model.eventType;draft={};break
 case 'event-select':model.selectedEvent=model.events.filter(x=>model.eventType==='全部'||x.type===model.eventType)[Number(arg)];go(1);break
 case 'search':model.query=draft.query??model.query;for(const key of ['searchStart','searchEnd','searchOwner','searchStatus'])model[key]=draft[key]??model[key];if(model.searchEnd<model.searchStart)throw Error('截止日期不能早于起始日期');go(1);break
 case 'search-clear':model.query='';model.searchOwner='全部家人';model.searchStatus='全部';go(0);break
 case 'search-select':model.searchSelected=arg;go(2);break
 case 'location-select':model.selectedLocation=arg;go(2);break
 case 'location-new':model.selectedLocation='';go(1);break
 case 'location-save':{const old=model.locations.find(x=>x.id===model.selectedLocation);const l={id:old?.id||uid('L'),name:draft.locationName??old?.name,address:draft.address??old?.address??'',note:draft.locationNote??old?.note??'',lat:draft.lat??old?.lat??'',lng:draft.lng??old?.lng??''};required(l.name,'地点名称',30);if((l.lat&&!Number.isFinite(Number(l.lat)))||(l.lng&&!Number.isFinite(Number(l.lng))))throw Error('请填写有效经纬度');if(old)Object.assign(old,l);else model.locations.push(l);model.selectedLocation=l.id;go(2);break}
 case 'location-delete':model.locations=model.locations.filter(x=>x.id!==model.selectedLocation);go(0);break
 case 'location-apply':{const l=model.locations.find(x=>x.id===model.selectedLocation);task().place=l.name;message='当前安排已使用 '+l.name+' · '+l.note;break}
 case 'poster-build':model.posterTime=new Date().toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'});go(1);break
 case 'poster-save':model.savedImage=true;go(2);break
 case 'share':model.shareGroup=draft.group||'家庭群';modal=null;message='选群演示已交给 '+model.shareGroup+'；真实发送由微信原生面板完成';break
 case 'files-add':{const selected=model.pendingFiles||[{name:'学校入口示例.png',size:1000}];if(model.files.length+selected.length>6)throw Error('每项最多6张图片');if(selected.some(f=>f.size>10*1024*1024))throw Error('单张图片不能超过10MB');model.files.push(...selected.map(f=>({id:uid('I'),name:f.name,status:'待上传'})));model.pendingFiles=null;go(1);break}
 case 'file-upload':model.files.find(x=>x.id===arg).status='已上传';break
 case 'files-upload':model.files.forEach(x=>x.status='已上传');message='已上传 '+model.files.length+'张';break
 case 'file-preview':if(model.files.find(x=>x.id===arg)?.status!=='已上传')throw Error('请先上传图片再预览');model.selectedFile=arg;go(2);break
 case 'file-delete':model.files=model.files.filter(x=>x.id!==model.selectedFile);go(0);break
 case 'ride':model.ride.step=Math.min(3,model.ride.step+1);model.ride.history.push('爸爸 · '+['未出发','已出发','已接到','已送达'][model.ride.step]+' · 本次操作');if(model.ride.step===3)task().status='已完成';go(model.ride.step);break
 case 'ride-correct':{required(draft.reason,'更正原因');model.ride.step=['未出发','已出发','已接到','已送达'].indexOf(draft.rideStep||'未出发');task().status=model.ride.step===3?'已完成':'待处理';model.ride.history.push('更正为'+['未出发','已出发','已接到','已送达'][model.ride.step]+' · '+draft.reason);go(model.ride.step);break}
 case 'part-select':model.selectedPart=arg;go(1);break
 case 'part-assign':selectedPart().owner=draft.partOwner||selectedPart().owner;go(2);break
 case 'part-clear':selectedPart().owner='未分配';message='已移出原负责人的待处理';break
 case 'list-open':model.selectedList=arg;go(1);break
 case 'list-new':required(draft.listName,'清单名称',30);model.lists.unshift({id:uid('Q'),name:draft.listName,archived:false,items:[]});model.selectedList=model.lists[0].id;go(1);break
 case 'list-add':required(draft.newItem,'条目',60);activeList().items.push({id:uid('Q'),name:draft.newItem,done:false});draft.newItem='';break
 case 'list-archive':activeList().archived=true;go(2);break
 case 'list-restore':model.selectedList=arg;activeList().archived=false;go(1);break
 case 'list-delete':model.deletedListItem=activeList().items.pop();modal=null;break
 case 'list-undo':if(model.deletedListItem)activeList().items.push(model.deletedListItem);model.deletedListItem=null;break
 case 'inbox-select':model.selectedInbox=arg;go(1);break
 case 'inbox-new':model.selectedInbox='';go(1);break
 case 'inbox-save':{let x=selectedInbox();required(draft.inboxTitle??x?.title,'待办内容',30);const vals={title:draft.inboxTitle??x?.title,note:draft.inboxNote??x?.note??'',owner:draft.inboxOwner??x?.owner??'未分配'};if(x)Object.assign(x,vals);else{model.inbox.push({id:uid('B'),...vals,date:''});model.selectedInbox=model.inbox.at(-1).id}message='已保存到收集箱';break}
 case 'schedule':{const x=selectedInbox();if(!x)throw Error('请先保存待办');x.date=draft.scheduleDate||'2026-12-06';let t=model.tasks.find(t=>t.id===x.id);if(!t){t={...x,start:draft.scheduleTime||'',end:'',place:'',status:'待处理'};model.tasks.push(t)}else Object.assign(t,{date:x.date,start:draft.scheduleTime||''});go(2);break}
 case 'unschedule':{const x=selectedInbox();x.date='';model.tasks=model.tasks.filter(t=>t.id!==x.id);go(0);break}
 case 'rota-toggle':model.rota.active=!model.rota.active;break
 case 'rota-save':{const r=model.rota;const members=[draft.first??r.members[0],draft.second??r.members[1],draft.third??r.members[2]];if(new Set(members).size!==members.length)throw Error('轮值成员不能重复');required(draft.rotaName??r.name,'家务名称',30);Object.assign(r,{name:draft.rotaName??r.name,members,start:draft.rotaStart||r.start,every:(draft.period||'每周')==='每周'?7:14});go(2);break}
 case 'rota-generate':{const r=model.rota;if(!r.active)throw Error('轮值已暂停');for(let i=0;i<4;i++){const date=datePlus(r.start,i*r.every);if(r.instances.some(x=>x.date===date))continue;const t={id:uid('R'),title:r.name,date,start:'',end:'',place:'家里',owner:r.members[i%r.members.length],status:'待处理'};r.instances.push(t);model.tasks.push(t)}message='已生成 '+r.instances.length+'项，相同批次不重复';break}
 case 'ocr-start':go(1);break
 case 'course-check':{const i=Number(arg),c=model.courses[i];Object.assign(c,{title:draft['courseTitle'+i]??c.title,date:draft['courseDate'+i]??c.date,start:draft['courseStart'+i]??c.start,end:draft['courseEnd'+i]??c.end,place:draft['coursePlace'+i]??c.place});const err=validateTask(c);if(err)throw Error(err);c.checked=true;message=c.title+'已人工核对';break}
 case 'courses-import':for(const c of model.courses.filter(x=>x.checked&&!x.imported)){model.tasks.push({...c,status:'待处理'});c.imported=true}go(3);break
 case 'microphone':model.voice.permission=true;model.voice.recording=true;go(1);break
 case 'voice-start':model.voice.recording=true;go(1);break
 case 'voice-stop':model.voice.recording=false;go(2);break
 case 'voice-discard':model.voice.recording=false;go(0);break
 case 'voice-save':{const t=taskValues(model.voice.fields);model.voice.savedId=saveTask(t).id;model.voice.fields=t;model.voice.transcript=draft.transcript||model.voice.transcript;go(3);break}
 case 'meal-change':{model.meals ||= {};model.meals[model.menu.date+'|'+model.menu.meal]=structuredClone(model.menu);const date=draft.mealDate||model.menu.date,meal=draft.meal||model.menu.meal;model.menu=model.meals[date+'|'+meal]||{date,meal,cook:'妈妈',confirmed:false,version:1,wishes:[],dishes:[],shopping:[],manual:[]};draft={};message='已切换到 '+date+' '+meal;break}
 case 'wish-add':required(draft.wish,'想吃的菜',30);model.menu.wishes.push(draft.wish);draft.wish='';break
 case 'wish-menu':{const name=model.menu.wishes.at(-1);if(name&&!model.menu.dishes.some(x=>x.name===name))model.menu.dishes.push({id:uid('D'),name,ingredients:[]});go(0);break}
 case 'dish-load':{const choice=draft.dishChoice;let dish=model.menu.dishes.find(x=>x.name===choice);if(!dish){dish={id:uid('D'),name:'新菜谱',ingredients:[]};model.menu.dishes.push(dish)}model.selectedDishId=dish.id;draft={};break}
 case 'ingredient-add':{const dish=model.menu.dishes.find(x=>x.id===model.selectedDishId)||model.menu.dishes[0];if(!dish)throw Error('请先新建菜谱');dish.ingredients.push({name:'',qty:1,unit:'个'});break}
 case 'ingredient-remove':{const dish=model.menu.dishes.find(x=>x.id===model.selectedDishId)||model.menu.dishes[0];dish.ingredients.splice(Number(arg),1);draft={};break}
 case 'dish-save':{const m=model.menu;const dish=m.dishes.find(x=>x.id===model.selectedDishId)||m.dishes[0];if(!dish)throw Error('请先新建菜谱');const name=draft.dishName??dish.name;required(name,'菜名',30);const ingredients=dish.ingredients.map((old,i)=>{const ing={name:draft['ingredientName'+i]??old.name,qty:Number(draft['ingredientQty'+i]??old.qty),unit:draft['ingredientUnit'+i]??old.unit};required(ing.name,'食材名称',30);if(!(ing.qty>0)||Math.abs(Math.round(ing.qty*100)-ing.qty*100)>0.000001)throw Error('数量须大于0，最多两位小数');return ing});dish.name=name;dish.ingredients=ingredients;m.version++;m.confirmed=false;draft={};message='菜谱已更新，请核对采购差异';break}
 case 'dish-delete':{const dish=model.menu.dishes.find(x=>x.id===model.selectedDishId)||model.menu.dishes[0];model.menu.dishes=model.menu.dishes.filter(x=>x.id!==dish?.id)};model.menu.version++;model.menu.confirmed=false;go(5);break
 case 'menu-confirm':model.menu.cook=draft.cook||model.menu.cook;model.menu.confirmed=true;if(!model.menu.shopping.length)model.menu.shopping=newShopping();go(4);break
 case 'buy-add':{required(draft.manualName,'采购项',30);const qty=Number(draft.manualQty||1);if(!(qty>0)||Math.abs(Math.round(qty*100)-qty*100)>0.000001)throw Error('数量须大于0');model.menu.shopping.push({id:uid('M'),name:draft.manualName,qty,unit:draft.manualUnit||'份',done:false,manual:true});draft.manualName='';break}
 case 'buy-diff':{const preserved=model.menu.shopping.filter(x=>x.done||x.manual);const updated=newShopping().filter(x=>!preserved.some(p=>p.id===x.id));model.menu.shopping=[...preserved,...updated];model.menu.confirmed=true;go(4);break}
 default:throw Error('未定义操作 '+action)
 }
}
document.addEventListener('input',event=>{
  const field=event.target
  if(!field.name||field.type==='file')return
  draft[field.name]=field.value
  for(const counter of document.querySelectorAll('[data-count-for]')){
    if(counter.dataset.countFor===field.name)counter.textContent=[...field.value].length+' / '+counter.dataset.countMax+' 字'
  }
})
document.addEventListener('change',event=>{if(event.target.type==='file'){const files=[...event.target.files];if(event.target.name==='attachments')model.pendingFiles=files.map(x=>({name:x.name,size:x.size}));else model.ocrFile=files[0]?.name;return}const toggle=event.target.dataset.toggle;if(!toggle)return;const separator=toggle.indexOf(':');const scope=toggle.slice(0,separator),id=toggle.slice(separator+1);const collection=scope==='parts'?model.parts:scope==='list'?activeList().items:scope==='buy'?model.menu.shopping:model.tasks.find(t=>t.id===model.copyId)?.items;const item=collection?.find(x=>x.id===id);if(item)item.done=event.target.checked;render()})
function recoverFault(f) {
  const was=fault
  fault=null
  if (was==='permission') {
    go(0)
    message='已返回演示家庭 · 我的家'
  } else if (f.addition) {
    const special=f.addition.faults[Number(was)]
    if(special)f.addition.act(special.action)
    else if(f.addition.recoverCommon)f.addition.recoverCommon(was)
    else if(was==='network')message='已重新连接，可以继续操作'
  } else if(current===8&&was==='0'){
    model.tasks[2].owner='妈妈'; go(2)
  } else if(current===15){
    model.files.filter(x=>x.status!=='已上传').forEach(x=>x.status='已上传'); go(1)
  } else if(current===21)go(2)
  else if(current===22)go(2)
  else if(current===23)go(5)
  else message='已重新获取当前对象，请核对后继续'
}
function closeSheet() {
  draft=modalSnapshot||draft
  modal=null
  modalSnapshot=null
}
document.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&modal){closeSheet();message='';render()}
})
document.addEventListener('click',event=>{
  const b=event.target.closest('[data-action]')
  if(!b||b.disabled)return
  const separator=b.dataset.action.indexOf(':')
  const action=separator<0?b.dataset.action:b.dataset.action.slice(0,separator)
  const arg=separator<0?undefined:b.dataset.action.slice(separator+1)
  const f=getFeature()
  message='';problem=false
  try{
    if(action==='feature'){current=Number(arg);go(0)}
    else if(action==='phase'){phase=arg;current=roadmap.find(x=>arg==='all'||String(x.phase)===arg).id;go(0)}
    else if(action==='page'||action==='goto'){
      go(Number(arg))
      if(action==='page'&&current===16){model.ride.step=pageIndex;task().status=pageIndex===3?'已完成':'待处理'}
      if(action==='page'&&current===22&&pageIndex===1)model.voice.recording=true
    }
    else if(action==='back'){
      if(modal)closeSheet()
      else if(fault==='permission')recoverFault(f)
      else if(fault)fault=null
      else if(f.addition?.back)f.addition.back()
      else go(Math.max(0,pageIndex-1))
    }
    else if(action==='open'||action==='inspect-modal'){
      const def=getDialog(f,arg)
      if(!def)throw Error('这个弹层未定义')
      fault=null
      modalSnapshot={...draft}
      if(action==='inspect-modal')def.prepare?.()
      modal=arg
    }
    else if(action==='close')closeSheet()
    else if(action==='fault'){if(modal)closeSheet();fault=arg}
    else if(action==='fault-close')fault=null
    else if(action==='recover')recoverFault(f)
    else if(action==='reset'){draft={};message='当前表单已重置'}
    else if(f.addition){
      const active=modal
      f.addition.act(action,arg)
      if(active&&modal===active&&getDialog(f,active)?.action===action){modal=null;modalSnapshot=null}
    }
    else if(action==='file-delete'&&arg){model.selectedFile=arg;modal='file-delete'}
    else{commit(action,arg);if(action!=='share'&&action!=='template-delete-open')modal=null}
  }catch(error){message=error.message;problem=true}
  render()
})
render()
