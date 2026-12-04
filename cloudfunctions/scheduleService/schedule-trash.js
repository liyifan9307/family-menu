const retention = 30 * 24 * 60 * 60 * 1000

module.exports = ({db,R,read,context,hash,activeMember,decorate,attentionState}) => {
  const mayManage = (row, member) => member.role === 'admin' || row.createdBy === member.openid
  async function getRow(store, familyId, id, member, now) {
    if (typeof id !== 'string' || !id) R.fail('BAD_PARAM','缺少事项编号')
    const row = await read(store,'co_schedule',id)
    if (!row || row.familyId !== familyId || !mayManage(row,member)) R.fail('NOT_FOUND','未找到可恢复的事项')
    if (row.deletedAt === null) R.fail('ALREADY_RESTORED','事项已在日历中')
    if (!Number.isFinite(row.deletedAt) || row.deletedAt <= 0 || now >= row.deletedAt + retention) R.fail('TRASH_EXPIRED','已过 30 天恢复期限')
    return row
  }
  function view(row, owner) {
    return {
      _id:row._id,title:row.title,date:row.date,timeStart:row.timeStart,timeEnd:row.timeEnd,place:row.place,
      status:row.status,ownerName:owner ? owner.nickName || '家人' : row.ownerOpenid ? '原负责人已离开' : '未指定负责人',
      checklist:(row.checklist||[]).map(({name,checked})=>({name,checked})),
    }
  }
  async function preview(row, store, now) {
    const owner = await activeMember(row.familyId,row.ownerOpenid,store)
    const ownerUnavailable = !!row.ownerOpenid && !owner
    const previewToken = hash(JSON.stringify([row._id,row.version,row.deletedAt,row.ownerOpenid,owner?._id||'',owner?.joinedAt||0]))
    return {item:view(row,owner),ownerUnavailable,expectedVersion:row.version,previewToken,expiresAt:row.deletedAt+retention,
      ...attentionState({...row,deletedAt:null,ownerUnavailable},now)}
  }
  return async (event, openid, member) => {
    const {familyId,scheduleId,action} = event
    if (action === 'listScheduleTrash') {
      let where = {familyId,deletedAt:db.command.gt(Date.now()-retention)}
      if (member.role !== 'admin') where.createdBy = openid
      const c = event.cursor
      if (c != null) {
        if (!Number.isFinite(c.at) || typeof c.id !== 'string' || !c.id) R.fail('BAD_PARAM','回收站分页无效')
        where=db.command.and(where,db.command.or([{deletedAt:db.command.lt(c.at)},{deletedAt:c.at,_id:db.command.lt(c.id)}]))
      }
      const {data} = await db.collection('co_schedule').where(where).orderBy('deletedAt','desc').orderBy('_id','desc').limit(21).get()
      await context(familyId,openid)
      const rows=data.slice(0,20)
      const items=await Promise.all(rows.map(async row=>({
        _id:row._id,title:row.title,date:row.date,deletedAt:row.deletedAt,expiresAt:row.deletedAt+retention,
        deletedByName:(await activeMember(familyId,row.deletedBy))?.nickName||'家人',
      })))
      return {items,nextCursor:data.length>20?{at:rows.at(-1).deletedAt,id:rows.at(-1)._id}:null}
    }
    if (action === 'getScheduleRestorePreview') {
      const now=Date.now()
      const result=await preview(await getRow(db,familyId,scheduleId,member,now),db,now)
      await context(familyId,openid)
      return result
    }
    if (typeof event.requestId !== 'string' || !/^[-\w]{8,100}$/.test(event.requestId) ||
        !Number.isInteger(event.expectedVersion) || typeof event.previewToken !== 'string') R.fail('BAD_PARAM','恢复确认信息不完整')
    const id=hash('trash:'+familyId+':'+openid+':'+event.requestId)
    const payloadHash=hash(JSON.stringify([scheduleId,event.expectedVersion,event.previewToken]))
    const tx=await db.startTransaction()
    try {
      const fresh=await context(familyId,openid,tx)
      const prior=await read(tx,'co_schedule_request',id)
      if(prior){
        if(prior.payloadHash!==payloadHash)R.fail('IDEMPOTENCY_CONFLICT','请勿修改待确认请求')
        await tx.rollback()
        return prior.result
      }
      const now=Date.now()
      const row=await getRow(tx,familyId,scheduleId,fresh.member,now)
      if(row.version!==event.expectedVersion)R.fail('VERSION_CONFLICT','事项已更新，请重新核对')
      const current=await preview(row,tx,now)
      if(current.previewToken!==event.previewToken)R.fail('RESTORE_PREVIEW_CHANGED','负责人状态已变化，请重新核对')
      const changes = current.ownerUnavailable ? {
        ownerOpenid:'',ownerConfirmed:false,requiresConfirmation:false,knowledgeVersion:(row.knowledgeVersion||0)+1,
        knowledgeChanges:[{field:'ownerOpenid',before:row.ownerOpenid,after:'',beforeName:'原负责人',afterName:'未指定负责人'}],
        knowledgeUpdatedAt:now,acknowledgements:[],
      } : {}
      const data={...changes,deletedAt:null,deletedBy:null,handoff:null,version:row.version+1,updatedAt:now,updatedBy:openid}
      const restored={...row,...data}
      const result={item:{...view(restored,await activeMember(familyId,restored.ownerOpenid,tx)),version:restored.version},
        ownerUnavailable:current.ownerUnavailable,...attentionState(restored,now)}
      await tx.collection('co_schedule').doc(scheduleId).update({data})
      await tx.collection('co_schedule_event').add({data:{familyId,scheduleId,actorOpenid:openid,action:'restore',fromStatus:row.status,toStatus:row.status,changedFields:Object.keys(changes),createdAt:now,version:restored.version}})
      await tx.collection('co_family').doc(familyId).update({data:{mutationVersion:(fresh.family.mutationVersion||0)+1}})
      await tx.collection('co_schedule_request').doc(id).set({data:{familyId,actorOpenid:openid,requestId:event.requestId,payloadHash,result,createdAt:now}})
      await tx.commit()
      return result
    } catch(error) {
      try { await tx.rollback() } catch (_) {}
      throw error
    }
  }
}
