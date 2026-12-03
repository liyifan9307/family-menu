const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm')
function setup({fields={title:'thing1',reminder:'thing3',changedAt:'time4'},active=true,sendError}={}){
 const task={_id:'t',familyId:'family A',scheduleId:'item/B',recipientOpenid:'recipient',kind:'update',status:'pending',attempts:0,nextAttemptAt:0,createdAt:Date.parse('2026-12-03T06:30:00Z')}
 const tables={co_schedule_notify:{t:task},co_family:{'family A':{status:'active'}},co_schedule:{'item/B':{title:'接孩子',date:'2027-01-09',timeStart:'17:00',place:'学校东门'}}}
 const collection=name=>({
  doc:id=>({get:async()=>({data:tables[name]?.[id]}),update:async({data})=>Object.assign(tables[name][id],data)}),
  where:()=>({limit:()=>({get:async()=>({data:active?[{openid:'recipient'}]:[]})})}),
 })
 const db={collection,startTransaction:async()=>({collection,commit:async()=>{},rollback:async()=>{}})}
 const sent=[],cloud={openapi:{subscribeMessage:{send:async payload=>{sent.push(payload);if(sendError)throw sendError;return {errCode:0}}}}}
 const module={exports:{}}
 vm.runInNewContext(fs.readFileSync('cloudfunctions/scheduleService/notifications.js','utf8'),{module,Date,process:{env:{SCHEDULE_TEMPLATE_ID:'real-template',SCHEDULE_TEMPLATE_FIELDS:JSON.stringify(fields),SCHEDULE_MESSAGE_STATE:'developer'}}})
 return {task,sent,run:()=>module.exports(cloud,db).process('t')}
}
test('真实模板映射发送变更发生时间、提醒与编码后的事项直达路径',async()=>{
 const s=setup();await s.run()
 assert.equal(s.sent.length,1)
 const p=s.sent[0]
 assert.deepEqual(JSON.parse(JSON.stringify(p.data)),{thing1:{value:'接孩子'},thing3:{value:'安排有变更，请查看并确认知晓'},time4:{value:'2026-12-03 14:30'}})
 assert.equal(p.page,'pages/schedule/schedule?scheduleId=item%2FB&familyId=family%20A')
 assert.equal(p.miniprogramState,'developer')
 assert.equal(s.task.status,'sent')
 await s.run();assert.equal(s.sent.length,1)
})
test('已离开的收件人不发送通知',async()=>{
 const s=setup({active:false});await s.run();assert.equal(s.sent.length,0);assert.equal(s.task.status,'cancelled')
})
test('模板字段编号重复时拒绝发送，避免覆盖需求名称',async()=>{
 const s=setup({fields:{title:'thing1',reminder:'thing1',changedAt:'time4'}});await s.run();assert.equal(s.sent.length,0);assert.equal(s.task.status,'unavailable')
})
test('微信拒绝订阅时记录失败，不将平台拒绝当成送达',async()=>{
 const s=setup({sendError:{errCode:43101}});await s.run();assert.equal(s.task.status,'failed');assert.equal(s.task.lastError,'43101')
})
test('保留旧标题时间地点模板的兼容发送',async()=>{
 const s=setup({fields:{title:'thing1',time:'time2',place:'thing3'}});await s.run();assert.equal(s.sent.length,1);assert.equal(s.sent[0].data.time2.value,'2027-01-09 17:00')
})
