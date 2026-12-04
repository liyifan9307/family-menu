const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs')
function load(file,S,options={}){let page;let family='a';vm.runInNewContext(fs.readFileSync(file,'utf8'),{Page:p=>page=p,require:n=>n.endsWith('/schedule')?S:n.endsWith('/auth')?{getCurrentFamilyId:()=>family,...options.auth}:options.api||{},getApp:()=>({globalData:{}}),wx:{hideShareMenu(){},showShareMenu(){},showToast(){},showModal(){},...options.wx},Date,console});page.setData=d=>Object.assign(page.data,d);return {page,family:id=>family=id}}
test('分享准备的旧响应不能覆盖切换后的日期',async()=>{let resolve;const {page}=load('pages/schedule/schedule.js',{call:()=>new Promise(r=>resolve=r)});Object.assign(page.data,{date:'2026-11-25',items:[{}],loading:false});page.seq=1;const pending=page.prepareShare();page.seq=2;page.data.date='2026-11-26';resolve({path:'old',token:'old'});await pending;assert.equal(page.data.shareReady,false)})

test('无安排、加载中和加载失败都不能触发分享', async () => {
  const {page}=load('pages/schedule/schedule.js',{call:()=>assert.fail('不应生成分享链接')})
  for (const state of [
    {items:[],loading:false,error:''},
    {items:[{}],loading:true,error:''},
    {items:[{}],loading:false,error:'加载失败'},
  ]) {
    page.setData(state)
    await page.prepareShare()
    page.image()
    assert.equal(page.data.shareReady,false)
  }
})

test('首页跳转跨日期事项并在返回时刷新待处理',async()=>{
  let navigation, items=[{id:'item-1',date:'2026-11-26',group:'owned'}]
  const {page}=load('pages/home/home.js',{
    today:()=> '2026-11-27',
    display:items=>items,
    all:async()=>({items:[]}),
    call:async(action,{familyId})=>{
      assert.equal(action,'listMyPending')
      assert.equal(familyId,'a')
      return {items}
    },
  },{
    api:{login:async()=>({currentFamilyId:'a',families:[{familyId:'a',name:'我的家'}]})},
    wx:{navigateTo:({url})=>{navigation=url}},
  })
  await page.onShow()
  assert.equal(page.data.pendingItems[0].overdue,true)
  page.openPending({currentTarget:{dataset:{id:'item-1'}}})
  assert.equal(navigation,'/pages/schedule/schedule?pendingId=item-1&pendingGroup=owned&familyId=a')
  items=[]
  await page.onShow()
  assert.equal(page.data.pendingItems.length,0)
})

test('首页入口直接读取跨日期详情，邀请失效后返回首页',async()=>{
  let back=0
  const {page}=load('pages/schedule/schedule.js',{
    display:items=>items,
    call:async(action,payload)=>{
      if(action==='listEvents')return {events:[]}
      assert.equal(action,'getDetail')
      assert.equal(payload.scheduleId,'item-1')
      if(payload.pendingGroup==='handoff')throw Object.assign(Error('待处理状态已更新'),{code:'PENDING_CHANGED'})
      return {item:{_id:'item-1',date:'2026-11-29'},permissions:{}}
    },
  },{wx:{navigateBack:()=>{back++}}})
  page.onLoad({pendingId:'item-1',pendingGroup:'owned',familyId:'a'})
  await page.onShow()
  assert.equal(page.data.direct,true)
  assert.equal(page.data.detail._id,'item-1')
  assert.equal(page.data.date,'2026-11-29')
  page.close()
  assert.equal(back,1)
  page.onLoad({pendingId:'item-1',pendingGroup:'handoff',familyId:'a'})
  await page.onShow()
  assert.equal(back,2)
})

test('周末采购详情即时更新进度，保存失败恢复勾选，全部勾选仍待处理',async()=>{
 let commit,reject
 const {page}=load('pages/schedule/schedule.js',{
  requestId:()=> 'shopping-test',display:items=>items,
  call:action=>action==='listEvents'?Promise.resolve({events:[]}):new Promise((resolve,fail)=>{commit=resolve;reject=fail}),
  lost:()=>false,
 })
 page.showDetail({item:{_id:'shopping',version:1,status:'pending',checklist:[
  {id:'milk',name:'牛奶',checked:true},{id:'egg',name:'鸡蛋',checked:true},{id:'paper',name:'纸巾',checked:false},
 ]},permissions:{}})
 assert.equal(page.data.checkedCount,2)
 const toggle=()=>page.toggleChecklistItem({currentTarget:{dataset:{id:'paper'}}})
 const failed=toggle()
 assert.equal(page.data.checkedCount,3)
 reject(Error('网络异常'))
 await failed
 assert.equal(page.data.checkedCount,2)
 const saved=toggle()
 commit({item:{version:2,checklist:page.data.checklist}})
 await saved
 assert.equal(page.data.checkedCount,3)
 assert.equal(page.data.detail.status,'pending')
 page.checklistInput({detail:{value:' 水果 '}})
 const added=page.addChecklistItem()
 assert.equal(page.data.checklist.length,4)
 assert.equal(page.data.checkedCount,3)
 commit({item:{version:3,checklist:page.data.checklist}})
 await added
 assert.equal(page.data.checklistDraft,'')
})

test('清单改名与删除即时更新，失败还原，历史使用操作时的名称',async()=>{
 let reject
 const {page}=load('pages/schedule/schedule.js',{
  display:rows=>rows,requestId:()=> 'rename-history',lost:()=>false,
  call:action=>action==='listEvents'?Promise.resolve({events:[{action:'setChecklistItem',actorName:'爸爸',checklistChange:{name:'纸巾',checked:true},createdAt:0}]}):new Promise((_,fail)=>{reject=fail}),
 })
 page.showDetail({item:{_id:'shopping',version:1,checklist:[{id:'paper',name:'纸巾',checked:true}]},permissions:{}})
 await new Promise(resolve=>setImmediate(resolve))
 assert.equal(page.data.events[0].description,'爸爸勾选了纸巾')
 const rename=page.saveChecklist('renameChecklistItem',{id:'paper',name:'厨房纸'})
 assert.equal(page.data.checklist[0].name,'厨房纸')
 assert.equal(page.data.checkedCount,1)
 reject(Error('网络异常'))
 await rename
 assert.equal(page.data.checklist[0].name,'纸巾')
 const del=page.saveChecklist('deleteChecklistItem',{id:'paper'})
 assert.equal(page.data.checklist.length,0)
 reject(Error('网络异常'))
 await del
 assert.equal(page.data.checkedCount,1)
})

test('月历默认选中今天，待处理和全部安排分开，跨年后事项日期与详情入口正确',async()=>{
 const S=require('../utils/schedule')
 let url
 const datesRead=[]
 const {page}=load('pages/schedule/week.js',{
  ...S,today:()=> '2026-12-30',
  call:async(action,{familyId,month})=>{
   assert.equal(action,'listMonthPendingDates')
   assert.equal(familyId,'a')
   return {dates:month==='2027-01'?['2027-01-01']:[]}
  },
  all:async(action,{date,familyId})=>{
   assert.equal(action,'listByDate')
   assert.equal(familyId,'a')
   datesRead.push(date)
   if(date==='2027-01-01')return {items:[{_id:'event A',title:'聚餐',status:'pending'}]}
   if(date==='2026-12-31')return {items:[{_id:'done',status:'done'}]}
   return {items:[]}
  },
 },{wx:{navigateTo:nav=>{url=nav.url}}})
 await page.onShow()
 assert.equal(page.data.monthLabel,'2026年12月')
 assert.equal(page.data.cells.length,32)
 assert.equal(page.data.cells[0].date,undefined)
 assert.equal(page.data.date,'2026-12-30')
 assert.deepEqual(datesRead,['2026-12-30'])
 page.share()
 assert.equal(url,undefined)
 await page.selectDay({currentTarget:{dataset:{date:'2026-12-31'}}})
 assert.equal(page.data.pendingItems.length,0)
 assert.equal(page.data.hasItems,true)
 page.share()
 assert.equal(url,'/pages/schedule/share?date=2026-12-31')
 await page.changeMonth({currentTarget:{dataset:{offset:1}}})
 assert.equal(page.data.monthLabel,'2027年1月')
 assert.equal(page.data.pendingItems[0].statusLabel,'待处理')
 assert.equal(page.data.cells.find(cell=>cell.date==='2027-01-01').pending,true)
 page.add()
 assert.equal(url,'/pages/schedule/edit?date=2027-01-01')
 page.onHide()
 await page.onShow()
 assert.equal(page.data.date,'2027-01-01')
 page.openItem({currentTarget:{dataset:{id:'event A'}}})
 assert.equal(url,'/pages/schedule/schedule?scheduleId=event%20A&familyId=a')
 page.openDay()
 assert.equal(url,'/pages/schedule/schedule?date=2027-01-01&familyId=a')
 await page.today()
 assert.equal(page.data.date,'2026-12-30')
})

test('旧云函数仍能标记闰月待处理日期，慢响应不能盖住后选的日期',async()=>{
 const S=require('../utils/schedule')
 const {page}=load('pages/schedule/week.js',{
  ...S,today:()=> '2028-02-29',
  call:async()=>{throw Object.assign(Error('未知操作'),{code:'BAD_ACTION'})},
  all:async(action,{date})=>({items:date==='2028-02-02'?[{_id:'pending',status:'pending'}]:[]}),
 })
 await page.onShow()
 assert.equal(page.data.cells.filter(cell=>cell.date).length,29)
 assert.equal(page.data.cells.find(cell=>cell.date==='2028-02-02').pending,true)
 assert.equal(page.data.cells.find(cell=>cell.date==='2028-02-29').pending,false)
 const resolve={}
 const {page:fast}=load('pages/schedule/week.js',{
  ...S,today:()=> '2028-02-29',call:async()=>({dates:[]}),
  all:async(action,{date})=>new Promise(done=>{resolve[date]=done}),
 })
 const first=fast.onShow()
 const second=fast.selectDay({currentTarget:{dataset:{date:'2028-02-02'}}})
 resolve['2028-02-02']({items:[{_id:'current',status:'pending'}]})
 await second
 resolve['2028-02-29']({items:[{_id:'stale',status:'pending'}]})
 await first
 assert.equal(fast.data.date,'2028-02-02')
 assert.equal(fast.data.pendingItems[0]._id,'current')
})

test('通知跨家庭直达具体事项，验证成功后才切换家庭',async()=>{
 let target,active='a'
 const {page,family}=load('pages/schedule/schedule.js',{
  display:items=>items,
  call:async(action,args)=>{
   if(action==='listEvents')return {events:[]}
   assert.equal(action,'getDetail')
   assert.equal(args.familyId,'b')
   assert.equal(args.scheduleId,'shopping')
   return {item:{_id:'shopping',date:'2026-12-08'},permissions:{}}
  },
 },{
  api:{getFamilySession:async id=>{target=id;return {currentFamilyId:id,families:[],member:{}}}},
  auth:{saveSession:session=>{active=session.currentFamilyId;family(active)}},
 })
 page.onLoad({scheduleId:'shopping',familyId:'b'})
 await page.onShow()
 assert.equal(target,'b')
 assert.equal(active,'b')
 assert.equal(page.data.detail._id,'shopping')
 assert.equal(page.data.date,'2026-12-08')
})

test('从子项更多菜单改名和删除，取消删除保留子项',async()=>{
 let menu,modal,lastAction
 const {page}=load('pages/schedule/schedule.js',{
  display:rows=>rows,requestId:()=> 'item-menu',
  call:async(action,payload)=>{
   if(action==='listEvents')return {events:[]}
   lastAction=action
   return {item:{version:payload.expectedVersion+1,checklist:page.data.checklist}}
  },
 },{
  wx:{showActionSheet:options=>{menu=options},showModal:options=>{modal=options}},
 })
 page.showDetail({item:{_id:'task',version:1,checklist:[{id:'row',name:'纸巾',checked:true}]},permissions:{}})
 const event={currentTarget:{dataset:{id:'row'}}}
 page.manageChecklistItem(event)
 menu.success({tapIndex:0})
 assert.equal(page.data.renameDraft,'纸巾')
 page.renameInput({detail:{value:' 厨房纸 '}})
 await page.renameChecklistItem()
 assert.equal(lastAction,'renameChecklistItem')
 assert.equal(page.data.renameId,'')
 assert.equal(page.data.checklist[0].name,'厨房纸')
 page.manageChecklistItem(event)
 menu.success({tapIndex:1})
 modal.success({confirm:false})
 assert.equal(page.data.checklist.length,1)
 modal.success({confirm:true})
 await new Promise(resolve=>setImmediate(resolve))
 assert.equal(lastAction,'deleteChecklistItem')
 assert.equal(page.data.detail.checklist.length,0)
})

test('从其他日期回到今天时重新加载当天事项',async()=>{
 const today='2026-11-30'
 const {page}=load('pages/schedule/schedule.js',{
  today:()=>today,
  all:async(action,params)=>{
   assert.equal(action,'listByDate')
   assert.equal(params.date,today)
   assert.equal(params.familyId,'a')
   return {items:[{_id:'today-item'}]}
  },
  display:items=>items,
 })
 page.setData({date:'2026-12-04',items:[{_id:'other-day'}],shareReady:true})
 await page.today()
 assert.equal(page.data.date,today)
 assert.equal(page.data.items[0]._id,'today-item')
 assert.equal(page.data.shareReady,false)
})

test('首页展示家庭提醒并直达事项，失败时清空旧分组',async()=>{
 let url,fail=false
 const {page}=load('pages/home/home.js',{today:()=> '2026-12-03',call:async()=>{if(fail)throw Error('连接失败');return {items:[{id:'k',date:'2026-12-03',group:'acknowledge'}],attention:{unassigned:[{id:'u',title:'接孩子',date:'2026-12-03'}],overdue:[{id:'u'}]}}}}, {wx:{navigateTo:r=>url=r.url}})
 page.data.currentFamilyId='a';page.sequence=1
 await page.loadPending('a',1)
 assert.equal(page.data.pendingItems[0].category,'变更待知晓')
 assert.equal(page.data.attentionGroups[0].items.length,1)
 page.openAttention({currentTarget:{dataset:{id:'u'}}})
 assert.equal(url,'/pages/schedule/schedule?scheduleId=u&familyId=a')
 fail=true;await page.loadPending('a',1)
 assert.equal(page.data.attentionGroups.length,0)
 assert.equal(page.data.pendingError,'连接失败')
})

test('知晓弹层取消不写入，确认前版本变更要求重新核对',async()=>{
 let modal,calls=0
 const {page}=load('pages/schedule/schedule.js',{call:async()=>{calls++}}, {wx:{showModal:r=>modal=r}})
 page.seq=1;page.data.detail={_id:'i',title:'接孩子',date:'2026-12-03',knowledge:{version:1,canAcknowledge:true}}
 page.acknowledge();modal.success({confirm:false});assert.equal(calls,0)
 page.acknowledge();page.data.detail={...page.data.detail,knowledge:{version:2,canAcknowledge:true}}
 modal.success({confirm:true})
 assert.equal(calls,0);assert.match(page.data.ackError,/更新/)
})

test('服务端发现新版本时刷新摘要并保留清单草稿，不冒充已知晓',async()=>{
 const {page}=load('pages/schedule/schedule.js',{requestId:()=> 'ack-test',lost:()=>false,display:items=>items,call:async action=>{
  if(action==='acknowledge')throw Object.assign(Error('安排已更新'),{code:'KNOWLEDGE_CHANGED'})
  if(action==='listEvents')return {events:[]}
  return {item:{_id:'i',version:3,knowledge:{version:2,canAcknowledge:true,changes:[],members:[]}},permissions:{}}
 }})
 page.seq=1;page.data.detail={_id:'i',version:1,knowledge:{version:1,canAcknowledge:true}};page.data.checklistDraft='带水壶'
 await page.saveAcknowledgement(1)
 assert.equal(page.data.detail.knowledge.version,2)
 assert.equal(page.data.detail.knowledge.canAcknowledge,true)
 assert.equal(page.data.checklistDraft,'带水壶')
 assert.match(page.data.ackError,/更新/)
 assert.equal(page.data.busy,false)
})


test('通知授权拒绝或失败只提示结果，保留当前事项和清单草稿',()=>{
 for(const outcome of ['reject','fail']){
  let toast,requests=0
  const {page}=load('pages/schedule/schedule.js',{call:()=>assert.fail('授权不应提交事项')},{wx:{
   showToast:({title})=>toast=title,
   requestSubscribeMessage:options=>{requests++;assert.deepEqual(Array.from(options.tmplIds),['real-template']);if(outcome==='reject')options.success({'real-template':'reject'});else options.fail({errMsg:'cancel'})},
  }})
  const detail={_id:'draft',version:3}
  page.setData({templateId:'real-template',detail,checklistDraft:'买牛奶'})
  page.subscribe()
  assert.equal(requests,1)
  assert.equal(toast,outcome==='reject'?'未开启通知':'授权未完成，请重试')
  assert.equal(page.data.detail,detail)
  assert.equal(page.data.checklistDraft,'买牛奶')
  assert.notEqual(page.data.busy,true)
 }
})

test('已删除事项的旧通知明确提示且无返回栈时回首页，不切换家庭',async()=>{
 let toast,home
 const {page}=load('pages/schedule/schedule.js',{
  call:async action=>{if(action==='notificationConfig')return {};assert.equal(action,'getDetail');throw Object.assign(Error('事项不存在或已删除'),{code:'NOT_FOUND'})},
 },{api:{getFamilySession:()=>assert.fail('失效事项不应切换家庭')},wx:{
  showToast:({title})=>toast=title,
  navigateBack:options=>options.fail(),
  switchTab:({url})=>home=url,
 }})
 page.onLoad({scheduleId:'deleted',familyId:'other-family'})
 await page.onShow()
 assert.equal(toast,'事项不存在或已删除')
 assert.equal(home,'/pages/home/home')
 assert.equal(page.data.detail,null)
})

test('恢复提交时离开页面，返回后可用原请求核对结果',async()=>{
 let finish
 const requests=[]
 const restored={item:{_id:'item-1',status:'pending'}}
 const {page}=load('pages/schedule/trash.js',{
  requestId:()=> 'original-request',display:items=>items,lost:()=>false,
  call:async(action,payload)=>{
   assert.equal(action,'restoreSchedule')
   requests.push(payload)
   return requests.length===1 ? new Promise(resolve=>{finish=resolve}) : restored
  },
 })
 page.onLoad({familyId:'a'})
 page.setData({loading:false,snapshot:{item:{_id:'item-1'},expectedVersion:2,previewToken:'token'}})
 const first=page.restore()
 page.onHide()
 finish(restored)
 await first
 page.onShow()
 assert.equal(page.data.saving,false)
 assert.equal(page.data.errorCode,'UNKNOWN')
 await page.retry()
 assert.equal(requests[0],requests[1])
 assert.equal(page.data.result.item._id,'item-1')
})

test('回收站第二页读取失败后重试原页，保留已加载记录',async()=>{
 const cursors=[]
 const {page}=load('pages/schedule/trash.js',{
  lost:()=>false,
  call:async(action,{cursor})=>{
   assert.equal(action,'listScheduleTrash')
   cursors.push(cursor)
   if(cursors.length===2)throw Error('网络异常')
   return {items:[{_id:cursor?'b':'a',deletedAt:1000,expiresAt:2000}],nextCursor:cursor?null:'page2'}
  },
 })
 page.onLoad({familyId:'a'})
 await page.load()
 await page.more()
 assert.ok(page.data.error)
 await page.retry()
 assert.deepEqual(cursors,[null,'page2','page2'])
 assert.deepEqual(Array.from(page.data.rows,row=>row._id),['a','b'])
})

test('接任人读取进行中只请求一次，选择状态随成功和取消更新', async () => {
  const requests = []
  const { page } = load('pages/schedule/schedule.js', {}, {
    api: { getFamily: () => new Promise(resolve => requests.push(resolve)) },
  })
  page.setData({ detail: { _id: 'event', version: 1, ownerOpenid: 'owner' }, permissions: { requestHandoff: true } })
  const pending = page.selectHandoff()
  page.selectHandoff()
  assert.equal(requests.length, 1)
  assert.equal(page.data.handoffLoading, true)
  requests[0]({ members: [{ openid: 'owner' }, { openid: 'next' }] })
  await pending
  assert.equal(page.data.handoffLoading, false)
  assert.equal(page.data.choosingHandoff, true)
  assert.deepEqual(page.data.handoffChoices.map(row => row.openid), ['next'])
  page.setData({ busy: true })
  page.cancelHandoffSelection()
  assert.equal(page.data.choosingHandoff, true)
  page.setData({ busy: false })
  page.cancelHandoffSelection()
  assert.equal(page.data.choosingHandoff, false)
})
