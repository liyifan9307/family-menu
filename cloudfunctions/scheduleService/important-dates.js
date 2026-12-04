const TABLE = 'co_family_date'
const REQUESTS = 'co_schedule_request'
const DAY = 86400000
const kinds = ['birthday','anniversary','certificate','other']
const repeats = ['none','year']
const leads = [null,0,1,3,7]
const isId = value => typeof value==='string' && /^[-\w]{1,100}$/.test(value)
const daysBetween = (from,to) => (Date.parse(to)-Date.parse(from))/DAY

function leap(year) {
  return year%4===0 && (year%100!==0 || year%400===0)
}

// Preserve the initial year; a February 29 anniversary falls on February 28 in common years.
function nextDate(item,from) {
  if(item.repeat==='none'||item.date>=from)return item.date
  const mmdd=item.date.slice(5)
  const year=Number(from.slice(0,4))
  const at = y => String(y).padStart(4,'0')+'-'+(mmdd==='02-29'&&!leap(y)?'02-28':mmdd)
  const candidate=at(year)
  return candidate>=from?candidate:year<9999?at(year+1):null
}

module.exports = ({db,R,read,context,hash,checkText,now=()=>Date.now()}) => {
  function validDate(value) {
    const date=R.date(value)
    if(date.startsWith('0000'))R.fail('BAD_PARAM','请选择 0001 至 9999 年内的日期')
    return date
  }

  function fieldsOf(fields) {
    if(!fields||typeof fields!=='object')R.fail('BAD_PARAM','重要日期内容无效')
    const {kind,repeat,leadDays}=fields
    if(!kinds.includes(kind)||!repeats.includes(repeat)||!leads.includes(leadDays))
      R.fail('BAD_PARAM','请选择有效的类别、重复方式与提醒时间')
    if(typeof fields.title!=='string'||(fields.note!==undefined&&typeof fields.note!=='string'))
      R.fail('BAD_PARAM','日期名称或备注格式无效')
    const title=fields.title.trim(),note=(fields.note??'').trim()
    if(!title||[...title].length>30)R.fail('BAD_PARAM','请填写 1～30 字的名称')
    if([...note].length>120)R.fail('BAD_PARAM','备注最多 120 字')
    return {title,kind,date:validDate(fields.date),repeat,leadDays,note}
  }

  function today() { return new Date(now()+8*3600000).toISOString().slice(0,10) }
  const canEdit = (item,member) => member.role==='admin'||item.createdBy===member.openid
  const access = (item,member) => ({edit:canEdit(item,member),delete:canEdit(item,member)})
  function display(item,base) {
    const {_id,title,kind,date,repeat,leadDays,note,version}=item
    const next=nextDate(item,base)
    return {_id,id:_id,title,kind,date,repeat,leadDays,note,version,nextDate:next,days:next?daysBetween(base,next):null}
  }
  async function one(store,familyId,dateId) {
    if(!isId(dateId))R.fail('BAD_PARAM','重要日期标识无效')
    const item=await read(store,TABLE,dateId)
    if(!item||item.familyId!==familyId||item.deletedAt)R.fail('NOT_FOUND','这条重要日期已不存在')
    return item
  }
  async function batch(familyId,cursor,limit) {
    const where={familyId,deletedAt:null,...(cursor?{_id:db.command.gt(cursor)}:{})}
    const result=await db.collection(TABLE).where(where).orderBy('_id','asc').limit(limit).get()
    return result.data
  }
  const compare = (a,b) => a.date.localeCompare(b.date)||a.id.localeCompare(b.id)

  async function mutate(e,actor,outerMember) {
    const {familyId,action,requestId,dateId,expectedVersion}=e
    const creating=action==='saveImportantDate'&&!dateId
    if(typeof requestId!=='string'||!/^[-\w]{8,100}$/.test(requestId))R.fail('BAD_PARAM','请求标识无效')
    if(!creating&&(!isId(dateId)||!Number.isSafeInteger(expectedVersion)||expectedVersion<1))
      R.fail('BAD_PARAM','缺少有效的日期标识或版本')
    if(creating&&expectedVersion!==undefined)R.fail('BAD_PARAM','新建日期无需提供版本')
    const fields=action==='saveImportantDate'?fieldsOf(e.fields):null
    const fingerprint=hash(JSON.stringify({action,dateId:dateId||null,expectedVersion:expectedVersion??null,fields}))
    const rid=hash(`date:${familyId}:${actor}:${requestId}`)
    const resultOf = record => {
      if(record.payloadHash!==fingerprint)R.fail('IDEMPOTENCY_CONFLICT','请勿修改待确认请求')
      return record.result
    }
    const prior=await read(db,REQUESTS,rid)
    if(prior){await context(familyId,actor);return resultOf(prior)}
    if(!creating) {
      const current=await one(db,familyId,dateId)
      if(!canEdit(current,outerMember))R.fail('NO_PERMISSION','仅记录人或家庭管理员可操作')
      if(current.version!==expectedVersion)R.fail('VERSION_CONFLICT','日期已经更新，请先核对最新版')
    }
    if(fields) {
      await checkText(fields.title,actor)
      if(fields.note)await checkText(fields.note,actor)
    }
    const tx=await db.startTransaction()
    try{
      const {family,member}=await context(familyId,actor,tx)
      const duplicate=await read(tx,REQUESTS,rid)
      if(duplicate){
        const result=resultOf(duplicate)
        await tx.rollback()
        return result
      }
      const previous=creating?null:await one(tx,familyId,dateId)
      if(previous){
        if(!canEdit(previous,member))R.fail('NO_PERMISSION','仅记录人或家庭管理员可操作')
        if(previous.version!==expectedVersion)R.fail('VERSION_CONFLICT','日期已经更新，请先核对最新版')
      }
      const time=now()
      const deleted=action==='deleteImportantDate'
      const id=previous?previous._id:hash('create-date:'+rid).slice(0,32)
      const {_id,...base}=previous||{familyId,createdBy:actor,createdAt:time,deletedAt:null}
      const data={...base,...fields,updatedAt:time,updatedBy:actor,version:(previous?.version||0)+1}
      if(deleted)data.deletedAt=time
      await tx.collection(TABLE).doc(id).set({data})
      // Use the existing family transaction's conflict point for membership changes and dissolution.
      await tx.collection('co_family').doc(familyId).update({data:{mutationVersion:(family.mutationVersion||0)+1}})
      const item={...data,_id:id}
      const result=deleted?{id,deleted:true}:{item:display(item,today()),permissions:access(item,member),today:today()}
      await tx.collection(REQUESTS).doc(rid).set({data:{
        familyId,actorOpenid:actor,requestId,payloadHash:fingerprint,result,createdAt:time,
      }})
      await tx.commit()
      return result
    }catch(error){
      try{await tx.rollback()}catch(_){}
      throw error
    }
  }

  return async function importantDates(e,actor,authorizedMember) {
    const {familyId,action}=e
    const member=authorizedMember||(await context(familyId,actor)).member
    const base=today()
    if(action==='saveImportantDate'||action==='deleteImportantDate')return mutate(e,actor,member)
    if(action==='getImportantDate'){
      const item=await one(db,familyId,e.dateId)
      const latest=await context(familyId,actor)
      return {item:display(item,base),permissions:access(item,latest.member),today:base}
    }
    if(action==='listImportantDates'){
      if(e.cursor&&!isId(e.cursor))R.fail('BAD_PARAM','分页标识无效')
      const limit=Number.isInteger(e.limit)?Math.min(Math.max(e.limit,1),50):20
      const rows=await batch(familyId,e.cursor,limit+1)
      await context(familyId,actor)
      const result=rows.slice(0,limit)
      return {items:result.map(row=>display(row,base)),today:base,nextCursor:rows.length>limit?result.at(-1)._id:null}
    }
    if(action==='listImportantDateOccurrences') {
      const from=validDate(e.from),to=validDate(e.to)
      const span=daysBetween(from,to)
      if(span<0||span>=42)R.fail('BAD_PARAM','请查询连续 42 日以内的重要日期')
      let cursor=''
      const items=[]
      for(;;){
        const rows=await batch(familyId,cursor,50)
        for(const row of rows){
          const date=nextDate(row,from)
          if(date&&date>=from&&date<=to)
            items.push({id:row._id,title:row.title,kind:row.kind,date,leadDays:row.leadDays,days:daysBetween(base,date)})
        }
        if(rows.length<50)break
        cursor=rows.at(-1)._id
      }
      await context(familyId,actor)
      return {items:items.sort(compare),today:base}
    }
    R.fail('BAD_PARAM','未知的重要日期操作')
  }
}
