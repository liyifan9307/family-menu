// The template mapping is deployment configuration, never accepted from a caller.
module.exports=function(cloud,db){
 const read=async(table,id)=>(await db.collection(table).doc(id).get()).data
 // 事务内将任务标为发送中，避免保存后即时发送与定时任务重复领取。
 async function sendTask(id){
  const tx=await db.startTransaction();let task
  try{task=(await tx.collection('co_schedule_notify').doc(id).get()).data;if(!task||task.status!=='pending'||task.nextAttemptAt>Date.now()){await tx.rollback();return}
   await tx.collection('co_schedule_notify').doc(id).update({data:{status:'sending',attempts:task.attempts+1,startedAt:Date.now()}});await tx.commit()
  }catch(e){try{await tx.rollback()}catch(_){}return}
  const update=data=>db.collection('co_schedule_notify').doc(id).update({data})
  try{
   // 发送前重新检查家庭和收件人，避免继续通知已离开的成员。
   const family=await read('co_family',task.familyId),item=await read('co_schedule',task.scheduleId)
   const members=await db.collection('co_member').where({familyId:task.familyId,openid:task.recipientOpenid,status:'active'}).limit(1).get()
   if(!family||family.status==='dissolving'||!members.data.length||!item)return await update({status:'cancelled'})
   if(!process.env.SCHEDULE_TEMPLATE_ID)return await update({status:'unavailable',lastError:'TEMPLATE_NOT_CONFIGURED'})
   let mapping;try{mapping=JSON.parse(process.env.SCHEDULE_TEMPLATE_FIELDS||'{}')}catch(_){mapping={}}
   const changeTemplate=!!(mapping.reminder||mapping.changedAt)
   const keys=changeTemplate?[mapping.title,mapping.reminder,mapping.changedAt]:[mapping.title,mapping.time,mapping.place]
   if(keys.some(k=>typeof k!=='string'||!k)||new Set(keys).size!==3)return await update({status:'unavailable',lastError:'TEMPLATE_FIELDS_NOT_CONFIGURED'})
   const kind={create:'新增',update:'变更',setStatus:'状态更新',delete:'删除',confirmOwner:'确认负责',requestHandoff:'邀请接任',acceptHandoff:'确认接任',declineHandoff:'拒绝接任',withdrawHandoff:'撤回邀请'}
   const short=value=>Array.from(value).slice(0,20).join(''),data={}
   if(changeTemplate){
    if(!/^thing\d+$/.test(mapping.title)||!/^thing\d+$/.test(mapping.reminder)||!/^time\d+$/.test(mapping.changedAt))return await update({status:'unavailable',lastError:'TEMPLATE_FIELDS_NOT_CONFIGURED'})
    // 模板 time4 表示变更发生时间，不是未来安排的开始时间。
    const changedAt=new Date(task.createdAt+8*3600000).toISOString().slice(0,16).replace('T',' ')
    const reminders={create:'新增家庭安排，请查看并确认知晓',update:'安排有变更，请查看并确认知晓',setStatus:'安排状态已更新，请查看详情',delete:'这项安排已删除，请返回首页查看',confirmOwner:'负责人已确认，请查看最新安排',requestHandoff:'邀请你接任，请查看安排并答复',acceptHandoff:'家人已接任，请查看最新安排',declineHandoff:'接任未成功，请查看安排重新协商',withdrawHandoff:'换人邀请已撤回，请查看最新安排'}
    data[mapping.title]={value:short(item.title)}
    data[mapping.reminder]={value:short(reminders[task.kind]||'家庭安排已更新，请查看详情')}
    data[mapping.changedAt]={value:changedAt}
   }else{
    data[mapping.title]={value:short((kind[task.kind]||'更新')+'：'+item.title)}
    data[mapping.time]={value:item.timeStart?item.date+' '+item.timeStart:item.date}
    data[mapping.place]={value:short(item.place||'未填写地点')}
   }
   const page='pages/schedule/schedule?scheduleId='+encodeURIComponent(task.scheduleId)+'&familyId='+encodeURIComponent(task.familyId)
   const r=await cloud.openapi.subscribeMessage.send({touser:task.recipientOpenid,templateId:process.env.SCHEDULE_TEMPLATE_ID,page,data,miniprogramState:process.env.SCHEDULE_MESSAGE_STATE||'formal',lang:'zh_CN'})
   if(r.errCode&&r.errCode!==0)throw Object.assign(Error('send failed'),{errCode:r.errCode})
   await update({status:'sent',sentAt:Date.now()})
  }catch(e){const code=Number(e.errCode||e.errcode);const attempt=task.attempts+1
   // Unknown transport outcomes are never blindly resent.
   const retry=[-1,45009].includes(code)&&attempt<=3
   await update({status:retry?'pending':Number.isFinite(code)?'failed':'unknown',lastError:String(code||'UNKNOWN_RESULT'),nextAttemptAt:Date.now()+[60000,300000,1800000][Math.min(attempt-1,2)]})
  }
 }
 return {process:sendTask,async pending(familyId,scheduleId){
  // 中断的发送可能已经到达微信，标为未知并保留记录，不自动重发。
  const stalled=await db.collection('co_schedule_notify').where({status:'sending',startedAt:db.command.lte(Date.now()-300000)}).limit(20).get()
  for(const task of stalled.data)await db.collection('co_schedule_notify').doc(task._id).update({data:{status:'unknown',lastError:'INTERRUPTED_SEND'}})
const where={status:'pending',nextAttemptAt:db.command.lte(Date.now())};if(familyId)where.familyId=familyId;if(scheduleId)where.scheduleId=scheduleId;const r=await db.collection('co_schedule_notify').where(where).limit(20).get();for(const t of r.data)await sendTask(t._id)}}
}
