const test = require('node:test')
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const createHandler = require('../cloudfunctions/scheduleService/schedule-comments')
const R = require('../cloudfunctions/scheduleService/rules')

function setup() {
  const members = {
    a: { openid:'a', role:'admin', nickName:'爸爸' },
    b: { openid:'b', role:'member', nickName:'妈妈' },
    c: { openid:'c', role:'member', nickName:'爷爷' },
  }
  const data = {
    co_family: { home: { _id:'home', mutationVersion:4 } },
    co_schedule: { task: { _id:'task', familyId:'home', title:'接小宝放学', date:'2026-12-04', note:'学校东门', version:4, knowledgeVersion:3, updatedAt:17 } },
    co_schedule_comment: {},
    co_schedule_request: {},
  }
  let next = 0
  const copy = structuredClone
  const collection = name => {
    let query = {}, count = 20
    const sort = []
    const api = {
      where(value) { query = value; return api },
      orderBy(key) { sort.push(key); return api },
      limit(value) { count = value; return api },
      async get() {
        const rows = Object.values(data[name]).filter(row => Object.entries(query).every(([key,value]) =>
          value?.values ? value.values.includes(row[key]) : value?.gt !== undefined ? row[key] > value.gt : row[key] === value))
        rows.sort((a,b) => {
          for (const key of sort) if (a[key] !== b[key]) return a[key] < b[key] ? -1 : 1
          return 0
        })
        return { data:copy(rows.slice(0,count)) }
      },
      doc(id) { return {
        async get() { return { data:copy(data[name][id] || null) } },
        async update({data: value}) { Object.assign(data[name][id],copy(value)) },
        async set({data: value}) { data[name][id] = {...copy(value),_id:id} },
      } },
      async add({data:value}) {
        const _id = 'c' + String(++next).padStart(3,'0')
        data[name][_id] = {...copy(value),_id}
        return {_id}
      },
    }
    return api
  }
  const db = { collection, command:{gt:gt=>({gt}),in:values=>({values})}, async startTransaction() {
    const snapshot = copy(data)
    return {collection, async commit(){}, async rollback(){Object.assign(data,snapshot)}}
  } }
  const context = async (familyId, openid) => {
    if (!members[openid] || !data.co_family[familyId]) R.fail('NOT_MEMBER','已离开家庭')
    return {family:copy(data.co_family[familyId]),member:members[openid]}
  }
  const read = async (store,name,id) => (await store.collection(name).doc(id).get()).data
  const checkText = async body => { if (body === 'blocked') R.fail('TEXT_RISK','请修改留言') }
  const hash = value => crypto.createHash('sha256').update(value).digest('hex')
  const handler = createHandler({db,R,read,context,hash,checkText})
  const call = async (action, values={}, actor='a') => {
    const familyId = values.familyId || 'home'
    const {member} = await context(familyId,actor)
    return handler({familyId,scheduleId:'task',action,...values},actor,member)
  }
  return {call,data}
}

test('留言和回复的幂等提交保留事项版本，删除主楼后原文与重试回执均不泄露', async () => {
  const {call,data} = setup()
  const original = {...data.co_schedule.task}
  const post = {body:'  蓝色水壶\n接送卡  ',requestId:'post-root-01'}
  const root = await call('createScheduleComment',post,'b')
  assert.equal(root.item.body, '蓝色水壶\n接送卡')
  const same = await call('createScheduleComment',post,'b')
  assert.equal(same.item.id,root.item.id)
  assert.equal(same.replayed,true)
  const {item:reply} = await call('createScheduleComment',{parentId:root.item.id,body:'好的',requestId:'post-reply-1'})
  await assert.rejects(call('createScheduleComment',{parentId:reply.id,body:'嵌套',requestId:'post-bad-001'}),{code:'PARENT_DELETED'})
  await assert.rejects(call('updateScheduleComment',{commentId:root.item.id,expectedVersion:1,body:'越权更改',requestId:'update-wrong'}),{code:'NO_PERMISSION'})
  await assert.rejects(call('deleteScheduleComment',{commentId:root.item.id,expectedVersion:1,requestId:'delete-wrong'},'c'),{code:'NO_PERMISSION'})
  await call('deleteScheduleComment',{commentId:root.item.id,expectedVersion:1,requestId:'delete-root-1'})
  const current = await call('listScheduleComments',{},'b')
  assert.equal(current.visibleCount,1)
  assert.equal(current.items[0].body,'')
  assert.ok(current.items[0].deletedAt)
  assert.equal((await call('createScheduleComment',post,'b')).item.body,'')
  assert.equal((await call('listScheduleComments',{parentId:root.item.id})).items[0].body,'好的')
  await call('deleteScheduleComment',{commentId:reply.id,expectedVersion:1,requestId:'delete-reply-1'})
  assert.equal((await call('listScheduleComments')).items.length,0)
  assert.deepEqual(data.co_schedule.task,{...original,commentCount:0})
  assert.equal(Object.values(data.co_schedule_request).some(row=>JSON.stringify(row).includes('蓝色水壶')),false)
})

test('编辑审核和版本冲突保留原内容，失效事项屏蔽读写', async () => {
  const {call,data} = setup()
  const {item} = await call('createScheduleComment',{requestId:'create-002',body:'记得带接送卡'})
  const base = {commentId:item.id,expectedVersion:1}
  await assert.rejects(call('updateScheduleComment',{...base,requestId:'update-005',body:'blocked'}),{code:'TEXT_RISK'})
  assert.equal((await call('listScheduleComments')).items[0].body,'记得带接送卡')
  const updated = await call('updateScheduleComment',{...base,requestId:'update-006',body:'卡放在书包'})
  assert.equal(updated.item.version,2)
  await assert.rejects(call('updateScheduleComment',{...base,requestId:'update-007',body:'旧内容'}),{code:'VERSION_CONFLICT'})
  data.co_schedule.task.deletedAt = 10
  await assert.rejects(call('listScheduleComments'),{code:'NOT_FOUND'})
  await assert.rejects(call('createScheduleComment',{requestId:'create-002',body:'记得带接送卡'}),{code:'NOT_FOUND'})
  await assert.rejects(call('listScheduleComments',{},'visitor'),{code:'NOT_MEMBER'})
})

test('同一时间的留言游标不丢失记录，删除记录遵守作者和管理员可见范围', async () => {
  const {call,data} = setup()
  for(let i=0;i<24;i++){
    const {item} = await call('createScheduleComment',{requestId:'page-post-'+i,body:'地点核对 '+i},i%2?'b':'a')
    data.co_schedule_comment[item.id].createdAt=10
  }
  const first=await call('listScheduleComments')
  const second=await call('listScheduleComments',{cursor:first.nextCursor})
  assert.equal(first.items.length,20)
  assert.equal(second.items.length,4)
  assert.equal(new Set([...first.items,...second.items].map(row=>row.id)).size,24)
  for(const commentId of first.items.slice(0,2).map(row=>row.id)){
    await call('deleteScheduleComment',{commentId,expectedVersion:1,requestId:'page-delete-'+commentId})
  }
  assert.equal((await call('listScheduleComments',{history:true},'b')).items.length,1)
  assert.equal((await call('listScheduleComments',{history:true},'c')).items.length,0)
  assert.equal((await call('listScheduleComments',{history:true},'a')).items.length,2)
})

function loadPage(api) {
  const vm = require('node:vm')
  const fs = require('node:fs')
  let config, family = 'home', submits = 0
  const source = fs.readFileSync('pages/schedule/comments.js', 'utf8')
  vm.runInNewContext(source, {
    Page: value => {config = value},
    require: name => name.endsWith('/schedule')
      ? {call:api, requestId:()=>'client-'+String(++submits)}
      : {getCurrentFamilyId:()=>family},
    wx: {hideShareMenu(){},setNavigationBarTitle(){},enableAlertBeforeUnload(){},disableAlertBeforeUnload(){}},
    Date,
  })
  const page = {...config,data:structuredClone(config.data),setData(value){Object.assign(this.data,value)}}
  page.onLoad({familyId:family,scheduleId:'task'})
  return {page,switchFamily(){family='other'}}
}

test('小程序提交结果未知时以原请求重试，跨家庭响应不会显示旧留言', async () => {
  const seen = []
  let release
  const delayed = new Promise(resolve=>{release=resolve})
  const result = {schedule:{id:'task',title:'接小宝',date:'2026-12-04'},items:[],visibleCount:0,nextCursor:null}
  const f = loadPage(async (action,payload) => {
    if (action === 'listScheduleComments') {
      if (seen.length === 2) return delayed
      return result
    }
    seen.push(payload.requestId)
    if (seen.length === 1) throw Error('network')
    return {item:{id:'abc',body:'带水壶',authorName:'爸爸'},visibleCount:1}
  })
  const {page} = f
  await page.load()
  page.write()
  page.inputBody({detail:{value:'带水壶'}})
  await page.send()
  assert.equal(page.data.unknownResult,true)
  const retry = page.retrySubmission()
  await Promise.resolve()
  f.switchFamily()
  release({...result,items:[{id:'abc',body:'带水壶',authorName:'爸爸'}],visibleCount:1})
  await retry
  assert.equal(seen[0],seen[1])
  assert.equal(page.data.unavailable,true)
  assert.equal(page.data.schedule,null)
  assert.equal(page.data.submitted,null)
})

test('小程序从冲突中重新读取当前留言，保留草稿并用最新版本提交', async () => {
  let latest = {id:'abc',body:'旧内容',version:1,canEdit:true}
  const versions = []
  const f = loadPage(async(action,payload)=>{
    if (action === 'listScheduleComments') return {schedule:{id:'task',title:'接小宝'},items:[latest],visibleCount:1,nextCursor:null}
    versions.push(payload.expectedVersion)
    if (payload.expectedVersion === 1) {
      latest = {...latest,version:2,body:'有其他设备编辑'}
      throw Object.assign(Error('留言已有更新'),{code:'VERSION_CONFLICT'})
    }
    latest = {...latest,version:3,body:payload.body}
    return {item:latest,visibleCount:1}
  })
  const {page} = f
  await page.load()
  page.edit({currentTarget:{dataset:{id:'abc'}}})
  page.inputBody({detail:{value:'我写的草稿'}})
  await page.send()
  assert.equal(page.data.recoverable,true)
  await page.reloadEditor()
  assert.equal(page.data.body,'我写的草稿')
  assert.equal(page.data.editor.context.body,'有其他设备编辑')
  await page.send()
  assert.deepEqual(versions,[1,2])
  assert.equal(page.data.items[0].body,'我写的草稿')
})

test('留言第二页断网后重试原游标，保留第一页', async () => {
  const cursors = []
  const {page} = loadPage(async (_, {cursor}) => {
    cursors.push(cursor)
    if (cursors.length === 2) throw Error('连接中断')
    return {schedule:{id:'task'}, items:[{id:cursor ? 'b' : 'a'}], nextCursor:cursor ? null : 'page2'}
  })
  await page.load()
  await page.loadMore()
  assert.ok(page.data.moreError)
  await page.retry()
  assert.deepEqual(cursors, [null, 'page2', 'page2'])
  assert.deepEqual(Array.from(page.data.items, item => item.id), ['a', 'b'])
})
