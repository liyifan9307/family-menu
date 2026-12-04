const S=require('../../utils/schedule')
const auth=require('../../utils/auth')
const api=require('../../utils/api')
function checklistView(rows=[]) {
 return {checklist:rows,checkedCount:rows.filter(row=>row.checked).length}
}
const eventLabels={acknowledge:'已知晓当前版本',addChecklistItem:'添加清单子项',setChecklistItem:'更新清单勾选',renameChecklistItem:'修改清单子项名称',deleteChecklistItem:'删除清单子项',create:'新增',update:'修改',setStatus:'状态变更',delete:'删除',restore:'从回收站恢复',confirmOwner:'确认负责',requestHandoff:'发起换人',acceptHandoff:'确认接任',declineHandoff:'拒绝接任',withdrawHandoff:'撤回邀请'}
function eventDescription(event){
 const actor=event.actorName||'家人',change=event.checklistChange
 if(change){
  switch(event.action){
   case 'addChecklistItem':return actor+'添加了'+change.name
   case 'setChecklistItem':return actor+(change.checked?'勾选了':'取消勾选了')+change.name
   case 'renameChecklistItem':return actor+'将「'+change.oldName+'」改名为「'+change.name+'」'
   case 'deleteChecklistItem':return actor+'删除了'+change.name
  }
 }
 const status=({pending:'待处理',done:'已完成',cancelled:'已取消'})[event.toStatus]
 return [actor,eventLabels[event.action]||'更新安排',event.action.endsWith('ChecklistItem')?'':status,event.reason].filter(Boolean).join(' · ')
}
Page({
 data:{checklist:[],checkedCount:0,checklistDraft:'',renameId:'',renameDraft:'',canAddChecklist:false,direct:false,date:'',items:[],loading:true,error:'',detail:null,permissions:{},events:[],eventCursor:null,handoffChoices:[],choosingHandoff:false,handoffLoading:false,sharing:false,shareReady:false,busy:false,templateId:'',ackError:''},
 onLoad(options={}){
  wx.hideShareMenu()
  S.call('notificationConfig',{familyId:options.familyId||auth.getCurrentFamilyId()}).then(r=>this.setData({templateId:r.templateId})).catch(()=>{})
  if(options.pendingId||options.scheduleId){
   this.pendingEntry={id:options.pendingId||options.scheduleId,group:options.pendingGroup,familyId:options.familyId,fromLink:!!options.scheduleId}
   this.setData({direct:true})
   return
  }
  this.setData({date:options.familyId===auth.getCurrentFamilyId()&&/^\d{4}-\d{2}-\d{2}$/.test(options.date)?options.date:S.today()})
 },
 // 由接收人主动点击授权，只使用云函数配置的模板。
 subscribe(){if(!this.data.templateId){wx.showToast({title:'通知服务尚未配置',icon:'none'});return}wx.requestSubscribeMessage({tmplIds:[this.data.templateId],success:r=>wx.showToast({title:r[this.data.templateId]==='accept'?'已授权接收通知':'未开启通知',icon:'none'}),fail:()=>wx.showToast({title:'授权未完成，请重试',icon:'none'})})},
 onShow(){
  if(this.returningFromComments){this.returningFromComments=false;if(this.data.detail&&!this.pendingEntry)return this.refreshDetail()}
  return this.pendingEntry?this.openPending():this.reload()
 },
 openComments(){
  const id=this.data.detail?._id
  if(!id)return
  this.returningFromComments=true
  wx.navigateTo({url:'/pages/schedule/comments?scheduleId='+encodeURIComponent(id)+'&familyId='+encodeURIComponent(auth.getCurrentFamilyId()),fail:()=>{this.returningFromComments=false}})
 },
 onHide(){this.seq=(this.seq||0)+1},
 // 切换日期或家庭后清空旧列表和分享状态，丢弃迟到的请求结果。
 async reload(){
  const seq=this.seq=(this.seq||0)+1,familyId=auth.getCurrentFamilyId(),date=this.data.date||S.today()
  this.setData({loading:true,error:'',items:[],detail:null,sharing:false,shareReady:false});this.share=null;wx.hideShareMenu()
  try{const r=await S.all('listByDate',{date,familyId});if(seq!==this.seq||familyId!==auth.getCurrentFamilyId())return;this.setData({items:S.display(r.items),loading:false})}
  catch(e){if(seq!==this.seq)return;this.setData({error:e.message,loading:false});if(S.lost(e))S.handleLost()}
 },
 onPullDownRefresh(){if(this.data.busy){wx.stopPullDownRefresh();return}return (this.data.detail?this.refreshDetail():this.onShow()).finally(()=>wx.stopPullDownRefresh())},
 changeDate(e){this.setData({date:S.shift(this.data.date,Number(e.currentTarget.dataset.days))});this.reload()},
 today(){
  this.setData({date:S.today()})
  return this.reload()
 },
 add(){wx.navigateTo({url:'/pages/schedule/edit?date='+this.data.date})},
 async open(e){
  const seq=this.seq
  try{
   const result=await S.call('getDetail',{scheduleId:e.currentTarget.dataset.id})
   if(seq===this.seq)this.showDetail(result)
  }catch(e){wx.showToast({title:e.message,icon:'none'})}
 },
 async openPending(){
  const entry=this.pendingEntry
  const seq=this.seq=(this.seq||0)+1
  const originalFamily=auth.getCurrentFamilyId()
  if(!entry.fromLink&&entry.familyId!==originalFamily){
   this.returnHome('家庭已切换，请重新选择事项')
   return
  }
  this.setData({loading:true,error:'',detail:null})
  try{
   const result=await S.call('getDetail',{familyId:entry.familyId,scheduleId:entry.id,pendingGroup:entry.group})
   if(seq!==this.seq)return
   if(entry.fromLink&&originalFamily!==entry.familyId&&originalFamily===auth.getCurrentFamilyId()){
    const session=await api.getFamilySession(entry.familyId)
    if(seq!==this.seq)return
    if(originalFamily===auth.getCurrentFamilyId()&&session.currentFamilyId===entry.familyId){
     auth.saveSession(session)
     Object.assign(getApp().globalData,{member:session.member,families:session.families,currentFamilyId:entry.familyId,loginStatus:session.status})
    }
   }
   if(entry.familyId!==auth.getCurrentFamilyId()){
    this.returnHome('家庭已切换，请重新选择事项')
    return
   }
   // 入口验证一次，处理后继续展示事项的最新详情。
   entry.fromLink=false
   entry.group=''
   this.setData({date:result.item.date,loading:false})
   this.showDetail(result)
  }catch(error){
   if(seq!==this.seq)return
   if(['PENDING_CHANGED','NOT_FOUND','NOT_MEMBER','FAMILY_NOT_FOUND','FAMILY_DISSOLVING'].includes(error.code)){
    this.returnHome(error.message)
   }else{
    this.setData({loading:false,error:error.message||'暂时无法读取事项'})
   }
  }
 },
 async refreshDetail(){
  const item=this.data.detail
  if(!item)return
  const familyId=auth.getCurrentFamilyId(),seq=this.seq
  const current=()=>seq===this.seq&&this.data.detail?._id===item._id&&familyId===auth.getCurrentFamilyId()
  try{
   const result=await S.call('getDetail',{familyId,scheduleId:item._id})
   if(current()&&result.item.version>=this.data.detail.version)this.showDetail(result)
  }catch(error){
   if(!current())return
   if(S.lost(error))S.handleLost()
   else if(error.code==='NOT_FOUND'){if(this.pendingEntry)this.returnHome(error.message);else await this.reload()}
   else wx.showToast({title:error.message,icon:'none'})
  }
 },
 showDetail(result){
  if(this.data.detail?._id!==result.item._id)this.setData({checklistDraft:'',canAddChecklist:false,renameId:'',renameDraft:''})
  this.setData(checklistView(result.item.checklist))
  const item=result.item
  const labels={title:'事项',date:'日期',timeStart:'开始时间',timeEnd:'结束时间',place:'地点',childName:'孩子',ownerOpenid:'负责人',status:'状态'}
  const value=(field,v,before)=>field==='ownerOpenid'?(v?(before?'原负责人':item.ownerName||'家人'):'未指定负责人'):field==='status'?({pending:'待处理',done:'已完成',cancelled:'已取消'})[v]||v:v||'未填写'
  const detail=S.display([item])[0]
  if(item.knowledge)detail.knowledge={...item.knowledge,members:item.knowledge.members.map(m=>({...m,confirmedLabel:m.confirmedAt?new Date(m.confirmedAt+8*3600000).toISOString().slice(0,16).replace('T',' '):''})),changes:item.knowledge.changes.map(c=>({...c,label:labels[c.field]||c.field,beforeLabel:c.beforeName||value(c.field,c.before,true),afterLabel:c.afterName||value(c.field,c.after,false)}))}
  this.setData({ackError:'',detail,permissions:result.permissions,events:[],eventCursor:null,handoffChoices:[],choosingHandoff:false})
  this.moreEvents()
 },
 acknowledge(){
  const item=this.data.detail,seq=this.seq,familyId=auth.getCurrentFamilyId()
  if(!item?.knowledge?.canAcknowledge||this.data.busy)return
  wx.showModal({title:'确认已知晓第 '+item.knowledge.version+' 版？',content:item.title+'\n'+item.date+' '+(item.timeStart||'当天')+'\n'+(item.place||'未填写地点')+'\n知晓表示已了解当前内容，负责人确认与完成仍需分别操作。',confirmText:'已知晓',success:r=>{
   if(!r.confirm)return
   if(seq!==this.seq||familyId!==auth.getCurrentFamilyId()||this.data.detail?._id!==item._id)return
   if(this.data.detail.knowledge.version!==item.knowledge.version){this.setData({ackError:'安排已更新，请核对最新内容后重新知晓'});return}
   this.saveAcknowledgement(item.knowledge.version)
  }})
 },
 async saveAcknowledgement(version){
  const item=this.data.detail,familyId=auth.getCurrentFamilyId(),seq=this.seq
  if(!item||this.data.busy)return
  const current=()=>seq===this.seq&&familyId===auth.getCurrentFamilyId()&&this.data.detail?._id===item._id
  const key=JSON.stringify([familyId,item._id,version])
  if(this.ackRequest?.key!==key)this.ackRequest={key,id:S.requestId()}
  this.setData({busy:true,ackError:''})
  try{
   await S.call('acknowledge',{familyId,scheduleId:item._id,expectedKnowledgeVersion:version,requestId:this.ackRequest.id})
   this.ackRequest=null
   if(!current())return
   await this.refreshDetail()
   wx.showToast({title:'已知晓当前版本',icon:'success'})
  }catch(error){
   if(!current())return
   if(S.lost(error))S.handleLost()
   else{
    if(error.code==='KNOWLEDGE_CHANGED')await this.refreshDetail()
    if(error.code==='NOT_FOUND')await this.refreshDetail()
    if(current())this.setData({ackError:error.message||'知晓未确认，请重试'})
   }
  }finally{this.setData({busy:false})}
 },
 returnHome(message){
  if(message)wx.showToast({title:message,icon:'none'})
  wx.navigateBack({fail:()=>wx.switchTab({url:'/pages/home/home'})})
 },
 close(){
  if(this.data.busy)return
  if(this.pendingEntry)this.returnHome()
  else this.setData({detail:null})
 },
 noop(){},
 edit(){wx.navigateTo({url:'/pages/schedule/edit?id='+this.data.detail._id})},
 checklistInput(e){
  const draft=e.detail.value
  this.setData({checklistDraft:draft,canAddChecklist:!!draft.trim()})
 },
 addChecklistItem(){
  const name=this.data.checklistDraft.trim()
  if(name)return this.saveChecklist('addChecklistItem',{name})
 },
 toggleChecklistItem(e){
  const row=this.data.checklist.find(row=>row.id===e.currentTarget.dataset.id)
  if(row)return this.saveChecklist('setChecklistItem',{id:row.id,checked:!row.checked})
 },
 manageChecklistItem(e){
  const detail=this.data.detail
  const row=this.data.checklist.find(row=>row.id===e.currentTarget.dataset.id)
  if(!detail||!row||this.data.busy)return
  const current=()=>this.data.detail?._id===detail._id&&this.data.detail.version===detail.version&&!this.data.busy
  wx.showActionSheet({itemList:['改名','删除'],success:({tapIndex})=>{
   if(!current())return
   if(tapIndex===0)this.setData({renameId:row.id,renameDraft:row.name})
   if(tapIndex===1)wx.showModal({title:'删除清单子项？',content:'「'+row.name+'」将从清单中移除。',confirmText:'删除',success:r=>{
    if(r.confirm&&current())this.saveChecklist('deleteChecklistItem',{id:row.id})
   }})
  }})
 },
 renameInput(e){this.setData({renameDraft:e.detail.value})},
 cancelRename(){this.setData({renameId:'',renameDraft:''})},
 renameChecklistItem(){
  const id=this.data.renameId,name=this.data.renameDraft.trim()
  if(!name){wx.showToast({title:'请输入子项名称',icon:'none'});return}
  const row=this.data.checklist.find(row=>row.id===id)
  if(row&&name!==row.name)return this.saveChecklist('renameChecklistItem',{id,name})
  this.cancelRename()
 },
 async saveChecklist(action,fields){
  const detail=this.data.detail
  if(!detail||this.data.busy)return
  const familyId=auth.getCurrentFamilyId(),seq=this.seq
  const current=()=>this.seq===seq&&this.data.detail?._id===detail._id&&familyId===auth.getCurrentFamilyId()
  const payload={familyId,scheduleId:detail._id,expectedVersion:detail.version,fields}
  const key=JSON.stringify([action,payload])
  if(this.checklistRequest?.key!==key)this.checklistRequest={key,id:S.requestId()}
  const before=this.data.checklist
  const adding=action==='addChecklistItem'
  let rows
  if(adding)rows=[...before,{id:this.checklistRequest.id,name:fields.name,checked:false}]
  else if(action==='deleteChecklistItem')rows=before.filter(row=>row.id!==fields.id)
  else rows=before.map(row=>row.id===fields.id?{...row,...fields}:row)
  this.setData({busy:true,...checklistView(rows)})
  try{
   const {item}=await S.call(action,{...payload,requestId:this.checklistRequest.id})
   this.checklistRequest=null
   if(!current())return
   this.setData({detail:{...detail,version:item.version,checklist:item.checklist},...checklistView(item.checklist),events:[],eventCursor:null})
   if(adding)this.setData({checklistDraft:'',canAddChecklist:false})
   if(fields.id===this.data.renameId)this.cancelRename()
   this.moreEvents()
  }catch(error){
   if(!current())return
   this.setData(checklistView(before))
   wx.showToast({title:error.message||'保存失败，请重试',icon:'none'})
   if(S.lost(error))S.handleLost()
   else if(['VERSION_CONFLICT','NOT_FOUND'].includes(error.code))await this.refreshDetail()
  }finally{this.setData({busy:false})}
 },
 async moreEvents(){
  const id=this.data.detail?._id,version=this.data.detail?.version
  if(!id)return
  try{
   const r=await S.call('listEvents',{scheduleId:id,cursor:this.data.eventCursor})
   if(this.data.detail?._id!==id||this.data.detail.version!==version)return
   const events=r.events.map(e=>({...e,description:eventDescription(e),time:new Date(e.createdAt+8*3600000).toISOString().slice(0,16).replace('T',' ')}))
   this.setData({events:this.data.events.concat(events),eventCursor:r.nextCursor})
  }catch(e){wx.showToast({title:e.message,icon:'none'})}
 },
 action(e){const action=e.currentTarget.dataset.action,targetStatus=e.currentTarget.dataset.status;wx.showModal({title:action==='delete'?'删除这条安排？':'确认修改状态？',content:action==='delete'?'删除后移出日历和待处理，可在 30 天内从事项回收站恢复。':'家人将看到更新后的状态。',confirmText:action==='delete'?'移入回收站':'确认',success:r=>{if(r.confirm)this.mutate(action,targetStatus)}})},
 async selectHandoff(){
  const detail=this.data.detail
  if(!detail||!this.data.permissions.requestHandoff||this.data.busy||this.data.handoffLoading||this.data.choosingHandoff)return
  const familyId=auth.getCurrentFamilyId()
  const seq=this.seq
  this.setData({handoffLoading:true})
  try{
   const {members}=await api.getFamily(familyId)
   const current=this.data.detail
   if(this.seq!==seq||current?._id!==detail._id||current.version!==detail.version||familyId!==auth.getCurrentFamilyId()||!this.data.permissions.requestHandoff||this.data.busy)return
   const handoffChoices=members.filter(member=>member.openid!==detail.ownerOpenid)
   if(!handoffChoices.length){wx.showToast({title:'暂无可接任的家庭成员',icon:'none'});return}
   this.setData({handoffChoices,choosingHandoff:true})
  }catch(e){wx.showToast({title:e.message,icon:'none'})}
  finally{this.setData({handoffLoading:false})}
 },
 cancelHandoffSelection(){if(!this.data.busy)this.setData({handoffChoices:[],choosingHandoff:false})},
 handoffAction(e){
  const {action,openid,name}=e.currentTarget.dataset
  if(this.data.busy||!this.data.detail)return
  if(action!=='requestHandoff')return this.mutate(action)
  const detailId=this.data.detail._id
  wx.showModal({
   title:'邀请接任',
   content:'邀请「'+name+'」接任？对方确认后才会更换负责人。',
   success:r=>{if(r.confirm&&this.data.detail?._id===detailId)this.mutate(action,undefined,openid)},
  })
 },
 async mutate(action,targetStatus,targetOpenid){
  const item=this.data.detail
  if(this.data.busy||!item)return
  const familyId=auth.getCurrentFamilyId()
  this.setData({busy:true})
  const payload={familyId,scheduleId:item._id,expectedVersion:item.version,targetStatus,targetOpenid}
  const key=JSON.stringify({action,...payload})
  if(!this.pending||this.pending.key!==key)this.pending={key,id:S.requestId()}
  try{
   const r=await S.call(action,{...payload,requestId:this.pending.id})
   this.pending=null
   wx.showToast({title:action==='delete'?'已移入事项回收站':r.notificationStatus==='unavailable'?'已保存，通知结果待确认':'已保存',icon:'none'})
   if(this.pendingEntry){
    if(action==='delete')this.returnHome()
    else await this.openPending()
    return
   }
   await this.reload()
   if(action.endsWith('Handoff')||action==='confirmOwner'){
    if(familyId===auth.getCurrentFamilyId()&&this.data.date===item.date&&!this.data.loading&&!this.data.error){
     await this.open({currentTarget:{dataset:{id:item._id}}})
    }
   }
  }catch(e){
   wx.showModal({title:'操作未完成',content:e.message,showCancel:false})
   if(S.lost(e))S.handleLost()
   else if(['VERSION_CONFLICT','HANDOFF_UNAVAILABLE','NOT_FOUND'].includes(e.code))await this.onShow()
  }finally{this.setData({busy:false})}
 },
 // 先取只读凭证，再开放微信转发。图片分享走独立入口。
 canShare(){return !this.data.loading && !this.data.error && this.data.items.length > 0},
 async prepareShare(){
  if(!this.canShare() || this.data.sharing)return
  const seq=this.seq,date=this.data.date,familyId=auth.getCurrentFamilyId()
  this.setData({sharing:true})
  try{
   const share=await S.call('createShareToken',{date,familyId})
   if(seq!==this.seq || date!==this.data.date || familyId!==auth.getCurrentFamilyId() || !this.canShare())return
   this.share=share
   this.setData({shareReady:true})
   wx.showShareMenu({menus:['shareAppMessage']})
  }catch(e){
   if(seq!==this.seq)return
   if(e.code==='EMPTY_DAY')this.reload()
   wx.showToast({title:e.message,icon:'none'})
  }finally{
   if(seq===this.seq)this.setData({sharing:false})
  }
 },
 onShareAppMessage(){return this.canShare() && this.share?{title:this.share.title||this.data.date+'的家庭安排',path:this.share.path}:{title:'我的家',path:'/pages/home/home'}},
 image(){if(!this.canShare())return;wx.navigateTo({url:'/pages/schedule/share?date='+this.data.date})},
})
