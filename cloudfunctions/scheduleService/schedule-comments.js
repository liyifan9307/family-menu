const actions = ['listScheduleComments', 'createScheduleComment', 'updateScheduleComment', 'deleteScheduleComment']

function scheduleComments({ db, R, read, context, hash, checkText }) {
  const table = 'co_schedule_comment'
  const canDelete = (member, row) => row.authorOpenid === member.openid || member.role === 'admin'
  function project(row, member) {
    return {
      id: row._id, parentId: row.parentId, authorName: row.authorNameSnapshot,
      body: row.isDeleted ? '' : row.body,
      createdAt: row.createdAt, editedAt: row.editedAt, deletedAt: row.deletedAt,
      deletedByName: row.isDeleted ? row.deletedByNameSnapshot : '',
      version: row.version, replyCount: row.replyCount || 0,
      canEdit: !row.isDeleted && row.authorOpenid === member.openid,
      canDelete: !row.isDeleted && canDelete(member, row),
    }
  }
  async function requireSchedule(store, event) {
    const row = await read(store, 'co_schedule', event.scheduleId)
    if (!row || row.familyId !== event.familyId || row.deletedAt) R.fail('NOT_FOUND', '这条事项已不存在，留言无法查看')
    return row
  }
  async function findComment(store, event, id) {
    const row = id && await read(store, table, id)
    return row && row.familyId === event.familyId && row.scheduleId === event.scheduleId ? row : null
  }
  function cursor(value) {
    if (!value) return null
    if (!Number.isSafeInteger(value.createdAt) || value.createdAt < 0 || typeof value.id !== 'string' || !value.id || value.id.length > 128) {
      R.fail('BAD_PARAM', '留言分页位置无效')
    }
    return value
  }
  async function list(event, openid, member) {
    const schedule = await requireSchedule(db, event)
    const after = cursor(event.cursor)
    const history = event.history === true
    const where = { familyId: event.familyId, scheduleId: event.scheduleId }
    let parent = null
    if (history) {
      where.isDeleted = true
      if (member.role !== 'admin') where.authorOpenid = openid
    } else {
      if (event.parentId) {
        parent = await findComment(db, event, event.parentId)
        if (!parent || parent.parentId || !parent.listed) R.fail('PARENT_DELETED', '这组留言已不存在，请返回列表')
      }
      where.parentId = parent?._id || null
      where.listed = true
    }
    const batch = (filter, size) => db.collection(table).where(filter).orderBy('createdAt', 'asc').orderBy('_id', 'asc').limit(size).get()
    let rows = []
    if (after) {
      const tied = await batch({ ...where, createdAt: after.createdAt, _id: db.command.gt(after.id) }, 21)
      rows = tied.data
      if (rows.length < 21) rows.push(...(await batch({ ...where, createdAt: db.command.gt(after.createdAt) }, 21 - rows.length)).data)
    } else rows = (await batch(where, 21)).data
    const visible = rows.slice(0, 20)
    // Recheck immediately before returning any content, especially after a paginated read.
    const ids = visible.map(row => row._id)
    const currentRows = ids.length ? (await db.collection(table).where({
      familyId: event.familyId, scheduleId: event.scheduleId, _id: db.command.in(ids),
    }).limit(ids.length).get()).data : []
    const currentById = new Map(currentRows.map(row => [row._id, row]))
    const currentParent = parent && await findComment(db, event, parent._id)
    const { member: latestMember } = await context(event.familyId, openid)
    const latestSchedule = await requireSchedule(db, event)
    if (history && latestMember.role !== 'admin' && member.role === 'admin') R.fail('NO_PERMISSION', '权限已变化，请重新打开删除记录')
    if (parent && !currentParent?.listed) R.fail('PARENT_DELETED', '这组留言已不存在，请返回列表')
    const last = visible.at(-1)
    return {
      schedule: { id: schedule._id, title: latestSchedule.title, date: latestSchedule.date },
      items: ids.map(id => currentById.get(id)).filter(row => row && (history ? row.isDeleted : row.listed)).map(row => project(row, latestMember)),
      parent: currentParent ? project(currentParent, latestMember) : null,
      visibleCount: latestSchedule.commentCount || 0,
      nextCursor: rows.length > 20 && last ? { id: last._id, createdAt: last.createdAt } : null,
    }
  }
  async function mutate(event, openid) {
    if (typeof event.requestId !== 'string' || !/^[-\w]{8,100}$/.test(event.requestId)) R.fail('BAD_PARAM', '请求标识无效')
    const creating = event.action === 'createScheduleComment'
    const deleting = event.action === 'deleteScheduleComment'
    const body = !deleting && typeof event.body === 'string' ? event.body.trim() : ''
    if (!deleting && (Array.from(body).length < 1 || Array.from(body).length > 300)) R.fail('BAD_PARAM', '请填写 1～300 字的留言')
    if (!creating && (typeof event.commentId !== 'string' || !Number.isSafeInteger(event.expectedVersion))) R.fail('BAD_PARAM', '缺少留言或版本')
    const payload = {
      action: event.action, scheduleId: event.scheduleId, commentId: event.commentId || null,
      parentId: event.parentId || null, expectedVersion: event.expectedVersion ?? null, body,
    }
    const fingerprint = hash(JSON.stringify(payload))
    const requestKey = hash(event.familyId + ':' + openid + ':' + event.requestId)
    const tx = await db.startTransaction()
    try {
      const { family, member } = await context(event.familyId, openid, tx)
      const schedule = await requireSchedule(tx, event)
      const prior = await read(tx, 'co_schedule_request', requestKey)
      if (prior) {
        if (prior.payloadHash !== fingerprint) R.fail('IDEMPOTENCY_CONFLICT', '请勿修改待确认请求')
        const row = await findComment(tx, event, prior.result.commentId)
        await tx.rollback()
        return { item: row && project(row, member), visibleCount: schedule.commentCount || 0, replayed: true }
      }
      const now = Date.now()
      const count = schedule.commentCount || 0
      let row = creating ? null : await findComment(tx, event, event.commentId)
      if (!creating) {
        if (!row || row.isDeleted) R.fail('NOT_FOUND', '这条留言已删除，请重新加载')
        if (deleting ? !canDelete(member, row) : row.authorOpenid !== openid) R.fail('NO_PERMISSION', '你没有这条留言的操作权限')
        if (row.version !== event.expectedVersion) R.fail('VERSION_CONFLICT', '留言已有更新，请核对新版后再提交')
      }
      const parentId = creating ? event.parentId || null : row.parentId
      const parent = parentId ? await findComment(tx, event, parentId) : null
      if (parentId && (!parent || parent.parentId || (creating && parent.isDeleted))) R.fail('PARENT_DELETED', '正在回复的留言已删除，请返回列表或改为新留言')
      if (!deleting) await checkText(body, openid)
      if (creating) {
        row = {
          familyId: event.familyId, scheduleId: event.scheduleId, parentId, authorOpenid: openid,
          authorNameSnapshot: member.nickName || '家人', body, createdAt: now, updatedAt: now,
          editedAt: null, version: 1, isDeleted: false, deletedAt: null, listed: true, replyCount: 0,
        }
        const { _id } = await tx.collection(table).add({ data: row })
        row = { ...row, _id }
      } else {
        const data = deleting
          ? { body: '', isDeleted: true, deletedAt: now, deletedBy: openid, deletedByNameSnapshot: member.nickName || '家人',
              listed: !row.parentId && row.replyCount > 0 }
          : { body, editedAt: now }
        Object.assign(data, { version: row.version + 1, updatedAt: now })
        await tx.collection(table).doc(row._id).update({ data })
        row = { ...row, ...data }
      }
      if (parent && (creating || deleting)) {
        const replyCount = Math.max(0, (parent.replyCount || 0) + (creating ? 1 : -1))
        await tx.collection(table).doc(parent._id).update({ data: { replyCount, listed: !parent.isDeleted || replyCount > 0 } })
      }
      const visibleCount = Math.max(0, count + (creating ? 1 : deleting ? -1 : 0))
      if (creating || deleting) await tx.collection('co_schedule').doc(schedule._id).update({ data: { commentCount: visibleCount } })
      // Share the transaction conflict point with schedule deletion and membership changes.
      await tx.collection('co_family').doc(event.familyId).update({ data: { mutationVersion: (family.mutationVersion || 0) + 1 } })
      // The receipt never stores comment bodies. Replays read the current, possibly deleted item.
      await tx.collection('co_schedule_request').doc(requestKey).set({ data: {
        familyId: event.familyId, actorOpenid: openid, requestId: event.requestId, payloadHash: fingerprint,
        result: { commentId: row._id }, createdAt: now,
      } })
      await tx.commit()
      return { item: project(row, member), visibleCount }
    } catch (error) {
      try { await tx.rollback() } catch (_) {}
      throw error
    }
  }
  return async (event, openid, member) => {
    if (typeof event.scheduleId !== 'string' || !event.scheduleId || event.scheduleId.length > 128) R.fail('BAD_PARAM', '缺少事项')
    if (event.parentId != null && (typeof event.parentId !== 'string' || event.parentId.length > 128)) R.fail('BAD_PARAM', '回复目标无效')
    if (!actions.includes(event.action)) R.fail('BAD_PARAM', '留言操作无效')
    return event.action === 'listScheduleComments' ? list(event, openid, member) : mutate(event, openid)
  }
}

module.exports = scheduleComments
module.exports.actions = actions
