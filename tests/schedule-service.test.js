const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs')
function setup({beforeAdd=()=>{},clock=Date}={}){
 const data={co_family:{f:{_id:'f',name:'家',ownerOpenid:'a'}},co_member:{a:{_id:'a',familyId:'f',openid:'a',role:'admin',status:'active'},b:{_id:'b',familyId:'f',openid:'b',role:'member',status:'active'}}};let next=0,openid='a'
 function matches(row,query){
  if(query.and)return query.and.every(part=>matches(row,part))
  if(query.or)return query.or.some(part=>matches(row,part))
  return Object.entries(query).every(([key,value])=>{
   const actual=key.split('.').reduce((object,field)=>object?.[field],row)
   if(value?.op==='lte')return actual<=value.value
   if(value?.op==='gte')return actual>=value.value
   if(value?.op==='gt')return actual>value.value
   if(value?.op==='lt')return actual<value.value
   return actual===value
  })
 }
 function collection(name){data[name] ||= {};let query={},limit=100,offset=0,sort=[];const api={
  doc(id){return {get:async()=>({data:structuredClone(data[name][id]||null)}),set:async({data:d})=>{data[name][id]={...structuredClone(d),_id:id}},update:async({data:d})=>{Object.assign(data[name][id],structuredClone(d))},remove:async()=>{delete data[name][id]}}},
  where(q){query=q;return api},limit(n){limit=n;return api},skip(n){offset=n;return api},orderBy(k,dir){sort.push([k,dir]);return api},
  async get(){let rows=Object.values(data[name]).filter(r=>matches(r,query));rows.sort((a,b)=>{for(const [k,d]of sort){if(a[k]!==b[k])return(a[k]<b[k]?-1:1)*(d==='desc'?-1:1)}return 0});return {data:structuredClone(rows.slice(offset,offset+limit))}},
  async add({data:d}){beforeAdd(name,d);const id='id'+ ++next;data[name][id]={...structuredClone(d),_id:id};return {_id:id}}
 };return api}
 const db={collection,command:{and:(...and)=>({and}),or:or=>({or}),lt:value=>({op:'lt',value}),gte:value=>({op:'gte',value}),lte:value=>({op:'lte',value}),gt:value=>({op:'gt',value})},async startTransaction(){const before=structuredClone(data);return {collection,commit:async()=>{},rollback:async()=>{for(const k of Object.keys(data))delete data[k];Object.assign(data,before)}}}}
 const cloud={DYNAMIC_CURRENT_ENV:'test',init(){},database:()=>db,getWXContext:()=>({OPENID:openid}),openapi:{security:{msgSecCheck:async()=>({result:{suggest:'pass'}})},subscribeMessage:{send:async()=>({errCode:0})}}}
 const module={exports:{}};vm.runInNewContext(fs.readFileSync('cloudfunctions/scheduleService/index.js','utf8'),{require:n=>n==='wx-server-sdk'?cloud:n==='./rules'?require('../cloudfunctions/scheduleService/rules'):n==='./notifications'?require('../cloudfunctions/scheduleService/notifications'):n==='./schedule-trash'?require('../cloudfunctions/scheduleService/schedule-trash'):require(n),exports:module.exports,console,Buffer,process:{env:{}},Date:clock})
 return {data,cloud,call:module.exports.main,as:id=>openid=id}
}
const fields={date:'2026-11-25',timeStart:'08:00',title:'接娃',ownerOpenid:'a'}
test('月历圆点只包含本家庭当月的待处理日期，同一天超过 50 件也能查到后续日期',async()=>{
 const s=setup()
 const pending={familyId:'f',status:'pending',deletedAt:null}
 s.data.co_schedule=Object.fromEntries(Array.from({length:55},(_,index)=>['first-'+index,{...pending,date:'2026-11-01'}]))
 Object.assign(s.data.co_schedule,{
  last:{...pending,date:'2026-11-30',ownerOpenid:'b'},
  done:{...pending,date:'2026-11-03',status:'done'},
  cancelled:{...pending,date:'2026-11-04',status:'cancelled'},
  deleted:{...pending,date:'2026-11-05',deletedAt:1},
  otherFamily:{...pending,date:'2026-11-06',familyId:'other'},
  previous:{...pending,date:'2026-10-31'},
  next:{...pending,date:'2026-12-01'},
 })
 const query={action:'listMonthPendingDates',familyId:'f',month:'2026-11'}
 s.as('b')
 assert.deepEqual(Array.from((await s.call(query)).dates),['2026-11-01','2026-11-30'])
 assert.equal((await s.call({...query,month:'2026-13'})).error.code,'BAD_PARAM')
 s.as('outsider')
 assert.equal((await s.call(query)).error.code,'NOT_MEMBER')
})
test('同请求重试只产生一条日程和事件；不同内容拒绝',async()=>{const s=setup();const event={action:'create',familyId:'f',requestId:'request-001',fields};const a=await s.call(event),b=await s.call(event);assert.equal(a.item._id,b.item._id);assert.equal(Object.keys(s.data.co_schedule).length,1);assert.equal(Object.keys(s.data.co_schedule_event).length,1);const c=await s.call({...event,fields:{...fields,title:'修改'}});assert.equal(c.error.code,'IDEMPOTENCY_CONFLICT')})
test('并发版本不匹配不覆盖已有内容',async()=>{const s=setup();const a=await s.call({action:'create',familyId:'f',requestId:'request-001',fields});const r=await s.call({action:'update',familyId:'f',requestId:'request-002',scheduleId:a.item._id,expectedVersion:9,fields:{title:'覆盖'}});assert.equal(r.error.code,'VERSION_CONFLICT');assert.equal(s.data.co_schedule[a.item._id].title,'接娃')})
test('非成员不能列出数据，普通成员不能编辑他人数据',async()=>{const s=setup();const a=await s.call({action:'create',familyId:'f',requestId:'request-001',fields});s.as('outsider');assert.equal((await s.call({action:'listByDate',familyId:'f',date:fields.date})).error.code,'NOT_MEMBER');s.as('b');assert.equal((await s.call({action:'update',familyId:'f',requestId:'request-002',scheduleId:a.item._id,expectedVersion:1,fields:{title:'改'}})).error.code,'NO_PERMISSION')})
test('访客只读取绑定日期，成员移除撤销旧链接',async()=>{const s=setup();await s.call({action:'create',familyId:'f',requestId:'request-001',fields});const share=await s.call({action:'createShareToken',familyId:'f',date:fields.date});s.as('visitor');const r=await s.call({action:'getSharedByToken',token:share.token,date:'2099-01-01'});assert.equal(r.items.length,1);assert.equal(r.items[0].ownerOpenid,undefined);s.data.co_family.f.shareEpoch=1;assert.equal((await s.call({action:'getSharedByToken',token:share.token})).error.code,'SHARE_INVALID')})
test('通知模板缺失不回滚保存',async()=>{const s=setup();const r=await s.call({action:'create',familyId:'f',requestId:'request-001',fields:{...fields,ownerOpenid:'b'}});assert.ok(r.item);assert.equal(r.notificationStatus,'unavailable');assert.equal(Object.keys(s.data.co_schedule).length,1)})
test('已提交后通知查询失败仍返回保存成功',async()=>{const s=setup();const r=await s.call({action:'create',familyId:'f',requestId:'request-001',fields:{...fields,ownerOpenid:'b'}});assert.ok(r.item);delete s.data.co_schedule_notify;const retry=await s.call({action:'create',familyId:'f',requestId:'request-001',fields:{...fields,ownerOpenid:'b'}});assert.ok(retry.item)})

test('内容校验不通过不写入日程',async()=>{const s=setup();s.cloud.openapi.security.msgSecCheck=async()=>({result:{suggest:'risky'}});const r=await s.call({action:'create',familyId:'f',requestId:'request-001',fields});assert.equal(r.error.code,'TEXT_RISK');assert.equal(Object.keys(s.data.co_schedule||{}).length,0)})

test('小程序码接口失败时返回明确阶段与平台错误码',async()=>{
 const s=setup()
 s.cloud.openapi.wxacode={getUnlimited:async()=>{throw Object.assign(new Error('platform failure'),{errCode:41030})}}
 await s.call({action:'create',familyId:'f',requestId:'request-001',fields})
 const share=await s.call({action:'createShareToken',familyId:'f',date:fields.date})
 const r=await s.call({action:'generateShareCode',familyId:'f',token:share.token})
 assert.equal(r.error.code,'SHARE_CODE_FAILED')
 assert.equal(r.error.platformCode,'41030')
 assert.match(r.error.message,/小程序码/)
 assert.equal(JSON.stringify(r).includes(share.token),false)
})

test('85412明确提示主体认证，不误导检查页面发布',async()=>{
 const s=setup()
 s.cloud.openapi.wxacode={getUnlimited:async()=>{throw {errCode:85412}}}
 await s.call({action:'create',familyId:'f',requestId:'request-001',fields})
 const share=await s.call({action:'createShareToken',familyId:'f',date:fields.date})
 const r=await s.call({action:'generateShareCode',familyId:'f',token:share.token})
 assert.match(r.error.message,/主体认证/)
 assert.doesNotMatch(r.error.message,/页面发布/)
 assert.equal(r.error.platformCode,'85412')
})

test('空日期不能生成分享链接，已删除的安排不计入',async()=>{
 const s=setup()
 const share={action:'createShareToken',familyId:'f',date:fields.date}
 assert.equal((await s.call(share)).error.code,'EMPTY_DAY')
 const created=await s.call({action:'create',familyId:'f',requestId:'request-001',fields})
 s.data.co_schedule[created.item._id].deletedAt=Date.now()
 assert.equal((await s.call(share)).error.code,'EMPTY_DAY')
 assert.equal(Object.keys(s.data.co_schedule_share||{}).length,0)
})

test('家庭事项允许只写标题与日期，可直接完成并分享给家人',async()=>{
 const s=setup()
 const task=await s.call({action:'create',familyId:'f',requestId:'simple-task',fields:{date:fields.date,title:'买牛奶'}})
 assert.equal(task.item.timeStart,'')
 assert.equal(task.item.ownerOpenid,'')
 assert.equal(task.item.requiresConfirmation,false)
 const done=await s.call({action:'setStatus',familyId:'f',requestId:'simple-done',scheduleId:task.item._id,expectedVersion:1,targetStatus:'done'})
 assert.equal(done.item.status,'done')
 const share=await s.call({action:'createShareToken',familyId:'f',date:fields.date})
 const result=await s.call({action:'getSharedByToken',token:share.token})
 assert.equal(result.items[0].ownerName,'未指定负责人')
 assert.equal(result.items[0].status,'done')
})

test('负责人确认与完成分开，只有接任人接受才能更换负责人',async()=>{
 const s=setup()
 const task=await s.call({action:'create',familyId:'f',requestId:'confirm-task',fields:{...fields,requiresConfirmation:true}})
 const mutate=(action,expectedVersion,values={})=>s.call({familyId:'f',scheduleId:task.item._id,requestId:action+'-'+expectedVersion,action,expectedVersion,...values})
 assert.equal((await mutate('setStatus',1,{targetStatus:'done'})).error.code,'NO_PERMISSION')
 assert.equal((await mutate('confirmOwner',1)).item.ownerConfirmed,true)
 assert.equal((await mutate('update',2,{fields:{ownerOpenid:'b'}})).error.code,'HANDOFF_REQUIRED')
 const requested=await mutate('requestHandoff',2,{targetOpenid:'b'})
 assert.equal(requested.item.ownerOpenid,'a')
 assert.equal(requested.item.ownerConfirmed,true)
 assert.equal((await mutate('update',3,{fields:{requiresConfirmation:false}})).error.code,'HANDOFF_PENDING')
 assert.equal((await mutate('acceptHandoff',3)).error.code,'NO_PERMISSION')
 const share=await s.call({action:'createShareToken',familyId:'f',date:fields.date})
 const publicView=await s.call({action:'getSharedByToken',token:share.token})
 assert.equal(publicView.items[0].handoffPending,true)
 assert.equal(publicView.items[0].handoff,undefined)
 s.as('b')
 assert.equal((await mutate('declineHandoff',3)).item.ownerOpenid,'a')
 s.as('a')
 await mutate('requestHandoff',4,{targetOpenid:'b'})
 s.as('b')
 const accepted=await mutate('acceptHandoff',5)
 assert.equal(accepted.item.ownerOpenid,'b')
 assert.equal(accepted.item.ownerConfirmed,true)
 assert.equal(accepted.item.status,'pending')
 assert.equal((await mutate('acceptHandoff',5)).item.version,accepted.item.version)
 s.as('a')
 assert.equal((await mutate('setStatus',6,{targetStatus:'done'})).error.code,'NO_PERMISSION')
 s.as('b')
 const done=await mutate('setStatus',6,{targetStatus:'done'})
 assert.equal(done.item.status,'done')
 assert.equal(done.item.ownerConfirmed,true)
})

test('接任人退出再加入和原负责人先完成都会使旧邀请失效',async()=>{
 const s=setup()
 const task=await s.call({action:'create',familyId:'f',requestId:'expire-task',fields:{...fields,requiresConfirmation:true}})
 const mutate=(action,expectedVersion,values={})=>s.call({familyId:'f',scheduleId:task.item._id,requestId:action+'-'+expectedVersion,action,expectedVersion,...values})
 await mutate('confirmOwner',1)
 await mutate('requestHandoff',2,{targetOpenid:'b'})
 s.data.co_member.b.joinedAt=new Date()
 s.as('b')
 assert.equal((await mutate('acceptHandoff',3)).error.code,'HANDOFF_UNAVAILABLE')
 s.as('a')
 assert.equal((await mutate('requestHandoff',3,{targetOpenid:'b'})).item.ownerOpenid,'a')
 await mutate('setStatus',4,{targetStatus:'done'})
 s.as('b')
 assert.equal((await mutate('acceptHandoff',5)).error.code,'HANDOFF_UNAVAILABLE')
})

test('我的待处理跨日期分组，接任后进入本人负责，完成后移出',async()=>{
 const s=setup()
 const create=async (requestId,task)=>(await s.call({action:'create',familyId:'f',requestId,fields:task})).item
 const confirmation=await create('pending-confirm',{date:'2026-11-27',title:'接孩子放学',ownerOpenid:'a',requiresConfirmation:true})
 const handoff=await create('pending-handoff',{date:'2026-11-29',title:'订餐厅',ownerOpenid:'b',requiresConfirmation:true})
 const owned=await create('pending-owned',{date:'2026-11-26',title:'领取快递',ownerOpenid:'a'})
 await create('pending-other',{date:'2026-11-26',title:'其他人的事项',ownerOpenid:'b'})
 const open=(item,pendingGroup)=>s.call({action:'getDetail',familyId:'f',scheduleId:item._id,pendingGroup})
 const list=()=>s.call({action:'listMyPending',familyId:'f'})
 const mutate=(item,action,expectedVersion,extra)=>s.call({action,familyId:'f',scheduleId:item._id,expectedVersion,requestId:action+'-pending',...extra})
 await mutate(handoff,'requestHandoff',1,{targetOpenid:'a'})
 assert.deepEqual(Array.from((await list()).items,i=>[i.id,i.group]),[
  [owned._id,'owned'],[confirmation._id,'confirm'],[handoff._id,'handoff'],
 ])
 assert.equal((await open(handoff,'handoff')).permissions.replyHandoff,true)
 assert.equal((await mutate(handoff,'acceptHandoff',2)).item.ownerOpenid,'a')
 assert.equal((await open(handoff,'handoff')).error.code,'PENDING_CHANGED')
 assert.equal((await list()).items.find(item=>item.id===handoff._id).group,'owned')
 await mutate(handoff,'setStatus',3,{targetStatus:'done'})
 assert.equal((await list()).items.some(item=>item.id===handoff._id),false)
})

test('普通家人可协作勾选，重试不重复添加，清单与事项完成独立',async()=>{
 const s=setup()
 const {item}=await s.call({action:'create',familyId:'f',requestId:'shopping-create',fields:{...fields,title:'周末采购'}})
 const call=(action,version,fields)=>s.call({action,familyId:'f',scheduleId:item._id,requestId:action+'-'+version,expectedVersion:version,fields})
 s.as('b')
 const added=await call('addChecklistItem',1,{name:' 牛奶 '})
 assert.ok(added.item,JSON.stringify(added.error))
 const row=added.item.checklist[0]
 assert.equal(row.name,'牛奶')
 assert.equal(row.checked,false)
 assert.equal((await call('addChecklistItem',1,{name:' 牛奶 '})).item.checklist.length,1)
 assert.equal((await call('setChecklistItem',1,{id:row.id,checked:true})).error.code,'VERSION_CONFLICT')
 const checked=await call('setChecklistItem',2,{id:row.id,checked:true})
 assert.equal(checked.item.status,'pending')
 assert.equal(checked.item.checklist[0].checked,true)
 await call('setChecklistItem',3,{id:row.id,checked:false})
 s.as('a')
 const done=await s.call({action:'setStatus',familyId:'f',scheduleId:item._id,requestId:'shopping-done',expectedVersion:4,targetStatus:'done'})
 assert.equal(done.item.checklist[0].checked,false)
 assert.equal((await call('addChecklistItem',5,{name:'  '})).error.code,'BAD_PARAM')
 s.as('outsider')
 assert.equal((await call('addChecklistItem',5,{name:'鸡蛋'})).error.code,'NOT_MEMBER')
})

test('清单改名经过内容审核并保留勾选，删除后历史仍有原名',async()=>{
 const s=setup()
 const {item}=await s.call({action:'create',familyId:'f',requestId:'checklist-history',fields})
 s.as('b')
 s.data.co_member.b.nickName='爸爸'
 const call=(action,version,fields)=>s.call({action,familyId:'f',scheduleId:item._id,expectedVersion:version,requestId:action+'-'+version,fields})
 const {id}=(await call('addChecklistItem',1,{name:'纸巾'})).item.checklist[0]
 await call('setChecklistItem',2,{id,checked:true})
 let checkedText
 s.cloud.openapi.security.msgSecCheck=async({content})=>{checkedText=content;return {result:{suggest:'risky'}}}
 assert.equal((await call('renameChecklistItem',3,{id,name:'厨房纸'})).error.code,'TEXT_RISK')
 assert.equal(checkedText,'厨房纸')
 s.cloud.openapi.security.msgSecCheck=async()=>({result:{suggest:'pass'}})
 const renamed=await call('renameChecklistItem',3,{id,name:' 厨房纸 '})
 assert.deepEqual({...renamed.item.checklist[0]},{id,name:'厨房纸',checked:true})
 await call('setChecklistItem',4,{id,checked:false})
 const deleted=await call('deleteChecklistItem',5,{id})
 assert.equal(deleted.item.checklist.length,0)
 assert.equal((await call('deleteChecklistItem',5,{id})).item.version,6)
 const {events}=await s.call({action:'listEvents',familyId:'f',scheduleId:item._id})
 assert.deepEqual(Array.from(events.filter(e=>e.checklistChange).sort((a,b)=>a.version-b.version),e=>[e.actorName,{...e.checklistChange}]),[
  ['爸爸',{name:'纸巾'}],['爸爸',{name:'纸巾',checked:true}],['爸爸',{oldName:'纸巾',name:'厨房纸'}],
  ['爸爸',{name:'厨房纸',checked:false}],['爸爸',{name:'厨房纸'}],
 ])
})

test('每周重复一次提交四个独立事项，分别写入记录与通知，重试复用原结果',async()=>{
 const s=setup()
 const event={action:'create',familyId:'f',requestId:'weekly-create',repeatWeekly:true,fields:{...fields,date:'2026-12-25',ownerOpenid:'b',requiresConfirmation:true}}
 const first=await s.call(event)
 const ids=Array.from(first.scheduleIds)
 assert.equal(new Set(ids).size,4)
 assert.deepEqual(ids.map(id=>s.data.co_schedule[id].date),['2026-12-25','2027-01-01','2027-01-08','2027-01-15'])
 assert.deepEqual(Object.values(s.data.co_schedule_event).map(row=>row.scheduleId),ids)
 assert.deepEqual(Object.values(s.data.co_schedule_notify).map(row=>[row.scheduleId,row.recipientOpenid]),ids.map(id=>[id,'b']))
 assert.deepEqual(Array.from((await s.call(event)).scheduleIds),ids)
 assert.equal((await s.call({...event,repeatWeekly:false})).error.code,'IDEMPOTENCY_CONFLICT')
 assert.equal(Object.keys(s.data.co_schedule).length,4)
 assert.equal(Object.keys(s.data.co_schedule_event).length,4)
 assert.equal(Object.keys(s.data.co_schedule_notify).length,4)
 await s.call({action:'delete',familyId:'f',requestId:'weekly-delete',scheduleId:ids[1],expectedVersion:1})
 assert.equal(ids.filter(id=>!s.data.co_schedule[id].deletedAt).length,3)
})
test('每周重复日期越界回滚整次提交',async()=>{
 const s=setup()
 const result=await s.call({action:'create',familyId:'f',requestId:'weekly-overflow',repeatWeekly:true,fields:{...fields,date:'9999-12-20'}})
 assert.equal(result.error.code,'BAD_PARAM')
 assert.equal(Object.keys(s.data.co_schedule||{}).length,0)
 assert.equal(Object.keys(s.data.co_schedule_request||{}).length,0)
})

test('周重复的第三条写入失败时，前两条及其事件和通知一起回滚',async()=>{
 let creates=0
 const s=setup({beforeAdd:name=>{
  if(name==='co_schedule'&&++creates===3)throw Error('模拟第三条保存失败')
 }})
 const event={action:'create',familyId:'f',requestId:'weekly-rollback',repeatWeekly:true,fields:{...fields,ownerOpenid:'b'}}
 assert.equal((await s.call(event)).error.code,'SERVER_ERROR')
 for(const table of ['co_schedule','co_schedule_event','co_schedule_notify','co_schedule_request']){
  assert.equal(Object.keys(s.data[table]||{}).length,0)
 }
 assert.equal((await s.call(event)).scheduleIds.length,4)
})

test('两位家人跨日期确认和接任，清单全部勾选后仍可从待处理直达，手动完成才移出',async()=>{
 const s=setup()
 const {item}=await s.call({action:'create',familyId:'f',requestId:'purchase-create',fields:{date:'2027-01-02',title:'周末采购',ownerOpenid:'b',requiresConfirmation:true}})
 const where={familyId:'f',scheduleId:item._id}
 const inbox=async()=>Array.from((await s.call({familyId:'f',action:'listMyPending'})).items,r=>r.group)
 const change=(action,expectedVersion,extra={})=>s.call({...where,action,expectedVersion,...extra,requestId:'purchase-'+expectedVersion})
 s.as('b')
 assert.deepEqual(await inbox(),['confirm'])
 assert.equal((await s.call({...where,action:'getDetail',pendingGroup:'confirm'})).item.date,'2027-01-02')
 await change('confirmOwner',1)
 assert.deepEqual(await inbox(),['owned'])
 await change('requestHandoff',2,{targetOpenid:'a'})
 s.as('a')
 assert.deepEqual(await inbox(),['handoff'])
 await change('acceptHandoff',3)
 assert.deepEqual(await inbox(),['owned'])
 s.as('b')
 assert.deepEqual(await inbox(),[])
 const added=await change('addChecklistItem',4,{fields:{name:'纸巾'}})
 s.as('a')
 const detail=await s.call({...where,action:'getDetail'})
 assert.equal(detail.item.checklist[0].name,'纸巾')
 const checked=await change('setChecklistItem',5,{fields:{id:added.item.checklist[0].id,checked:true}})
 assert.equal(checked.item.status,'pending')
 assert.deepEqual(await inbox(),['owned'])
 await change('setStatus',6,{targetStatus:'done'})
 assert.deepEqual(await inbox(),[])
})

test('知晓确认绑定信息版本，关键变更重新待知晓，清单修改不重置',async()=>{
 const s=setup()
 const created=await s.call({action:'create',familyId:'f',requestId:'p0-create',fields:{...fields,ownerOpenid:'b'}})
 const id=created.item._id
 s.as('b')
 let view=await s.call({action:'getDetail',familyId:'f',scheduleId:id})
 assert.equal(view.item.knowledge.version,1)
 assert.equal(view.item.knowledge.canAcknowledge,true)
 assert.equal((await s.call({action:'listMyPending',familyId:'f'})).items[0].group,'acknowledge')
 const acknowledge={action:'acknowledge',familyId:'f',scheduleId:id,requestId:'p0-ack-001',expectedKnowledgeVersion:1}
 const ack=await s.call(acknowledge)
 assert.ok(ack.item,JSON.stringify(ack.error))
 assert.equal((await s.call(acknowledge)).item.version,ack.item.version)
 view=await s.call({action:'getDetail',familyId:'f',scheduleId:id})
 assert.equal(view.item.knowledge.canAcknowledge,false)
 assert.equal((await s.call({action:'listMyPending',familyId:'f'})).items[0].group,'owned')
 const checklist=await s.call({action:'addChecklistItem',familyId:'f',scheduleId:id,requestId:'p0-check',expectedVersion:ack.item.version,fields:{name:'水壶'}})
 assert.equal(checklist.item.knowledgeVersion,1)
 s.as('a')
 const changed=await s.call({action:'update',familyId:'f',scheduleId:id,requestId:'p0-update',expectedVersion:checklist.item.version,fields:{place:'学校东门'}})
 assert.equal(changed.item.knowledgeVersion,2)
 s.as('b')
 assert.equal((await s.call({...acknowledge,requestId:'p0-stale',expectedKnowledgeVersion:1})).error.code,'KNOWLEDGE_CHANGED')
 view=await s.call({action:'getDetail',familyId:'f',scheduleId:id})
 assert.equal(view.item.knowledge.canAcknowledge,true)
 assert.equal(view.item.knowledge.changes[0].field,'place')
 assert.equal(view.item.knowledge.changes[0].after,'学校东门')
 assert.equal(view.item.knowledge.members.find(m=>m.isSelf).acknowledged,false)
 s.data.co_member.b.joinedAt=Date.now()+1
 assert.equal((await s.call({...acknowledge,requestId:'p0-rejoin',expectedKnowledgeVersion:2})).item.knowledgeVersion,2)
})

test('家庭提醒包含无人负责与已离开负责人，超时按北京时间且完成后移出',async()=>{
 const s=setup()
 const create=async(id,extra)=>(await s.call({action:'create',familyId:'f',requestId:id,fields:{title:id,date:'2020-01-01',...extra}})).item
 const unassigned=await create('p0-unassigned',{})
 const left=await create('p0-left-owner',{ownerOpenid:'b'})
 const future=await create('p0-future',{date:'2099-01-01',ownerOpenid:'a'})
 s.data.co_member.b.status='removed'
 const result=await s.call({action:'listMyPending',familyId:'f'})
 assert.equal(result.attention.unassigned.length,2)
 assert.equal(result.attention.overdue.length,2)
 assert.equal(result.attention.overdue.some(i=>i.id===future._id),false)
 assert.ok(result.serverTime)
 await s.call({action:'setStatus',familyId:'f',scheduleId:unassigned._id,requestId:'p0-done-001',expectedVersion:1,targetStatus:'done'})
 const next=await s.call({action:'listMyPending',familyId:'f'})
 assert.equal(next.attention.unassigned.length,1)
 assert.equal(next.attention.unassigned[0].id,left._id)
 s.as('outsider')
 assert.equal((await s.call({action:'listMyPending',familyId:'f'})).error.code,'NOT_MEMBER')
})

test('旧事项首次关键编辑后启用知晓，退出重入不复用旧确认，访客不见知晓成员',async()=>{
 const s=setup()
 s.data.co_schedule={legacy:{_id:'legacy',familyId:'f',createdBy:'a',title:'旧安排',date:fields.date,timeStart:'08:00',ownerOpenid:'b',status:'pending',version:1,deletedAt:null}}
 s.as('b')
 assert.equal((await s.call({action:'getDetail',familyId:'f',scheduleId:'legacy'})).item.knowledge.version,0)
 s.as('a')
 const changed=await s.call({action:'update',familyId:'f',scheduleId:'legacy',requestId:'p0-legacy-edit',expectedVersion:1,fields:{timeStart:'09:00'}})
 assert.equal(changed.item.knowledgeVersion,1)
 s.as('b')
 await s.call({action:'acknowledge',familyId:'f',scheduleId:'legacy',requestId:'p0-legacy-ack',expectedKnowledgeVersion:1})
 s.data.co_member.b.joinedAt=Date.now()+100
 assert.equal((await s.call({action:'getDetail',familyId:'f',scheduleId:'legacy'})).item.knowledge.canAcknowledge,true)
 const share=await s.call({action:'createShareToken',familyId:'f',date:fields.date})
 s.as('visitor')
 const shared=await s.call({action:'getSharedByToken',token:share.token})
 assert.equal(shared.items[0].knowledge,undefined)
 assert.equal(shared.items[0].acknowledgements,undefined)
})

test('离开家庭的旧负责人可以重新安排，新负责人必须重新确认',async()=>{
 const s=setup()
 const {item}=await s.call({action:'create',familyId:'f',requestId:'p0-reassign-create',fields:{...fields,ownerOpenid:'b',requiresConfirmation:true}})
 s.as('b')
 await s.call({action:'confirmOwner',familyId:'f',scheduleId:item._id,expectedVersion:1,requestId:'p0-reassign-confirm'})
 s.data.co_member.b.status='removed'
 s.as('a')
 const r=await s.call({action:'update',familyId:'f',scheduleId:item._id,expectedVersion:2,requestId:'p0-reassign-update',fields:{ownerOpenid:'a'}})
 assert.ok(r.item,JSON.stringify(r.error))
 assert.equal(r.item.ownerOpenid,'a')
 assert.equal(r.item.ownerConfirmed,false)
 assert.equal((await s.call({action:'listMyPending',familyId:'f'})).attention.unconfirmed.length,1)
})

test('知晓不通知家人，非成员不能代确认，过期信息版本不能覆盖',async()=>{
 const s=setup()
 const {item}=await s.call({action:'create',familyId:'f',requestId:'p0-safe-create',fields:{...fields,ownerOpenid:'b'}})
 const before=Object.keys(s.data.co_schedule_notify).length
 const e={action:'acknowledge',familyId:'f',scheduleId:item._id,expectedKnowledgeVersion:1,requestId:'p0-safe-ack',memberId:'a'}
 s.as('visitor')
 assert.equal((await s.call(e)).error.code,'NOT_MEMBER')
 s.as('b')
 const r=await s.call(e)
 assert.equal(r.notificationStatus,'not_needed')
 assert.equal(Object.keys(s.data.co_schedule_notify).length,before)
 assert.equal(r.item.acknowledgements.find(a=>a.memberId==='b').version,1)
 assert.equal((await s.call({action:'getDetail',familyId:'f',scheduleId:item._id})).item.knowledge.members.find(m=>m.isSelf).acknowledged,true)
})


test('北京时间超时边界覆盖当天无时间、刚过开始时间和次日零点',async()=>{
 let now=Date.parse('2026-12-03T00:01:00Z')
 class Clock extends Date { static now(){return now} }
 const s=setup({clock:Clock})
 const row={familyId:'f',createdBy:'a',ownerOpenid:'a',status:'pending',deletedAt:null,version:1,date:'2026-12-03'}
 s.data.co_schedule={allDay:{...row,_id:'allDay',title:'当天准备'},past:{...row,_id:'past',title:'早上接送',timeStart:'08:00'},future:{...row,_id:'future',title:'下午取件',timeStart:'15:00'},done:{...row,_id:'done',title:'已完成',timeStart:'07:00',status:'done'}}
 const list=()=>s.call({action:'listMyPending',familyId:'f'})
 assert.deepEqual(Array.from((await list()).attention.overdue,r=>r.id),['past'])
 now=Date.parse('2026-12-03T15:59:00Z')
 assert.equal((await list()).attention.overdue.length,2)
 now=Date.parse('2026-12-03T16:00:00Z')
 assert.equal((await list()).attention.overdue.length,3)
})

test('升级 P0 后仍可重试升级前已经提交的保存请求',async()=>{
 const s=setup(),event={action:'create',familyId:'f',requestId:'p0-old-request',fields}
 const first=await s.call(event)
 const request=Object.values(s.data.co_schedule_request)[0]
 const legacyPayload={action:'create',scheduleId:null,expectedVersion:null,fields,targetStatus:null,reason:''}
 request.payloadHash=require('node:crypto').createHash('sha256').update(JSON.stringify(legacyPayload)).digest('hex')
 const retry=await s.call(event)
 assert.ok(retry.item,JSON.stringify(retry.error))
 assert.equal(retry.item._id,first.item._id)
 assert.equal(Object.keys(s.data.co_schedule).length,1)
})


test('指定负责人后移出待安排，取消后移出超时和本人待处理，删除后旧入口不可读取',async()=>{
 const s=setup()
 const created=await s.call({action:'create',familyId:'f',requestId:'single-accept-create',fields:{title:'单机提醒验收',date:'2020-01-01'}})
 assert.ok(created.item,JSON.stringify(created.error))
 const id=created.item._id,list=()=>s.call({action:'listMyPending',familyId:'f'})
 assert.ok((await list()).attention.unassigned.some(row=>row.id===id))
 const assigned=await s.call({action:'update',familyId:'f',scheduleId:id,requestId:'single-accept-assign',expectedVersion:created.item.version,fields:{ownerOpenid:'a'}})
 assert.ok(assigned.item,JSON.stringify(assigned.error))
 let result=await list()
 assert.equal(result.attention.unassigned.some(row=>row.id===id),false)
 assert.ok(result.attention.overdue.some(row=>row.id===id))
 const cancelled=await s.call({action:'setStatus',familyId:'f',scheduleId:id,requestId:'single-accept-cancel',expectedVersion:assigned.item.version,targetStatus:'cancelled'})
 assert.ok(cancelled.item,JSON.stringify(cancelled.error))
 result=await list()
 assert.equal(result.attention.overdue.some(row=>row.id===id),false)
 assert.equal(result.items.some(row=>row.id===id),false)
 const removed=await s.call({action:'delete',familyId:'f',scheduleId:id,requestId:'single-accept-delete',expectedVersion:cancelled.item.version})
 assert.equal(removed.error,undefined)
 assert.equal((await s.call({action:'getDetail',familyId:'f',scheduleId:id})).error.code,'NOT_FOUND')
})


test('回收站恢复原事项，重新计算提醒与离任负责人，重复恢复不发通知或产生重复事件',async()=>{
 const s=setup(),item={_id:'item',familyId:'f',title:'旧计划',date:'2020-01-01',timeStart:'08:00',createdBy:'b',ownerOpenid:'b',status:'pending',deletedAt:Date.now()-5000,deletedBy:'a',version:4,knowledgeVersion:3,requiresConfirmation:true,ownerConfirmed:true,handoff:{targetOpenid:'a'},checklist:[{name:'带水',checked:true}]}
 s.data.co_schedule={item};s.data.co_member.b.status='removed'
 const common={familyId:'f',scheduleId:'item'}
 assert.equal((await s.call({action:'listScheduleTrash',familyId:'f'})).items[0]._id,'item')
 const preview=await s.call({...common,action:'getScheduleRestorePreview'})
 assert.equal(preview.ownerUnavailable,true)
 assert.equal(preview.overdue,true)
 const event={...common,action:'restoreSchedule',requestId:'restore-item-001',expectedVersion:preview.expectedVersion,previewToken:preview.previewToken}
 s.data.co_member.b.status='active'
 assert.equal((await s.call(event)).error.code,'RESTORE_PREVIEW_CHANGED')
 s.data.co_member.b.status='removed'
 const result=await s.call(event)
 assert.equal(result.item._id,'item')
 assert.equal(result.needsAssignment,true)
 assert.equal(result.overdue,true)
 assert.equal(s.data.co_schedule.item.checklist[0].checked,true)
 assert.equal(s.data.co_schedule.item.knowledgeVersion,4)
 assert.equal(s.data.co_schedule.item.handoff,null)
 assert.deepEqual(await s.call(event),result)
 assert.equal((await s.call({...event,requestId:'restore-item-002'})).error.code,'ALREADY_RESTORED')
 assert.equal((await s.call({action:'listScheduleTrash',familyId:'f'})).items.length,0)
 assert.equal(Object.values(s.data.co_schedule_event).filter(e=>e.action==='restore').length,1)
 assert.equal(Object.keys(s.data.co_schedule_notify||{}).length,0)
})

test('回收站限制跨成员读取，30 天边界过期，完成事项恢复仍为完成',async()=>{
 const s=setup(),row={familyId:'f',title:'旧事',date:'2020-01-01',createdBy:'a',ownerOpenid:'a',status:'done',version:2}
 s.data.co_schedule={
   recent:{...row,_id:'recent',deletedAt:Date.now()-5000},
   expired:{...row,_id:'expired',deletedAt:Date.now()-30*86400000},
 }
 const preview=id=>s.call({action:'getScheduleRestorePreview',familyId:'f',scheduleId:id})
 s.as('b')
 assert.equal((await s.call({action:'listScheduleTrash',familyId:'f'})).items.length,0)
 assert.equal((await preview('recent')).error.code,'NOT_FOUND')
 s.as('a')
 assert.equal((await preview('expired')).error.code,'TRASH_EXPIRED')
 const p=await preview('recent')
 const restored=await s.call({action:'restoreSchedule',familyId:'f',scheduleId:'recent',requestId:'restore-done-001',expectedVersion:p.expectedVersion,previewToken:p.previewToken})
 assert.equal(restored.item.status,'done')
 assert.equal(restored.overdue,false)
 assert.equal(restored.needsAssignment,false)
})
