// 云函数 familyService —— 家庭创建/加入/成员管理（地基核心）
// 安全：openid 只从登录态取；familyId 由前端传但必须经 requireMember 归属校验；入口动作例外
const cloud = require('wx-server-sdk')
const { createHash, randomInt } = require('crypto')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
// throwOnNotFound:false —— doc.get() 找不到记录时不抛异常（事务文档建议），由代码显式判断
const db = cloud.database({ throwOnNotFound: false })
const _ = db.command

const FAMILY = 'co_family'
const MEMBER = 'co_member'

// 固定雾感五色板（对齐 UI 稿 V3.6 / 需求基准 V3.8 / 技术设计 v2.1 §2.2）——系统按加入顺序分配，无分配界面
const COLORS = ['#6b90b8', '#c48494', '#d0a15e', '#7a9e7e', '#9a86a8']
const EMOJIS = ['🧑', '👩', '👨', '🧒', '👵']
const FAMILY_RENAME_INTERVAL_MS = 30 * 24 * 60 * 60 * 1000
const INVITE_TTL_MS = 30 * 24 * 60 * 60 * 1000 // 邀请码 30 天有效（自用够长）

function memberView(m) {
  const idx = Math.max(0, COLORS.indexOf(m.color))
  return {
    _id: m._id,
    familyId: m.familyId,
    openid: m.openid,
    role: m.role,
    color: m.color,
    avatarEmoji: EMOJIS[idx % EMOJIS.length],
    avatarUrl: m.avatarUrl || null,   // V3.8：真头像 fileID，未设置为空由前端 emoji 兜底
    nickName: m.nickName || null,     // V3.9：主动填写的昵称，未设置为空由前端兜底"家人"
    name: m.nickName || '家人',       // 兼容旧字段：前端 name 直接用真昵称
    status: m.status,
  }
}

// 家庭和成员名称都用于资料展示。只接受微信明确返回的通过结论。
async function checkText(content, openid, field) {
  let response
  try {
    response = await cloud.openapi.security.msgSecCheck({ openid, scene: 1, version: 2, content })
  } catch (error) {
    response = { errCode: error && (error.errCode || error.errcode) }
  }
  const code = response && (response.errCode ?? response.errcode)
  const suggest = response && response.result && response.result.suggest
  if (Number(code) === 87014 || ((code == null || code === 0) && ['review', 'risky'].includes(suggest))) {
    throw Object.assign(new Error(field + '未通过内容检查，请修改后重试'), { code: 'TEXT_RISK' })
  }
  if ((code != null && code !== 0) || suggest !== 'pass') {
    throw Object.assign(new Error('内容检查暂不可用，请稍后重试'), { code: 'CONTENT_CHECK_UNAVAILABLE' })
  }
}

function genInviteCode(previous) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' // 去掉易混淆的 0/O/1/I
  let code
  do {
    code = Array.from({ length: 6 }, () => chars[randomInt(chars.length)]).join('')
  } while (code === previous)
  return code
}

function nextInvite(previous) {
  return {
    inviteCode: genInviteCode(previous),
    inviteExpireAt: new Date(Date.now() + INVITE_TTL_MS),
  }
}

// 取该家庭最少使用的固定色（新成员分配）
async function pickColor(familyId) {
  const used = await db.collection(MEMBER).where({ familyId, status: 'active' }).field({ color: true }).get()
  const counts = {}
  ;(used.data || []).forEach(m => { counts[m.color] = (counts[m.color] || 0) + 1 })
  let best = COLORS[0]
  let bestN = Infinity
  COLORS.forEach(c => {
    const n = counts[c] || 0
    if (n < bestN) { bestN = n; best = c }
  })
  return best
}

// 归属校验（核心·双参数）：必须 active 成员，否则拒绝
async function requireMember(openid, familyId) {
  if (!openid || !familyId) throw Object.assign(new Error('身份或家庭参数缺失'), { code: 'BAD_PARAM' })
  const res = await db.collection(MEMBER).where({ openid, familyId, status: 'active' }).get()
  if (!res.data || res.data.length === 0) {
    throw Object.assign(new Error('你不属于这个家庭'), { code: 'NOT_MEMBER' })
  }
  const family = await db.collection(FAMILY).doc(familyId).get()
  if (!family.data) throw Object.assign(new Error('家庭不存在'), {code:'FAMILY_NOT_FOUND'})
  if (family.data.status === 'dissolving') throw Object.assign(new Error('家庭正在解散'), {code:'FAMILY_DISSOLVING'})
  return res.data[0]
}

// 入口动作例外：createFamily / joinFamily 此刻无家庭上下文，不调 requireMember
async function createFamily(openid, name, requestId) {
  const nameStr = typeof name === 'string' ? name.trim() : ''
  if (!nameStr) throw Object.assign(new Error('请填写家庭名称'), { code: 'NAME_REQUIRED' })
  if (nameStr.length > 20) throw Object.assign(new Error('家庭名称不超过 20 字'), { code: 'NAME_TOO_LONG' })
  if (requestId !== undefined && (typeof requestId !== 'string' || !/^[-\w]{8,100}$/.test(requestId))) {
    throw Object.assign(new Error('创建请求标识无效'), { code: 'BAD_PARAM' })
  }
  await checkText(nameStr, openid, '家庭名称')

  // 同一用户重试同一请求时命中同一个家庭文档，旧客户端仍可省略请求标识。
  const requestedId = requestId && createHash('sha256')
    .update(JSON.stringify([openid, requestId]))
    .digest('hex').slice(0, 32)
  const transaction = await db.startTransaction()
  try {
    let familyId = requestedId
    if (familyId) {
      const existing = (await transaction.collection(FAMILY).doc(familyId).get()).data
      if (existing) {
        if (existing.ownerOpenid !== openid || existing.name !== nameStr || existing.status === 'dissolving') {
          throw Object.assign(new Error('创建请求已用于其他家庭或该家庭正在解散'), { code: 'CREATE_REQUEST_CONFLICT' })
        }
        await transaction.rollback()
        return {
          familyId, familyName: existing.name, inviteCode: existing.inviteCode,
          member: memberView({ familyId, openid, role: 'admin', color: COLORS[0], status: 'active' }),
        }
      }
    }

    const now = new Date()
    const invite = nextInvite()
    const family = { name: nameStr, ownerOpenid: openid, ...invite, createdAt: now }
    if (familyId) {
      await transaction.collection(FAMILY).doc(familyId).set({ data: family })
    } else {
      familyId = (await transaction.collection(FAMILY).add({ data: family }))._id
    }
    const member = { familyId, openid, role: 'admin', color: COLORS[0], status: 'active', joinedAt: now }
    const { _id } = await transaction.collection(MEMBER).add({ data: member })
    await transaction.commit()
    return { familyId, familyName: nameStr, inviteCode: invite.inviteCode, member: memberView({ ...member, _id }) }
  } catch (error) {
    try { await transaction.rollback() } catch (_) { /* 保留原始错误 */ }
    throw error
  }
}

async function joinFamily(openid, inviteCode) {
  const code = typeof inviteCode === 'string' ? inviteCode.trim().toUpperCase() : ''
  if (!code) throw Object.assign(new Error('请输入邀请码'), { code: 'CODE_REQUIRED' })
  const famRes = await db.collection(FAMILY).where({
    inviteCode: code,
    inviteExpireAt: _.gt(new Date()),
  }).get()
  if (!famRes.data || famRes.data.length === 0) {
    throw Object.assign(new Error('邀请码无效或已过期'), { code: 'CODE_INVALID' })
  }
  const familyId = famRes.data[0]._id

  // 同一家庭重复加入拒绝（复合唯一索引 (openid,familyId) 也兜底）
  const dup = await db.collection(MEMBER).where({ openid, familyId, status: 'active' }).get()
  if (dup.data && dup.data.length > 0) {
    throw Object.assign(new Error('你已在该家庭中'), { code: 'ALREADY_JOINED' })
  }
  // 曾被移除 → 复用原记录重新激活，颜色重新分配
  const removed = await db.collection(MEMBER).where({ openid, familyId, status: 'removed' }).get()
  const color = await pickColor(familyId)
  let memberId, familyName
  const transaction = await db.startTransaction()
  try {
    const f = (await transaction.collection(FAMILY).doc(familyId).get()).data
    if (!f || f.status === 'dissolving') throw Object.assign(new Error('家庭已失效'), {code:'FAMILY_NOT_FOUND'})
    // 请求进入事务之前，邀请码可能已被刷新、移除成员时换掉或过期。
    if (f.inviteCode !== code || !(new Date(f.inviteExpireAt).getTime() > Date.now())) {
      throw Object.assign(new Error('邀请码无效或已过期'), { code: 'CODE_INVALID' })
    }
    familyName = f.name
    if (removed.data && removed.data.length) {
      memberId = removed.data[0]._id
      const old = (await transaction.collection(MEMBER).doc(memberId).get()).data
      if (old.status === 'active') throw Object.assign(new Error('已加入家庭'), {code:'ALREADY_JOINED'})
      await transaction.collection(MEMBER).doc(memberId).update({data:{status:'active',role:'member',color,joinedAt:new Date()}})
    } else {
      const r = await transaction.collection(MEMBER).add({data:{familyId,openid,role:'member',color,status:'active',joinedAt:new Date()}})
      memberId = r._id
    }
    await transaction.collection(FAMILY).doc(familyId).update({data:{mutationVersion:(f.mutationVersion||0)+1}})
    await transaction.commit()
  } catch(e) { try { await transaction.rollback() } catch(_) {} throw e }

  return {
    familyId, familyName,
    member: memberView({
      _id: memberId, familyId, openid, role: 'member', color, status: 'active',
    }),
  }
}

async function getFamilies(openid) {
  const res = await db.collection(MEMBER).where({ openid, status: 'active' }).get()
  const members = res.data || []
  if (members.length === 0) return { families: [] }
  const ids = members.map(m => m.familyId)
  const famRes = await db.collection(FAMILY).where({ _id: _.in(ids) }).get()
  const famMap = {}
  ;(famRes.data || []).forEach(f => { famMap[f._id] = f })
  const families = members.filter(m => famMap[m.familyId] && famMap[m.familyId].status !== 'dissolving').map(m => ({
    familyId: m.familyId,
    name: famMap[m.familyId].name,
    role: m.role,
    color: m.color,
  }))
  return { families }
}

function nextFamilyRenameAt(family) {
  return family.lastRenamedAt ? new Date(family.lastRenamedAt).getTime() + FAMILY_RENAME_INTERVAL_MS : 0
}

async function getFamily(openid, familyId) {
  await requireMember(openid, familyId)
  let fam
  try {
    fam = await db.collection(FAMILY).doc(familyId).get()
  } catch (e) {
    throw Object.assign(new Error('家庭信息不存在，请切换或重新加入'), { code: 'FAMILY_NOT_FOUND' })
  }
  // throwOnNotFound:false 时找不到记录返回空 data，不抛异常，需显式判断
  if (!fam || !fam.data) {
    throw Object.assign(new Error('家庭信息不存在，请切换或重新加入'), { code: 'FAMILY_NOT_FOUND' })
  }
  const members = await listMembers(openid, familyId)
  return {
    family: {
      familyId: fam.data._id,
      name: fam.data.name,
      ownerOpenid: fam.data.ownerOpenid,
      inviteCode: fam.data.inviteCode,
      inviteExpireAt: fam.data.inviteExpireAt,
      nextRenameAt: nextFamilyRenameAt(fam.data),
    },
    members: members.members,
  }
}

async function listMembers(openid, familyId) {
  await requireMember(openid, familyId)
  const res = await db.collection(MEMBER).where({ familyId, status: 'active' }).get()
  return { members: (res.data || []).map(memberView) }
}

async function removeMember(openid, familyId, targetOpenid) {
  const me = await requireMember(openid, familyId)
  if (me.role !== 'admin') {
    throw Object.assign(new Error('只有管理员可以移除成员'), { code: 'NO_PERMISSION' })
  }
  if (!targetOpenid || targetOpenid === openid) {
    throw Object.assign(new Error('不能移除自己'), { code: 'REMOVE_SELF' })
  }
  // 目标必须同家庭（防越权跨家庭移除）
  const target = await db.collection(MEMBER).where({
    familyId, openid: targetOpenid, status: 'active',
  }).get()
  if (!target.data || target.data.length === 0) {
    throw Object.assign(new Error('该成员不在此家庭'), { code: 'TARGET_NOT_FOUND' })
  }
  const tx = await db.startTransaction()
  try {
    const family = (await tx.collection(FAMILY).doc(familyId).get()).data
    const actor = (await tx.collection(MEMBER).doc(me._id).get()).data
    if (!family || family.status === 'dissolving' || !actor || actor.status !== 'active' || actor.role !== 'admin') throw Object.assign(new Error('无权移除成员'), {code:'NO_PERMISSION'})
    const targetId = target.data[0]._id
    const currentTarget = (await tx.collection(MEMBER).doc(targetId).get()).data
    if (!currentTarget || currentTarget.status !== 'active') {
      throw Object.assign(new Error('该成员不在此家庭'), { code: 'TARGET_NOT_FOUND' })
    }
    await tx.collection(MEMBER).doc(targetId).update({ data: { status: 'removed' } })
    // 同一事务内撤销旧分享和邀请码，避免中途失败留下可用的旧入口。
    await tx.collection(FAMILY).doc(familyId).update({ data: {
      ...nextInvite(family.inviteCode),
      shareEpoch: (family.shareEpoch || 0) + 1,
      mutationVersion: (family.mutationVersion || 0) + 1,
    } })
    await tx.commit()
  } catch(e) { try { await tx.rollback() } catch(_) {} throw e }

  return { ok: true }
}

// 改名和移交都锁定同一个家庭文档，避免旧管理员在移交后继续提交设置。
async function updateFamilySettings(openid, familyId, applyChange, beforeTransaction) {
  const member = await requireMember(openid, familyId)
  if (member.role !== 'admin') throw Object.assign(new Error('仅当前管理员可操作'), { code: 'NO_PERMISSION' })
  if (beforeTransaction) await beforeTransaction()
  const tx = await db.startTransaction()
  try {
    const familyDoc = tx.collection(FAMILY).doc(familyId)
    const adminDoc = tx.collection(MEMBER).doc(member._id)
    const family = (await familyDoc.get()).data
    const admin = (await adminDoc.get()).data
    if (!family || family.status === 'dissolving' || family.ownerOpenid !== openid ||
        !admin || admin.role !== 'admin' || admin.status !== 'active') {
      throw Object.assign(new Error('仅当前管理员可操作'), { code: 'NO_PERMISSION' })
    }
    const changes = await applyChange(tx, adminDoc, family)
    if (changes) {
      await familyDoc.update({ data: { ...changes, mutationVersion: (family.mutationVersion || 0) + 1 } })
    }
    await tx.commit()
    return { ok: true }
  } catch (error) {
    try { await tx.rollback() } catch (_) { /* 保留原始错误 */ }
    throw error
  }
}

async function renameFamily(openid, familyId, value) {
  const name = typeof value === 'string' ? value.trim() : ''
  if (!name || name.length > 20) throw Object.assign(new Error('家庭名称须为 1 到 20 个字'), { code: 'BAD_NAME' })
  return updateFamilySettings(openid, familyId, (_tx, _adminDoc, family) => {
    if (name === family.name) return null
    const now = Date.now()
    const next = nextFamilyRenameAt(family)
    if (now < next) {
      const available = new Date(next + 8 * 3600000).toISOString().slice(0, 16).replace('T', ' ')
      throw Object.assign(new Error('每 30 天可改名一次，下次可修改时间为 ' + available + '（北京时间）'), { code: 'RENAME_COOLDOWN' })
    }
    return { name, lastRenamedAt: new Date(now) }
  }, () => checkText(name, openid, '家庭名称'))
}

async function transferAdmin(openid, familyId, memberId) {
  return updateFamilySettings(openid, familyId, async (tx, adminDoc) => {
    if (typeof memberId !== 'string' || !memberId) throw Object.assign(new Error('请选择接任成员'), { code: 'BAD_PARAM' })
    const targetDoc = tx.collection(MEMBER).doc(memberId)
    const target = (await targetDoc.get()).data
    if (!target || target.familyId !== familyId || target.openid === openid ||
        target.status !== 'active' || target.role !== 'member') {
      throw Object.assign(new Error('请选择本家庭的其他有效成员'), { code: 'INVALID_TARGET' })
    }
    // 两人的角色和家庭所有者一起提交，解散权限也随之移交。
    await adminDoc.update({ data: { role: 'member' } })
    await targetDoc.update({ data: { role: 'admin' } })
    return { ownerOpenid: target.openid }
  })
}

async function refreshInvite(openid, familyId) {
  const me = await requireMember(openid, familyId)
  if (me.role !== 'admin') {
    throw Object.assign(new Error('只有管理员可以刷新邀请码'), { code: 'NO_PERMISSION' })
  }
  const tx = await db.startTransaction()
  try {
    const family = (await tx.collection(FAMILY).doc(familyId).get()).data
    const actor = (await tx.collection(MEMBER).doc(me._id).get()).data
    if (!family || family.status === 'dissolving' || !actor || actor.role !== 'admin' || actor.status !== 'active') {
      throw Object.assign(new Error('无权刷新邀请码'), { code: 'NO_PERMISSION' })
    }
    const invite = nextInvite(family.inviteCode)
    await tx.collection(FAMILY).doc(familyId).update({ data: {
      ...invite, mutationVersion: (family.mutationVersion || 0) + 1,
    } })
    await tx.commit()
    return { inviteCode: invite.inviteCode, expireAt: invite.inviteExpireAt }
  } catch (error) {
    try { await tx.rollback() } catch (_) { /* 保留原始错误 */ }
    throw error
  }
}

// V3.8：更新真头像 —— 按 openid 更新该用户全部家庭记录（跨家庭共用）
// 安全：openid 从登录态取、不接收前端传；fileID 由前端 wx.cloud.uploadFile 换取，这里只校验格式
// 归属：本动作只改自己的头像，不涉及他人，无需 requireMember；但必须已有至少一个 active 归属才允许写入
async function updateAvatar(openid, fileID) {
  if (typeof fileID !== 'string' || fileID.indexOf('cloud://') !== 0) {
    throw Object.assign(new Error('头像文件地址无效'), { code: 'BAD_FILEID' })
  }
  // 归属校验：uploadAvatar 生成的 cloudPath 为 avatars/<openid>-<ts>.png
  // fileID 必须含本人的 openid 段，防止传他人的 fileID 改自己的头像
  if (fileID.indexOf('avatars/' + openid + '-') === -1) {
    throw Object.assign(new Error('头像文件不属于当前用户'), { code: 'FILEID_OWNER_MISMATCH' })
  }
  const owned = await db.collection(MEMBER).where({ openid, status: 'active' }).get()
  if (!owned.data || owned.data.length === 0) {
    throw Object.assign(new Error('你还没有加入任何家庭'), { code: 'NO_FAMILY' })
  }
  // 收集旧头像 fileID（去重），更新成功后删除，避免云存储长期堆积垃圾
  const oldFiles = []
  ;(owned.data || []).forEach(m => {
    if (m.avatarUrl && m.avatarUrl !== fileID && oldFiles.indexOf(m.avatarUrl) === -1) {
      oldFiles.push(m.avatarUrl)
    }
  })
  // 批量更新该 openid 的全部记录（含 removed 的历史记录，重新加入时头像仍在）
  const r = await db.collection(MEMBER).where({ openid }).update({
    data: { avatarUrl: fileID },
  })
  // 删除旧文件失败不影响主流程（头像已落库）
  if (oldFiles.length > 0) {
    try {
      await cloud.deleteFile({ fileList: oldFiles })
    } catch (e) {
      console.warn('[familyService] 旧头像清理失败:', e && e.message)
    }
  }
  return { ok: true, updated: (r.stats && r.stats.updated) || owned.data.length }
}

// V3.9：更新昵称 —— 与头像一致，按 openid 更新该用户全部家庭记录（跨家庭共用）
// 使用登录态 openid，昵称通过微信检查后才更新。
async function updateProfile(openid, nickName) {
  const name = typeof nickName === 'string' ? nickName.trim() : ''
  if (!name) throw Object.assign(new Error('请输入昵称'), { code: 'NICKNAME_REQUIRED' })
  if (name.length > 20) throw Object.assign(new Error('昵称不超过 20 字'), { code: 'NICKNAME_TOO_LONG' })
  const owned = await db.collection(MEMBER).where({ openid, status: 'active' }).get()
  if (!owned.data || owned.data.length === 0) {
    throw Object.assign(new Error('你还没有加入任何家庭'), { code: 'NO_FAMILY' })
  }
  await checkText(name, openid, '昵称')
  // 批量更新该 openid 的全部记录（含 removed 历史记录，重新加入时昵称仍在）
  const r = await db.collection(MEMBER).where({ openid }).update({
    data: { nickName: name },
  })
  return { ok: true, updated: (r.stats && r.stats.updated) || owned.data.length, nickName: name }
}

// 解散家庭：仅剩管理员本人时可以关闭。关闭后分批清理，定时任务负责续跑。
async function cleanupFamily(familyId) {
  const tables = ['co_family_date','co_schedule_comment','co_schedule','co_schedule_event','co_schedule_share','co_schedule_notify','co_schedule_request']
  for (const table of tables) {
    const rows = await db.collection(table).where({familyId}).limit(50).get()
    for (const row of rows.data) await db.collection(table).doc(row._id).remove()
    if (rows.data.length === 50) return {ok:false,processing:true,familyId}
  }
  const rows = await db.collection(MEMBER).where({familyId}).limit(50).get()
  for (const row of rows.data) await db.collection(MEMBER).doc(row._id).remove()
  if (rows.data.length === 50) return {ok:false,processing:true,familyId}
  await db.collection(FAMILY).doc(familyId).remove()
  return {ok:true,familyId}
}

async function continueFamilyCleanup(familyId) {
  try {
    return await cleanupFamily(familyId)
  } catch (error) {
    // 家庭已关闭，即使这批失败，也可以由下一轮定时任务继续清理。
    console.warn('[familyService] 家庭清理将在下一轮重试', familyId, error && error.code)
    return { ok: false, processing: true, familyId }
  }
}

async function dissolveFamily(openid, familyId) {
  const tx = await db.startTransaction()
  try {
    const family = (await tx.collection(FAMILY).doc(familyId).get()).data
    if (!family || family.ownerOpenid !== openid) throw Object.assign(new Error('无权解散家庭'), {code:'NO_PERMISSION'})
    if (family.status !== 'dissolving') {
      const active = await db.collection(MEMBER).where({familyId,status:'active'}).limit(2).get()
      if (active.data.some(m=>m.openid!==openid)) throw Object.assign(new Error('请先移除其他成员'), {code:'OTHER_MEMBERS_EXIST'})
      if (!active.data.some(m=>m.openid===openid&&m.role==='admin')) throw Object.assign(new Error('无权解散家庭'), {code:'NO_PERMISSION'})
      // 先关闭家庭访问，再分批清理数据，避免清理期间继续写入日程。
      await tx.collection(FAMILY).doc(familyId).update({data:{status:'dissolving',shareEpoch:(family.shareEpoch||0)+1,mutationVersion:(family.mutationVersion||0)+1}})
    }
    await tx.commit()
  } catch(e) { try { await tx.rollback() } catch(_) {} throw e }
  return continueFamilyCleanup(familyId)
}

exports.main = async (event = {}) => {
  const { action } = event
  const openid = cloud.getWXContext().OPENID
  if (!openid && event.Type === 'Timer' && event.TriggerName === 'familyCleanup') {
    const rows = await db.collection(FAMILY).where({status:'dissolving'}).limit(5).get()
    for (const row of rows.data) await continueFamilyCleanup(row._id)
    return {ok:true}
  }
  if (!openid) return { error: { code: 'NO_OPENID', message: '无法识别身份' } }
  try {
    switch (action) {
      case 'createFamily': return await createFamily(openid, event.name, event.requestId)
      case 'joinFamily': return await joinFamily(openid, event.inviteCode)
      case 'getFamilies': return await getFamilies(openid)
      case 'getFamily': return await getFamily(openid, event.familyId)
      case 'listMembers': return await listMembers(openid, event.familyId)
      case 'removeMember': return await removeMember(openid, event.familyId, event.targetOpenid)
      case 'renameFamily': return await renameFamily(openid, event.familyId, event.name)
      case 'transferAdmin': return await transferAdmin(openid, event.familyId, event.memberId)
      case 'refreshInvite': return await refreshInvite(openid, event.familyId)
      case 'updateAvatar': return await updateAvatar(openid, event.fileID)
      case 'updateProfile': return await updateProfile(openid, event.nickName)
      case 'dissolveFamily': return await dissolveFamily(openid, event.familyId)
      default: throw Object.assign(new Error('未知操作: ' + action), { code: 'BAD_ACTION' })
    }
  } catch (err) {
    console.error('[familyService] ' + action + ' error', err)
    return { error: { code: err.code || 'SERVER_ERROR', message: err.message || '操作失败' } }
  }
}
