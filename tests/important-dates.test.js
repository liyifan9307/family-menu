const test = require('node:test')
const assert = require('node:assert/strict')
const {createHash} = require('node:crypto')
const importantDates = require('../cloudfunctions/scheduleService/important-dates')
const R = require('../cloudfunctions/scheduleService/rules')

function setup() {
  const data = {co_family:{family:{mutationVersion:0}}, co_family_date:{}, co_schedule_request:{}}
  const actors = {a:{openid:'a',role:'member'}, b:{openid:'b',role:'member'}, admin:{openid:'admin',role:'admin'}}
  let audits = 0
  let active = true
  const command = {gt:value=>({gt:value})}
  function collection(name) {
    const table = data[name]
    let filters = {}
    let max = 100
    const query = {
      doc(id) { return {
        async set({data:row}) { table[id] = {...row,_id:id} },
        async update({data:row}) { Object.assign(table[id],row) },
      } },
      where(where) { filters=where; return query },
      orderBy() { return query },
      limit(value) { max=value; return query },
      async get() {
        const result=Object.values(table).filter(row=>Object.entries(filters).every(([k,v])=>v?.gt?row[k]>v.gt:row[k]===v))
        return {data:result.sort((a,b)=>a._id.localeCompare(b._id)).slice(0,max)}
      },
    }
    return query
  }
  const db={command,collection,async startTransaction() {
    const before=structuredClone(data)
    return {collection, async commit(){}, async rollback(){for(const key of Object.keys(data))data[key]=before[key]}}
  }}
  const read=async(_store,table,id)=>structuredClone(data[table][id]||null)
  const context=async(familyId,openid)=>{
    if(familyId!=='family'||!actors[openid]||!active)R.fail('NOT_MEMBER','成员权限已失效')
    return {family:data.co_family.family,member:actors[openid]}
  }
  const hash=value=>createHash('sha256').update(value).digest('hex')
  const run=importantDates({db,R,read,context,hash,checkText:async text=>{
    audits++
    if(text==='拒绝内容')R.fail('TEXT_RISK','内容未通过检查')
  },now:()=>Date.parse('2027-02-27T16:00:00Z')})
  const call=(action,e={},openid='a')=>run({familyId:'family',action,...e},openid)
  return {call,data,audits:()=>audits,remove:()=>{active=false}}
}
const leap={title:'  家庭生日  ',kind:'birthday',date:'2024-02-29',repeat:'year',leadDays:1,note:' 周末庆祝 '}
test('北京时间切换日、平年闰日与只读成员适用同一倒计时',async()=>{
 const s=setup()
 const {item}=await s.call('saveImportantDate',{requestId:'create-date-1',fields:leap})
 const list=await s.call('listImportantDates',{},'b')
 assert.equal(list.today,'2027-02-28')
 assert.equal(list.items[0].nextDate,'2027-02-28')
 assert.equal(list.items[0].days,0)
 const view=await s.call('getImportantDate',{dateId:item._id},'b')
 assert.equal(view.item.title,'家庭生日')
 assert.equal(view.permissions.edit,false)
 const marks=await s.call('listImportantDateOccurrences',{from:'2028-02-01',to:'2028-03-01'},'b')
 assert.deepEqual(marks.items.map(x=>[x.id,x.date,x.leadDays]),[[item._id,'2028-02-29',1]])
 await assert.rejects(s.call('listImportantDateOccurrences',{from:'2028-01-01',to:'2028-02-12'}),{code:'BAD_PARAM'})
})
test('写入幂等、拒绝篡改、管理员修改与关联数据清除',async()=>{
 const s=setup()
 const req={requestId:'create-date-1',fields:leap}
 const {item}=await s.call('saveImportantDate',req)
 assert.equal((await s.call('saveImportantDate',req)).item._id,item._id)
 assert.equal(s.audits(),2)
 await assert.rejects(s.call('saveImportantDate',{...req,fields:{...leap,title:'另一条'}}),{code:'IDEMPOTENCY_CONFLICT'})
 const update={requestId:'update-date-1',dateId:item._id,expectedVersion:1,fields:{...leap,repeat:'none'}}
 await assert.rejects(s.call('saveImportantDate',update,'b'),{code:'NO_PERMISSION'})
 await assert.rejects(s.call('saveImportantDate',{...update,expectedVersion:2},'admin'),{code:'VERSION_CONFLICT'})
 await s.call('saveImportantDate',update,'admin')
 const list=await s.call('listImportantDates')
 assert.equal(list.items[0].nextDate,'2024-02-29')
 assert.ok(list.items[0].days<0)
 await s.call('deleteImportantDate',{requestId:'delete-date-1',dateId:item._id,expectedVersion:2})
 await assert.rejects(s.call('getImportantDate',{dateId:item._id}),{code:'NOT_FOUND'})
 assert.equal((await s.call('listImportantDates')).items.length,0)
})
test('日期错误、文本审核和失去成员权限不得写入',async()=>{
 const s=setup()
 await assert.rejects(s.call('saveImportantDate',{requestId:'create-date-1',fields:{...leap,date:'2027-02-29'}}),{code:'BAD_PARAM'})
 await assert.rejects(s.call('saveImportantDate',{requestId:'create-date-1',fields:{...leap,title:'拒绝内容'}}),{code:'TEXT_RISK'})
 assert.deepEqual(s.data.co_family_date,{})
 s.remove()
 await assert.rejects(s.call('saveImportantDate',{requestId:'create-date-1',fields:leap}),{code:'NOT_MEMBER'})
})

test('日期分页与月历只返回当前家庭范围，不漏掉第二批记录',async()=>{
 const s=setup()
 for(let i=0;i<55;i++){
   const _id='date'+String(i).padStart(2,'0')
   s.data.co_family_date[_id]={...leap,_id,familyId:'family',createdBy:'a',version:1,deletedAt:null}
 }
 s.data.co_family_date.other={...leap,_id:'other',familyId:'another-family',deletedAt:null}
 s.data.co_family_date.deleted={...leap,_id:'deleted',familyId:'family',deletedAt:1}
 const first=await s.call('listImportantDates',{limit:50})
 assert.equal(first.items.length,50)
 const second=await s.call('listImportantDates',{cursor:first.nextCursor,limit:50})
 assert.equal(second.items.length,5)
 assert.equal(second.nextCursor,null)
 const marks=await s.call('listImportantDateOccurrences',{from:'2027-02-28',to:'2027-03-08'})
 assert.equal(marks.items.length,55)
 assert.equal(marks.items.at(-1).id,'date54')
})

test('表单取消与未知结果重试保留内容和同一提交标识',async()=>{
 const vm=require('node:vm'),fs=require('node:fs')
 const submitted=[]
 let page,activeFamily='family'
 const schedule={
   today:()=> '2027-02-28',
   requestId:()=> 'important-date-client-request',
   lost:error=>error.code==='NOT_MEMBER',
   all:async()=>({items:[],today:'2027-02-28'}),
   call:async(action,payload)=>{
      assert.equal(action,'saveImportantDate')
      submitted.push(JSON.stringify(payload))
      if(submitted.length===1)throw Error('network failure')
      return {today:'2027-02-28',item:{...payload.fields,id:'kept',version:1,days:0,nextDate:'2027-02-28'},permissions:{edit:true,delete:true}}
   },
 }
 const wx={showToast(){},pageScrollTo(){},enableAlertBeforeUnload(){},disableAlertBeforeUnload(){}}
 vm.runInNewContext(fs.readFileSync('pages/important-dates/index.js','utf8'),{
   Page:definition=>{page=definition},require:path=>path.endsWith('/schedule')?schedule:{getCurrentFamilyId:()=>activeFamily},
   wx,Date,Object,Number,JSON,
 })
 page.setData=(patch,callback)=>{Object.assign(page.data,patch);if(callback)callback()}
 page.onLoad({})
 await page.onShow()
 page.add()
 page.input({currentTarget:{dataset:{key:'title'}},detail:{value:'家庭纪念日'}})
 page.cancelForm()
 assert.equal(page.data.modal,'discard')
 page.closeModal()
 assert.equal(page.data.form.title,'家庭纪念日')
 await page.save()
 assert.equal(page.data.unknownSave,true)
 page.input({currentTarget:{dataset:{key:'title'}},detail:{value:'错误的覆盖'}})
 await page.save()
 assert.equal(submitted[1],submitted[0])
 assert.equal(page.data.item.title,'家庭纪念日')
 activeFamily='another-family'
 await page.onShow()
 assert.equal(page.data.blocked,true)
 assert.equal(page.data.item,null)
})
