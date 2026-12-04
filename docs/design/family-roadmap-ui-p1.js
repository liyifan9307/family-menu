// The prototype clock is fixed so date and expiry examples are reproducible.
const roadmapToday = '2026-12-03'
const roadmapNow = Date.parse('2026-12-03T10:00:00+08:00')
const roadmapDay = 86400000
const dateKinds = ['生日', '纪念日', '证件到期', '其他']
const dateRepeats = ['不重复', '每年重复']
const dateLeads = ['不提醒', '当天', '提前 1 天', '提前 3 天', '提前 7 天']
const leadDays = {当天:0, '提前 1 天':1, '提前 3 天':3, '提前 7 天':7}
const dateState = {
  selected:'D24-1', filter:'即将到来', editing:'', previewMonth:'2026-12', previewDay:roadmapToday,
  items:[
    {id:'D24-1', title:'爷爷生日', kind:'生日', date:'2020-12-05', repeat:'每年重复', lead:'提前 3 天', note:'周六下午一起吃蛋糕。', owner:'爸爸', version:1},
    {id:'D24-2', title:'小宝证件到期', kind:'证件到期', date:'2026-12-10', repeat:'不重复', lead:'提前 7 天', note:'提前准备换证材料。', owner:'妈妈', version:1},
    {id:'D24-3', title:'家庭合照纪念日', kind:'纪念日', date:'2026-11-20', repeat:'不重复', lead:'不提醒', note:'', owner:'爸爸', version:1},
  ],
}
const blankDate = () => ({title:'', kind:'生日', date:roadmapToday, repeat:'每年重复', lead:'提前 3 天', note:''})
const importantDate = () => dateState.items.find(item => item.id === dateState.selected)
const dateBeingEdited = () => dateState.items.find(item => item.id === dateState.editing)
const beijingLabel = value => new Date(value + 8 * 3600000).toISOString().slice(0, 16).replace('T',' ')
const dayDifference = (date, from=roadmapToday) => (Date.parse(date+'T00:00:00Z')-Date.parse(from+'T00:00:00Z')) / roadmapDay
function validRoadmapDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number(value.slice(0,4)) > 0 &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value
}
function nextImportantDate(item, from=roadmapToday) {
  if (item.repeat === '不重复' || item.date >= from) return item.date
  const startYear = Number(from.slice(0, 4))
  const monthDay = item.date.slice(5)
  function occurrence(year) {
    const day = year + '-' + monthDay
    return monthDay === '02-29' && !validRoadmapDate(day) ? year + '-02-28' : day
  }
  const thisYear = occurrence(startYear)
  return thisYear >= from ? thisYear : occurrence(startYear + 1)
}
function dateStatus(item, from=roadmapToday) {
  const days = dayDifference(nextImportantDate(item,from),from)
  if (days === 0) return '就是今天'
  if (days > 0) return '还有 ' + days + ' 天'
  return '已过 ' + Math.abs(days) + ' 天'
}
const dateOrder = (a,b) => nextImportantDate(a).localeCompare(nextImportantDate(b)) || a.id.localeCompare(b.id)
function dateCard(item, callToAction='查看详情') {
  return card(item.title, `<span class="badge">${e(item.kind)}</span>` + pair('日期',nextImportantDate(item)) +
    pair('状态',dateStatus(item)) + btn(callToAction,'dates-view:'+item.id))
}
function importantDateList() {
  const past = dateState.filter === '已过去'
  const rows = dateState.items.filter(item => (dayDifference(nextImportantDate(item))<0) === past).sort(dateOrder)
  return btn('即将到来','dates-filter:即将到来',!past) + btn('已过去','dates-filter:已过去',past) +
    (rows.length ? rows.map(item=>dateCard(item)).join('') : card(past?'暂无已过去的日期':'还没有即将到来的日期', hint(past?'已经过去的单次日期会出现在这里。':'可以添加生日、纪念日和到期日期。'))) +
    btn('添加重要日期','dates-new',true) + btn('查看首页与月历','goto:3')
}
function importantDateDetail() {
  const item = importantDate()
  if (!item) return empty('这条日期已不存在','goto:0','返回日期列表')
  const next = nextImportantDate(item)
  return `<section class="hero">${e(item.kind)}<br><strong>${e(item.title)}</strong><p>${e(dateStatus(item))}</p></section>` +
    card('日期信息',pair('原始日期',item.date)+pair(item.repeat==='每年重复'?'下一次日期':'发生日期',next)+pair('重复',item.repeat)+pair('站内提醒',item.lead)+pair('备注',item.note||'未填写')+pair('记录人',item.owner)) +
    (item.owner==='爸爸'?btn('编辑日期','dates-edit',true)+btn('删除日期','open:dates-delete'):hint('记录人或家庭管理员可以编辑。')) + btn('返回列表','goto:0')
}
function importantDateForm() {
  const item = dateBeingEdited() || blankDate()
  return input('dateTitle','名称',item.title,'text',{max:30,required:true}) + select('dateKind','类型',item.kind,dateKinds) +
    input('dateDate','日期（公历）',item.date,'date',{required:true}) + select('dateRepeat','重复',item.repeat,dateRepeats) +
    select('dateLead','站内提醒',item.lead,dateLeads) + input('dateNote','备注',item.note,'textarea',{max:120}) +
    hint('每年重复的 2 月 29 日在非闰年显示为 2 月 28 日。') + btn('保存日期','dates-save',true) + btn('取消','dates-back-form')
}
function importantDateReminders() {
  const {previewDay:day,previewMonth:month} = dateState
  const reminders = dateState.items.filter(item=>{
    const days = dayDifference(nextImportantDate(item,day),day)
    return Object.hasOwn(leadDays,item.lead)&&days>=0&&days<=leadDays[item.lead]
  }).sort((a,b)=>nextImportantDate(a,day).localeCompare(nextImportantDate(b,day)))
  const markers = dateState.items.map(item=>({item,date:nextImportantDate(item,month+'-01')}))
    .filter(row=>row.date.startsWith(month)).sort((a,b)=>a.date.localeCompare(b.date))
  const first = new Date(month+'-01T00:00:00Z')
  const offset = (first.getUTCDay()+6)%7
  const length = new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate()
  const calendar = '<div class="roadmap-month" aria-label="'+e(month)+'月历">'+
    [...'一二三四五六日'].map(day=>'<span>'+day+'</span>').join('')+
    '<span aria-hidden="true"></span>'.repeat(offset)+Array.from({length},(_,index)=>{
      const date=month+'-'+String(index+1).padStart(2,'0')
      const matches=markers.filter(row=>row.date===date)
      return matches.length
        ? '<button class="date-marker" data-action="dates-preview-marker:'+e(date)+'" aria-label="'+e(date)+'，'+matches.length+' 项重要日期">'+(index+1)+'<span aria-hidden="true">•</span></button>'
        : '<span>'+(index+1)+'</span>'
    }).join('')+'</div>'
  const selected = dateState.markerDay && markers.filter(row=>row.date===dateState.markerDay)
  return card('首页 · 重要日期提醒',
    input('datePreviewDay','查看哪一天',day,'date')+btn('查看提醒','dates-preview-day')+
    (reminders.length?reminders.map(item=>pair(item.title,dateStatus(item,day))+btn('查看 '+item.title,'dates-view:'+item.id)).join(''):hint('这一天没有进入提醒时间的日期。'))) +
    card('月历 · '+month,
      input('datePreviewMonth','查看月份',month,'month')+btn('切换月份','dates-preview-month')+calendar+
      (selected?.length?selected.map(row=>pair(row.date,row.item.title)+btn('查看 '+row.item.title,'dates-view:'+row.item.id)).join(''):
      hint(markers.length?'点击带圆点的日期查看当天的重要日期。':'这个月没有重要日期。'))) + btn('管理重要日期','goto:0',true)
}
const dateAdditions = {
  phase:1, name:'重要日期与倒计时', entry:'首页重要日期入口、月历标记',
  flow:'从列表打开日期，新增或编辑后，首页倒计时与月历使用同一条记录。',
  rule:'北京时间按自然日计算。每年重复以公历月日为准，非闰年将 2 月 29 日显示为 2 月 28 日。提醒在首页展示。',
  edge:'单次日期过期进入历史。版本变动时先核对家人的修改，再决定是否应用自己的草稿。',
  screens:[{name:'日期列表',render:importantDateList},{name:'重要日期详情',render:importantDateDetail},{name:'新建或编辑',render:importantDateForm},{name:'首页和月历提醒',render:importantDateReminders}],
  dialogs:{
    'dates-delete':{title:'删除这条重要日期？',body:()=>pair('日期',importantDate()?.title||'已不存在')+hint('从日期列表、首页提醒和月历移除。'),confirm:'删除日期',action:'dates-delete'},
    'dates-discard':{title:'放弃未保存内容？',body:()=>hint('退出后，本次表单修改会丢弃。'),confirm:'放弃修改',action:'dates-discard'},
  },
  faults:[
    {title:'日期填写有误',body:'例如 2027 年 2 月没有 29 日。请选择有效的公历日期。',label:'修改日期',action:'dates-fix'},
    {title:'日期被家人更新',body:'当前草稿仍在。加载最新版本后，核对差异再保存。',label:'核对最新日期',action:'dates-sync'},
    {title:'这条日期已被删除',body:'首页和月历已移除该日期。返回列表可查看其他日期。',label:'返回日期列表',action:'dates-missing'},
    {title:'没有编辑权限',body:'只有记录人和家庭管理员可以更改这个日期。',label:'查看只读详情',action:'dates-readonly'},
  ],
  back(){ if(pageIndex===2) this.act('dates-back-form'); else go(0) },
  act(action,arg){
    switch(action){
      case 'dates-filter': dateState.filter=arg; break
      case 'dates-preview-day': {
        const value=draft.datePreviewDay??dateState.previewDay
        if(!validRoadmapDate(value))throw Error('请选择有效的日期')
        dateState.previewDay=value;delete draft.datePreviewDay;break
      }
      case 'dates-preview-month': {
        const value=draft.datePreviewMonth??dateState.previewMonth
        if(!validRoadmapDate(value+'-01'))throw Error('请选择有效的月份')
        dateState.previewMonth=value;dateState.markerDay='';delete draft.datePreviewMonth;break
      }
      case 'dates-preview-marker': dateState.markerDay=arg; break
      case 'dates-view': dateState.selected=arg; go(1); break
      case 'dates-new': dateState.editing=''; go(2); break
      case 'dates-edit': if(importantDate()?.owner!=='爸爸') throw Error('没有编辑权限'); dateState.editing=dateState.selected; go(2); break
      case 'dates-save': {
        const old=dateBeingEdited(), base=old||blankDate()
        const values={title:(draft.dateTitle??base.title).trim(),kind:draft.dateKind??base.kind,date:draft.dateDate??base.date,
          repeat:draft.dateRepeat??base.repeat,lead:draft.dateLead??base.lead,note:(draft.dateNote??base.note).trim()}
        required(values.title,'名称',30)
        if(!validRoadmapDate(values.date)) throw Error('请选择有效的公历日期')
        if(values.note.length>120) throw Error('备注最多 120 字')
        if(dateState.editing&&!old) throw Error('日期已被删除，请返回列表')
        if(old&&old.owner!=='爸爸') throw Error('没有编辑权限')
        const row={...values,id:old?.id||uid('D24'),owner:old?.owner||'爸爸',version:(old?.version||0)+1}
        if(old) Object.assign(old,row); else dateState.items.push(row)
        dateState.selected=row.id; dateState.editing=''; go(1); message='已保存 · '+dateStatus(row); break
      }
      case 'dates-back-form':
        if(Object.keys(draft).length){modalSnapshot={...draft};modal='dates-discard'} else go(dateBeingEdited()?1:0)
        break
      case 'dates-discard': go(dateBeingEdited()?1:0); break
      case 'dates-delete': {
        const row=importantDate(); if(!row||row.owner!=='爸爸') throw Error('这条日期无法删除')
        dateState.items=dateState.items.filter(item=>item.id!==row.id)
        dateState.selected=dateState.items[0]?.id||''; go(0); message='已删除，首页和月历已更新'; break
      }
      case 'dates-fix': if(pageIndex!==2){dateState.editing=importantDate()?.owner==='爸爸'?dateState.selected:'';go(2)} message='请选择有效的日期后保存'; break
      case 'dates-sync': {
        const f={...draft}, row=dateBeingEdited()||importantDate();
        if(!row){go(0);break}
        if(row.owner!=='爸爸'){go(1);break}
        const note=row.note==='家人已补充地点。'?'家人已核对日期。':'家人已补充地点。'
        row.note=note; row.version++; dateState.editing=row.id; go(2); draft=f; message='已加载第 '+row.version+' 版，保留你已填写的内容。最新备注为「'+note+'」。'; break
      }
      case 'dates-missing': dateState.items=dateState.items.filter(item=>item.id!==dateState.selected);dateState.selected=dateState.items[0]?.id||'';go(0);message='已刷新日期列表';break
      case 'dates-readonly': dateState.selected=dateState.items.find(item=>item.owner!=='爸爸')?.id||'';go(1);break
      default: throw Error('不支持此日期操作')
    }
  },
}

const commentState = {
  mode:'write', target:'C25-3', taskId:'S01', recovered:{},
  entries:[
    {id:'C25-1', parent:'', author:'妈妈', content:'放学时带上小宝的蓝色水壶，我会提前到学校东门。', at:'12月3日 08:30', version:1},
    {id:'C25-2', parent:'C25-1', author:'爸爸', content:'好，我把水壶放到书包侧袋。', at:'12月3日 08:45', version:1},
    {id:'C25-3', parent:'', author:'爸爸', content:'接送卡已经放在门口。', at:'12月3日 09:10', version:1},
  ],
}
const commentTask = () => model.tasks.find(t=>t.id===commentState.taskId&&!t.deletedAt)
const currentComments = () => commentState.entries.filter(item=>(item.taskId||'S01')===commentState.taskId)
const commentTarget = () => currentComments().find(item=>item.id===commentState.target)
const visibleCommentCount = () => currentComments().filter(item=>!item.deleted).length
function scheduleWithComments() {
  const item=commentTask()
  if(!item) return card('这条安排已不可访问',hint('可以从日历打开另一条安排。')+btn('查看游泳课','comments-other',true))
  return taskCard(item)+card('事项留言',hint(visibleCommentCount()+' 条 · 仅家庭成员可见')+btn('查看留言','goto:1',true))+
    card('变更与知晓',hint('关键时间、地点仍在事项里编辑，知晓确认会另行记录。'))
}
function commentItem(item, inherited=false) {
  if(item.deleted) return card('这条留言已删除',hint('原有回复仍可查看。'))
  const actions=(inherited?'':btn('回复','comments-reply:'+item.id)) +
    (item.author==='爸爸'?btn('编辑','comments-edit:'+item.id):'')+
    btn('删除','comments-delete-open:'+item.id) // 爸爸在此场景是当前家庭管理员。
  return card(item.author, hint(item.at+(item.version>1?' · 已编辑':''))+`<p>${e(item.content)}</p>`+actions)
}
function commentList() {
  if(!commentTask()) return empty('找不到这条安排','goto:0','返回事项入口')
  const list=currentComments()
  const threads=list.filter(item=>!item.parent).map(item=>({item,replies:list.filter(child=>child.parent===item.id&&!child.deleted)}))
    .filter(({item,replies})=>!item.deleted||replies.length)
  return notice(commentTask().title+' · '+list.filter(item=>!item.deleted).length+' 条留言') +
    (threads.length?threads.map(({item,replies})=>commentItem(item)+ (replies.length?`<div class="roadmap-replies">${replies.map(child=>commentItem(child,true)).join('')}</div>`:'')).join(''):card('还没有留言',hint('可以补充接送、携带物品或其他细节。'))) +
    btn('写留言','comments-write',true)+(commentState.recovered[commentState.taskId]?btn('继续草稿','comments-draft'):'')+btn('查看删除记录','goto:3')
}
function commentEditor() {
  const item=commentTarget(), editing=commentState.mode==='edit', replying=commentState.mode==='reply'
  const source=replying&&item&&!item.deleted?card('回复 '+item.author,hint(item.content)):''
  return notice(editing?'编辑留言':replying?'回复留言':'写留言') + source +
    input('commentText','留言内容',editing?item?.content||'':'','textarea',{max:300,required:true}) +
    `<p class="caption" data-count-for="commentText" data-count-max="300">${[...(draft.commentText??(editing?item?.content||'':''))].length} / 300 字</p>` +
    hint('仅家庭成员可见。请通过事项编辑更新正式安排。')+btn(editing?'保存编辑':'发送留言','comments-save',true)+btn('取消','comments-back-form')
}
function commentHistory() {
  if(!commentTask())return empty('找不到这条安排','goto:0','返回事项入口')
  const deleted=currentComments().filter(item=>item.deleted)
  return card('已删除留言',deleted.length?deleted.map(item=>pair(item.author,item.deleted+'删除 · 原文已隐藏')).join(''):hint('暂无删除记录。'))+
    btn('返回留言列表','goto:1',true)
}
const commentAdditions = {
  phase:1,name:'事项留言',entry:'家庭事项详情',
  flow:'进入事项留言，发送或回复后即时更新讨论列表。编辑与删除仅作用于选中的留言。',
  rule:'回复只展开一层。留言与事项知晓分别记录，公开分享不带留言。',
  edge:'原留言删除后，有有效回复的讨论保留占位。目标已删除或内容检查失败时提示并保留可修改草稿。',
  screens:[{name:'事项详情与留言入口',render:scheduleWithComments},{name:'留言列表',render:commentList},{name:'回复与编辑',render:commentEditor},{name:'已删除留言与记录',render:commentHistory}],
  dialogs:{
    'comments-delete':{title:'删除这条留言？',body:()=>hint(commentTarget()?.deleted?'留言已经删除。':commentTarget()?.content||'留言已经删除。')+hint('其他家人的回复仍可查看。'),confirm:'删除留言',action:'comments-delete',prepare(){const item=currentComments().find(row=>row.author==='爸爸'&&!row.deleted);commentState.target=item?.id||''}},
    'comments-discard':{title:'放弃未发送留言？',body:()=>hint('退出编辑后会丢弃本次草稿。'),confirm:'放弃留言',action:'comments-discard'},
  },
  faults:[
    {title:'留言未通过内容检查',body:'留言还在草稿里。修改文字后可重新发送。',label:'修改留言',action:'comments-review'},
    {title:'这条留言已被更新或删除',body:'返回最新列表可核对原留言。未发送内容仍可复制到新的留言。',label:'查看最新留言',action:'comments-sync'},
    {title:'事项已删除，留言不可访问',body:'该事项的讨论不再展示。可以返回事项入口。',label:'返回事项入口',action:'comments-item-missing'},
  ],
  back(){ if(pageIndex===2)this.act('comments-back-form');else go(pageIndex===3?1:0) },
  act(action,arg){
    switch(action){
      case 'comments-write': commentState.mode='write'; commentState.target=''; go(2); break
      case 'comments-reply': case 'comments-edit': {
        const row=currentComments().find(item=>item.id===arg&&!item.deleted)
        if(!row|| (action==='comments-edit'&&row.author!=='爸爸'))throw Error('这条留言已无法操作')
        commentState.target=arg;commentState.mode=action==='comments-edit'?'edit':'reply';go(2);break
      }
      case 'comments-save': {
        if(!commentTask())throw Error('事项已删除，不能发送留言')
        const target=commentTarget(), editing=commentState.mode==='edit', replying=commentState.mode==='reply'
        const value=(draft.commentText??(editing?target?.content:'' )??'').trim()
        required(value,'留言内容',300)
        if((editing||replying)&&(!target||target.deleted))throw Error('这条留言已经删除，草稿仍保留')
        if(editing){if(target.author!=='爸爸')throw Error('只能编辑自己的留言');target.content=value;target.version++}
        else {
          const row={id:uid('C25'),parent:replying?target.parent||target.id:'',taskId:commentState.taskId,author:'爸爸',content:value,at:'刚刚',version:1}
          commentState.entries.push(row)
        }
        go(1);message=editing?'留言已更新':'留言已发送';break
      }
      case 'comments-delete-open': commentState.target=arg;modalSnapshot={...draft};modal='comments-delete';break
      case 'comments-delete': {
        const row=commentTarget();if(!row||row.deleted||!commentTask())throw Error('这条留言已无法删除')
        row.content='';row.deleted=beijingLabel(Date.now());row.version++;go(1);message='留言已删除';break
      }
      case 'comments-back-form':
        if(Object.hasOwn(draft,'commentText')){modalSnapshot={...draft};modal='comments-discard'}else go(1)
        break
      case 'comments-discard':go(1);break
      case 'comments-review': if(pageIndex!==2){commentState.mode='write';go(2)}message='请修改留言文字后再发送';break
      case 'comments-sync': {
        const value=draft.commentText
        const row=commentTarget()
        if(row&&!row.deleted){row.content=row.content+'（已核对）';row.version++}
        go(1);commentState.recovered[commentState.taskId]=value??'';message='已刷新留言。'+(value?'可从「继续草稿」恢复你的文字。':'请核对最新内容。');break
      }
      case 'comments-draft': {const value=commentState.recovered[commentState.taskId];go(2);commentState.mode='write';draft.commentText=value;delete commentState.recovered[commentState.taskId];break}
      case 'comments-item-missing': commentState.taskId='deleted';go(0);break
      case 'comments-other': commentState.taskId='S02';go(0);break
      default: throw Error('不支持此留言操作')
    }
  },
}

const trashState = {
  current:'R26-1', selected:'R26-2', result:'',
  items:[
    {id:'R26-1',title:'带小宝上绘画课',date:'2026-12-05',start:'10:00',end:'11:00',place:'少儿中心',owner:'爸爸',status:'待处理',ownerActive:true,checks:['画笔已备好','水壶待准备'],version:1,deletedAt:null},
    {id:'R26-2',title:'接爷爷去社区活动',date:'2026-12-02',start:'09:00',end:'10:00',place:'社区南门',owner:'叔叔',status:'待处理',ownerActive:false,checks:['活动卡已备好','雨伞待准备'],version:2,deletedAt:Date.parse('2026-12-02T18:30:00+08:00'),deletedBy:'爸爸'},
    {id:'R26-3',title:'取修好的台灯',date:'2026-11-28',start:'',end:'',place:'社区维修点',owner:'妈妈',status:'已完成',ownerActive:true,checks:[],version:4,deletedAt:Date.parse('2026-12-01T20:10:00+08:00'),deletedBy:'爸爸'},
  ],
}
const currentTrashItem = () => trashState.items.find(item=>item.id===trashState.current)
const selectedTrashItem = () => trashState.items.find(item=>item.id===trashState.selected)
const deadline = item => item.deletedAt+30*roadmapDay
const canRecover = item => !!item?.deletedAt&&deadline(item)>roadmapNow
const firstDeleted = () => trashState.items.find(canRecover)?.id||''
function reminderAfterRestore(item) {
  if(item.status!=='待处理')return '不进入待处理或超时提醒'
  const reasons=[]
  if(!item.owner||item.owner==='未分配'||!item.ownerActive)reasons.push('待安排')
  if(item.date<roadmapToday||(item.date===roadmapToday&&item.start&&item.start<='10:00'))reasons.push('已到时未完成')
  return reasons.length?reasons.join('、'):'待处理，尚未超时'
}
function trashSource() {
  const item=currentTrashItem()
  return (item&&!item.deletedAt?taskCard(item)+card('准备清单',item.checks.length?item.checks.map(hint).join(''):hint('没有准备项。'))+btn('删除事项','open:trash-delete'):card('这条事项已移入回收站',hint('可在 30 天内恢复。'))) +
    btn('打开事项回收站','goto:1',true)
}
function trashList() {
  const rows=trashState.items.filter(canRecover).sort((a,b)=>b.deletedAt-a.deletedAt)
  return (rows.length?rows.map(item=>card(item.title,pair('原安排',item.date+' '+(item.start||'当天'))+pair('删除人',item.deletedBy)+pair('删除时间',beijingLabel(item.deletedAt))+pair('保留至',beijingLabel(deadline(item)))+btn('查看恢复信息','trash-review:'+item.id))).join(''):card('回收站为空',hint('近 30 天内已删除、且有权限恢复的事项会出现在这里。'))) + btn('返回事项','goto:0')
}
function restoreReview() {
  const item=selectedTrashItem()
  if(!canRecover(item))return empty('没有可恢复的事项','goto:1','返回回收站')
  return taskCard(item)+card('恢复前核对',pair('可恢复至',beijingLabel(deadline(item)))+pair('恢复后提醒',reminderAfterRestore(item))+
    (item.checks.length?pair('原准备清单',item.checks.join('；')):'')+
    (!item.ownerActive?notice('原负责人 '+item.owner+' 已退出。恢复后待分配。'):'')+hint('恢复后沿用原日期、状态和记录，之前的通知不会重发。')) +
    btn('恢复这条事项','open:trash-restore',true)+btn('返回回收站','goto:1')
}
function restoreResult() {
  const item=trashState.items.find(row=>row.id===trashState.result&&!row.deletedAt)
  if(!item)return empty('还没有完成恢复','goto:1','选择要恢复的事项')
  return notice('已恢复 · '+item.title)+taskCard(item)+card('日历 · '+item.date,
    trashState.items.filter(row=>!row.deletedAt&&row.date===item.date).map(row=>pair(row.title,row.start||'当天')+btn('打开 '+row.title,'trash-calendar:'+row.id)).join(''))+
    card('首页 · 家庭提醒',trashState.items.filter(row=>!row.deletedAt&&row.status==='待处理').map(row=>pair(row.title,reminderAfterRestore(row))).join('')||hint('暂无待处理事项。'))+
    btn('查看已恢复事项','trash-open-result',true)+btn('返回回收站','goto:1')
}
function untrash(item) {
  item.deletedAt=null
  item.deletedBy=''
  item.version++
  if(!item.ownerActive){item.owner='未分配';item.ownerActive=true}
}
const trashAdditions = {
  phase:1,name:'事项回收站',entry:'事项详情删除入口、我的 → 事项回收站',
  flow:'确认删除后进入回收站。核对原状态及负责人，再恢复到原日期。',
  rule:'删除起算 30 天内，具备权限的有效成员可以恢复。复用原编号，已完成或已取消的状态照原样恢复。',
  edge:'负责人已退出时清空负责人并重新计算提醒。重复恢复返回实际当前状态。',
  screens:[{name:'事项详情与删除入口',render:trashSource},{name:'事项回收站',render:trashList},{name:'恢复前核对',render:restoreReview},{name:'恢复结果',render:restoreResult}],
  dialogs:{
    'trash-delete':{title:'将这条事项移入回收站？',body:()=>pair('事项',currentTrashItem()?.title||'事项不存在')+hint('确认后从日历和待处理移出，可在 30 天内恢复。'),confirm:'移入回收站',action:'trash-delete'},
    'trash-restore':{title:'恢复这条事项？',body:()=>{
      const item=selectedTrashItem();return item?pair('事项',item.title)+pair('原安排日期',item.date)+pair('恢复后提醒',reminderAfterRestore(item)):hint('当前没有可恢复的事项。')
    },confirm:'恢复事项',action:'trash-restore',prepare(){if(!canRecover(selectedTrashItem()))trashState.selected=firstDeleted()}},
  },
  faults:[
    {title:'已过 30 天恢复期限',body:'该事项已从可恢复记录移出。可以回到列表查看其他记录。',label:'返回回收站',action:'trash-expire'},
    {title:'家人已先恢复这条事项',body:'刷新回收站，查看该事项恢复后的状态。',label:'查看恢复状态',action:'trash-already-restored'},
    {title:'负责人情况已变化',body:'上次核对的负责人已经退出。请重新核对恢复后的待安排提醒。',label:'重新核对',action:'trash-recheck'},
  ],
  back(){go(pageIndex===2||pageIndex===3?1:0)},
  act(action,arg){
    switch(action){
      case 'trash-delete': {
        const row=currentTrashItem();if(!row||row.deletedAt)throw Error('事项已在回收站，请刷新列表')
        row.deletedAt=roadmapNow;row.deletedBy='爸爸';row.version++;trashState.selected=row.id
        go(1);message='已移入回收站，可在 30 天内恢复';break
      }
      case 'trash-review': trashState.selected=arg;go(2);break
      case 'trash-restore': {
        const row=selectedTrashItem();if(!canRecover(row))throw Error('这条事项当前不可恢复，请刷新回收站')
        untrash(row);trashState.result=row.id;go(3);break
      }
      case 'trash-open-result': trashState.current=trashState.result;go(0);break
      case 'trash-calendar': trashState.current=arg;go(0);break
      case 'trash-expire': {
        const row=selectedTrashItem();if(canRecover(row))row.deletedAt=roadmapNow-30*roadmapDay
        trashState.selected=firstDeleted();go(1);message='已刷新，过期记录已移出列表';break
      }
      case 'trash-already-restored': {
        const row=selectedTrashItem();if(!canRecover(row)){go(1);break}
        untrash(row);trashState.result=row.id;go(3);message='已同步家人恢复后的状态';break
      }
      case 'trash-recheck': {
        const row=selectedTrashItem();if(!canRecover(row)){go(1);break}
        row.ownerActive=false;row.version++;go(2);message='已重新核对原负责人，请确认恢复结果';break
      }
      default: throw Error('不支持此回收站操作')
    }
  },
}

const roadmapP1Additions = {24:dateAdditions,25:commentAdditions,26:trashAdditions}
