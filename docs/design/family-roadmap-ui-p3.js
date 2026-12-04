/* 路线图 P3 新增功能。本地预览以 2026-12-03 09:41（北京）为演示时钟。 */
const roadmapP3Additions = (() => {
  const today = '2026-12-03'
  const now = today + 'T09:41'
  const viewer = '爸爸'
  const members = ['爸爸', '妈妈', '爷爷']
  const options = {
    required: { required: true },
    name: { required: true, max: 30 },
    note: { max: 200 },
  }
  const assets = [
    { id: 'AS-key', title: '备用钥匙', location: '玄关鞋柜上层的木盒', note: '蓝色钥匙扣，开小区侧门。', author: '爸爸', loans: [] },
    { id: 'AS-tent', title: '四人露营帐篷', location: '阳台储物柜下层', note: '外袋内有地钉 8 枚。', author: '爸爸', loans: [
      { id: 'LN1', borrower: '爷爷', start: '2026-12-01', due: '2026-12-06', returned: '', note: '周末露营用。' },
      { id: 'LN0', borrower: '妈妈', start: '2026-10-03', due: '2026-10-08', returned: '2026-10-08', note: '露营结束后已晒干。' },
    ] },
    { id: 'AS-pump', title: '自行车打气筒', location: '阳台工具箱侧面', note: '', author: '妈妈', loans: [] },
  ]
  const appliances = [
    { id: 'AP-water', title: '厨房净水器', model: '清泉 Q600', purchased: '2025-12-18', warranty: '2026-12-18', contact: '品牌售后 · 400-000-1200', note: '水槽下方，关角阀后再更换滤芯。', author: '爸爸', archived: false, records: [
      { id: 'MT1', title: '更换前置滤芯', on: '2026-06-18', next: '2026-12-18', note: '冲洗 10 分钟后使用。' },
    ] },
    { id: 'AP-washer', title: '阳台洗衣机', model: '清洁 W9', purchased: '2023-06-01', warranty: '2026-06-01', contact: '小区维修服务台', note: '', author: '妈妈', archived: false, records: [] },
    { id: 'AP-old', title: '次卧旧风扇', model: '', purchased: '', warranty: '', contact: '', note: '已更换，保留清洁记录。', author: '爸爸', archived: true, records: [] },
  ]
  const polls = [
    { id: 'VP-active', title: '周末去哪儿？', detail: '选一个周六上午全家都想去的地方。', end: '2026-12-06T20:00', author: '爸爸', closed: false, choices: [
      { id: 'park', text: '去滨河公园野餐' }, { id: 'museum', text: '去科技馆看展' }, { id: 'library', text: '去图书馆看绘本' },
    ], votes: { 妈妈: 'park', 爷爷: 'museum' } },
    { id: 'VP-closed', title: '元旦家庭活动选哪项？', detail: '选定后请发起人安排时间。', end: '2026-12-02T20:00', author: '爸爸', closed: true, choices: [
      { id: 'walk', text: '全家去植物园散步' }, { id: 'games', text: '在家玩桌游' },
    ], votes: { 爸爸: 'walk', 妈妈: 'walk', 爷爷: 'games' } },
    { id: 'VP-tie', title: '亲子活动选哪天？', detail: '确定适合多数家人的日子。', end: '2026-12-02T19:00', author: '爸爸', closed: true, choices: [
      { id: 'sat', text: '周六上午做手工' }, { id: 'sun', text: '周日上午做手工' },
    ], votes: { 妈妈: 'sat', 爷爷: 'sun' } },
    { id: 'VP-mine', title: '给爷爷的生日活动', detail: '妈妈发起，家人可以投票。', end: '2026-12-09T12:00', author: '妈妈', closed: false, choices: [
      { id: 'tea', text: '一起去喝早茶' }, { id: 'picnic', text: '去湖边野餐' },
    ], votes: {} },
  ]
  let assetId = 'AS-key'
  let applianceId = 'AP-water'
  let pollId = ''
  let assetQuery = ''
  let assetFilter = '全部'
  let applianceFilter = '使用中'
  let pollFilter = '全部'
  let optionCount = 2

  const missing = (title, action) => empty(title, action, '返回列表')
  const badge = (label, style = '') => `<span class="badge ${style}">${e(label)}</span>`
  const value = (key, fallback = '') => String(draft[key] ?? fallback).trim()
  const canEdit = record => record?.author === viewer
  const asset = () => assets.find(x => x.id === assetId)
  const appliance = () => appliances.find(x => x.id === applianceId)
  const poll = (fallback = 'VP-active') => polls.find(x => x.id === (pollId || fallback))
  const activeLoan = record => record?.loans.find(x => !x.returned)
  const available = (record, label) => {
    if (!record) throw Error(label + '已不存在，请返回列表')
    if (!canEdit(record)) throw Error('没有编辑权限，请返回详情')
    return record
  }
  const validDate = input => /^\d{4}-\d{2}-\d{2}$/.test(input) && Number.isFinite(Date.parse(input)) &&
    new Date(input + 'T00:00:00Z').toISOString().slice(0, 10) === input
  const dateCheck = (input, title) => {
    if (!validDate(input)) throw Error('请填写有效的' + title)
  }
  const checkLength = (input, label, max) => {
    if ([...input].length > max) throw Error(label + '最多' + max + '字')
  }
  const open = (key, patch = {}) => {
    modalSnapshot = { ...draft }
    draft = { ...draft, ...patch }
    modal = key
  }
  const route = (page, status) => {
    go(page)
    if (status) message = status
  }
  const header = (title, detail) => `<section class="hero"><strong>${e(title)}</strong><p>${e(detail)}</p></section>`
  const note = content => content ? pair('备注', content) : ''

  function loanStatus(record) {
    const current = activeLoan(record)
    if (!current) return '在家'
    return current.due && current.due < today ? '借出 · 已逾期' : '借出中'
  }
  function assetList() {
    const records = assets.filter(x => (!assetQuery || (x.title + ' ' + x.location).toLowerCase().includes(assetQuery.toLowerCase())) &&
      (assetFilter === '全部' || (assetFilter === '在家' ? !activeLoan(x) : !!activeLoan(x))))
    return input('assetQuery', '搜索物品或位置', assetQuery, 'search', { max: 60 }) +
      select('assetFilter', '借还状态', assetFilter, ['全部', '在家', '借出中']) +
      btn('查询', 'asset-filter') + btn('添加物品', 'asset-new', true) +
      (records.map(x => card(x.title, badge(loanStatus(x), activeLoan(x) ? 'amber' : '') + pair('常放位置', x.location) +
        (activeLoan(x) ? pair('借用人', activeLoan(x).borrower) : '') + btn('查看物品', 'asset-view:' + x.id))).join('') ||
        empty('当前条件下没有物品', 'asset-clear', '清除筛选'))
  }
  function assetDetail() {
    const record = asset()
    if (!record) return missing('还没有选择物品', 'goto:0')
    const loan = activeLoan(record)
    return card(record.title, badge(loanStatus(record), loan ? 'amber' : '') + pair('常放位置', record.location) + note(record.note)) +
      (loan ? card('当前借出', pair('借用人', loan.borrower) + pair('借出日期', loan.start) +
        pair('预计归还', loan.due || '未约定') + note(loan.note) +
        (canEdit(record) ? btn('登记归还', 'open:asset-return', true) : '')) :
        canEdit(record) ? btn('登记借出', 'open:asset-loan', true) : '') +
      (canEdit(record) ? btn('编辑物品', 'asset-edit') : hint('创建人或家庭管理员可以编辑和登记借还。')) +
      btn('查看借还记录', 'goto:3')
  }
  function assetForm() {
    const record = asset()
    if (assetId && !canEdit(record)) return missing('当前无法编辑这个物品', 'goto:0')
    return input('assetTitle', '物品名称', record?.title, 'text', options.name) +
      input('assetLocation', '常放位置', record?.location, 'text', { max: 80, required: true }) +
      input('assetNote', '备注', record?.note, 'textarea', options.note) + btn('保存物品', 'asset-save', true) +
      btn('取消编辑', 'open:asset-discard')
  }
  function assetHistory() {
    const record = asset()
    if (!record) return missing('物品已不存在', 'goto:0')
    return header(record.title, '借还记录') + (record.loans.map(x => card(x.borrower, badge(x.returned ? '已归还' : '借出中', x.returned ? '' : 'amber') +
      pair('借出日期', x.start) + pair('预计归还', x.due || '未约定') + pair('实际归还', x.returned || '尚未归还') +
      note(x.note))).join('') || empty('暂时没有借还记录')) + btn('返回物品详情', 'goto:1')
  }
  const assetDialogs = {
    'asset-loan': {
      title: '登记借出', confirm: '确认借出', action: 'asset-loan-save',
      prepare: () => { assetId = 'AS-key' },
      body: () => pair('物品', asset()?.title || '物品已不存在') +
        input('borrower', '借用人', '', 'text', { max: 24, required: true }) +
        input('loanStart', '借出日期', today, 'date', options.required) +
        input('loanDue', '预计归还日期', '', 'date') +
        input('loanNote', '借出备注', '', 'textarea', options.note),
    },
    'asset-return': {
      title: '登记归还', confirm: '确认归还', action: 'asset-return-save',
      prepare: () => { assetId = 'AS-tent' },
      body: () => pair('物品', asset()?.title || '物品已不存在') +
        pair('借用人', activeLoan(asset())?.borrower || '这条借出记录已结束') +
        input('returnOn', '实际归还日期', today, 'date', options.required) + hint('确认后物品将显示为在家，仍可查看原借还记录。'),
    },
    'asset-discard': {
      title: '放弃物品草稿？', confirm: '放弃修改', action: 'asset-discard-save',
      body: () => hint('之前保存过的物品信息会保留。'),
    },
  }
  function assetAct(action, arg) {
    switch (action) {
      case 'asset-filter':
        assetQuery = value('assetQuery', assetQuery)
        assetFilter = value('assetFilter', assetFilter)
        route(0)
        return
      case 'asset-clear':
        assetQuery = ''
        assetFilter = '全部'
        route(0)
        return
      case 'asset-view':
        assetId = arg
        route(1)
        return
      case 'asset-new':
        assetId = ''
        route(2)
        return
      case 'asset-edit':
        available(asset(), '物品')
        route(2)
        return
      case 'asset-save': {
        const old = assetId ? available(asset(), '物品') : null
        const values = { title: value('assetTitle', old?.title), location: value('assetLocation', old?.location), note: value('assetNote', old?.note) }
        required(values.title, '物品名称', 30)
        required(values.location, '常放位置', 80)
        checkLength(values.note, '备注', 200)
        if (old) Object.assign(old, values)
        else {
          assetId = uid('AS')
          assets.unshift({ ...values, id: assetId, author: viewer, loans: [] })
        }
        route(1, '物品已保存')
        return
      }
      case 'asset-loan-save': {
        const record = available(asset(), '物品')
        if (activeLoan(record)) throw Error('物品已有借出记录，请先确认归还')
        const borrower = value('borrower')
        const start = value('loanStart', today)
        const due = value('loanDue')
        const loanNote = value('loanNote')
        required(borrower, '借用人', 24)
        dateCheck(start, '借出日期')
        if (start > today) throw Error('借出日期不能晚于今天')
        if (due) {
          dateCheck(due, '预计归还日期')
          if (due < start) throw Error('预计归还日期不能早于借出日期')
        }
        checkLength(loanNote, '借出备注', 200)
        record.loans.unshift({ id: uid('LN'), borrower, start, due, returned: '', note: loanNote })
        route(1, '已登记借出给' + borrower)
        return
      }
      case 'asset-return-save': {
        const record = available(asset(), '物品')
        const loan = activeLoan(record)
        if (!loan) throw Error('借出已结束，请查看最新记录')
        const returned = value('returnOn', today)
        dateCheck(returned, '实际归还日期')
        if (returned < loan.start || returned > today) throw Error('实际归还日期须在借出日期至今天之间')
        loan.returned = returned
        route(3, '已登记归还')
        return
      }
      case 'asset-discard-save':
        route(assetId ? 1 : 0)
        return
      case 'asset-stale':
        assetId = assets.find(x => activeLoan(x))?.id || 'AS-tent'
        route(1, '已读取该物品最近的借还状态')
        return
      case 'asset-read-only':
        assetId = 'AS-pump'
        route(1, '已切换到仅可查看的物品')
        return
      default:
        throw Error('此操作无法完成，请返回物品列表')
    }
  }

  function latestMaintenance(record) {
    return [...record.records].sort((a, b) => b.on.localeCompare(a.on))[0]
  }
  function warrantyStatus(record) {
    if (!record.warranty) return '未设置保修'
    if (record.warranty < today) return '已过保'
    if (record.warranty <= datePlus(today, 30)) return '30 天内到期'
    return '保修中'
  }
  function applianceList() {
    const records = appliances.filter(x => applianceFilter === '已归档' ? x.archived : !x.archived)
    return select('applianceFilter', '档案范围', applianceFilter, ['使用中', '已归档']) +
      btn('切换', 'appliance-filter') + btn('添加家电', 'appliance-new', true) +
      (records.map(x => card(x.title, badge(x.archived ? '已归档' : warrantyStatus(x), warrantyStatus(x) === '30 天内到期' ? 'amber' : '') +
        pair('保修截止', x.warranty || '未填写') + pair('下次保养', latestMaintenance(x)?.next || '未设置') +
        btn('查看档案', 'appliance-view:' + x.id))).join('') || empty('这个范围没有家电档案', 'appliance-reset', '查看使用中家电'))
  }
  function applianceDetail() {
    const record = appliance()
    if (!record) return missing('还没有选择家电', 'goto:0')
    const latest = latestMaintenance(record)
    return card(record.title, badge(record.archived ? '已归档' : warrantyStatus(record)) + pair('品牌／型号', record.model || '未填写') +
      pair('购买日期', record.purchased || '未填写') + pair('保修截止', record.warranty || '未填写') +
      pair('维修联系人', record.contact || '未填写') + note(record.note)) +
      card('保养计划', pair('上次保养', latest ? latest.on + ' · ' + latest.title : '暂无记录') +
        pair('下次保养', latest?.next || '未设置') +
        (record.archived ? hint('归档家电保留历史，暂停到期提示。') :
          latest?.next && latest.next < today ? notice('已过下次保养日期') : '')) +
      (canEdit(record) ? record.archived ? btn('恢复档案', 'open:appliance-restore', true) :
        btn('记录保养', 'open:maintenance', true) + btn('编辑家电', 'appliance-edit') + btn('归档家电', 'open:appliance-archive') :
        hint('创建人或家庭管理员可以维护档案。')) +
      btn('查看保养历史', 'goto:3')
  }
  function applianceForm() {
    const record = appliance()
    if (applianceId && (!canEdit(record) || record?.archived)) return missing('当前无法编辑这份档案', 'goto:0')
    return input('applianceTitle', '家电名称', record?.title, 'text', options.name) +
      input('applianceModel', '品牌或型号', record?.model, 'text', { max: 60 }) +
      input('appliancePurchased', '购买日期', record?.purchased, 'date') +
      input('applianceWarranty', '保修截止日', record?.warranty, 'date') +
      input('applianceContact', '维修联系人或电话', record?.contact, 'text', { max: 80 }) +
      input('applianceNote', '备注', record?.note, 'textarea', options.note) +
      btn('保存档案', 'appliance-save', true) + btn('取消编辑', 'open:appliance-discard')
  }
  function applianceHistory() {
    const record = appliance()
    if (!record) return missing('家电档案已不存在', 'goto:0')
    return header(record.title, '保养历史') + ([...record.records].sort((a, b) => b.on.localeCompare(a.on)).map(x =>
      card(x.title, pair('完成日期', x.on) + pair('下次保养', x.next || '未设置') + note(x.note))).join('') ||
      empty('还没有保养记录')) + btn('返回家电详情', 'goto:1') +
      (canEdit(record) && !record.archived ? btn('记录保养', 'open:maintenance', true) : '')
  }
  const applianceDialogs = {
    maintenance: {
      title: '记录一次保养', confirm: '保存记录', action: 'maintenance-save',
      prepare: () => { applianceId = 'AP-water' },
      body: () => pair('家电', appliance()?.title || '档案已不存在') +
        input('maintenanceTitle', '保养项目', '', 'text', options.name) +
        input('maintenanceOn', '完成日期', today, 'date', options.required) +
        input('maintenanceNext', '下次保养日期', '', 'date') +
        input('maintenanceNote', '处理说明', '', 'textarea', options.note) + hint('最近一次记录的下次日期显示在档案。'),
    },
    'appliance-archive': {
      title: '归档这台家电？', confirm: '确认归档', action: 'appliance-archive-save',
      prepare: () => { applianceId = 'AP-water' },
      body: () => pair('家电', appliance()?.title || '档案已不存在') + hint('归档后暂停到期提示，仍可在已归档档案里查看和恢复。'),
    },
    'appliance-restore': {
      title: '恢复使用中的家电？', confirm: '确认恢复', action: 'appliance-restore-save',
      prepare: () => { applianceId = 'AP-old' },
      body: () => pair('家电', appliance()?.title || '档案已不存在') + hint('恢复后重新计算保修和保养日期。'),
    },
    'appliance-discard': {
      title: '放弃家电草稿？', confirm: '放弃修改', action: 'appliance-discard-save',
      body: () => hint('之前保存过的档案不会受影响。'),
    },
  }
  function applianceAct(action, arg) {
    switch (action) {
      case 'appliance-filter':
        applianceFilter = value('applianceFilter', applianceFilter)
        route(0)
        return
      case 'appliance-reset':
        applianceFilter = '使用中'
        route(0)
        return
      case 'appliance-view':
        applianceId = arg
        route(1)
        return
      case 'appliance-new':
        applianceId = ''
        route(2)
        return
      case 'appliance-edit':
        if (available(appliance(), '家电档案').archived) throw Error('请先恢复已归档的档案')
        route(2)
        return
      case 'appliance-save': {
        const old = applianceId ? available(appliance(), '家电档案') : null
        if (old?.archived) throw Error('档案已归档，请返回详情后恢复')
        const values = {
          title: value('applianceTitle', old?.title), model: value('applianceModel', old?.model),
          purchased: value('appliancePurchased', old?.purchased), warranty: value('applianceWarranty', old?.warranty),
          contact: value('applianceContact', old?.contact), note: value('applianceNote', old?.note),
        }
        required(values.title, '家电名称', 30)
        checkLength(values.model, '品牌或型号', 60)
        checkLength(values.contact, '维修联系人或电话', 80)
        checkLength(values.note, '备注', 200)
        if (values.purchased) {
          dateCheck(values.purchased, '购买日期')
          if (values.purchased > today) throw Error('购买日期不能晚于今天')
        }
        if (values.warranty) {
          dateCheck(values.warranty, '保修截止日')
          if (values.purchased && values.warranty < values.purchased) throw Error('保修截止日不能早于购买日期')
        }
        if (old) Object.assign(old, values)
        else {
          applianceId = uid('AP')
          appliances.unshift({ ...values, id: applianceId, author: viewer, archived: false, records: [] })
        }
        route(1, '家电档案已保存')
        return
      }
      case 'maintenance-save': {
        const record = available(appliance(), '家电档案')
        if (record.archived) throw Error('此档案已归档，恢复后才能新增保养记录')
        const title = value('maintenanceTitle')
        const on = value('maintenanceOn', today)
        const next = value('maintenanceNext')
        const maintenanceNote = value('maintenanceNote')
        required(title, '保养项目', 30)
        dateCheck(on, '完成日期')
        if (on > today || (record.purchased && on < record.purchased)) throw Error('完成日期须在购买日期至今天之间')
        if (next) {
          dateCheck(next, '下次保养日期')
          if (next <= on) throw Error('下次保养日期须晚于完成日期')
        }
        checkLength(maintenanceNote, '处理说明', 200)
        record.records.unshift({ id: uid('MT'), title, on, next, note: maintenanceNote })
        route(3, '保养记录已保存')
        return
      }
      case 'appliance-archive-save':
      case 'appliance-restore-save': {
        const record = available(appliance(), '家电档案')
        const archive = action === 'appliance-archive-save'
        if (record.archived === archive) throw Error('档案状态已有变化，请重新查看')
        record.archived = archive
        applianceFilter = archive ? '已归档' : '使用中'
        route(1, archive ? '已归档，保养历史仍可查看' : '已恢复，日期提示已更新')
        return
      }
      case 'appliance-discard-save':
        route(applianceId ? 1 : 0)
        return
      case 'appliance-check-dates':
        if (!applianceId || canEdit(appliance()) && !appliance().archived) {
          if (pageIndex !== 2) go(2)
        } else route(0)
        message = '请核对购买日期和保修截止日'
        return
      case 'appliance-archived':
        applianceId = 'AP-old'
        route(1, '已打开归档档案，可恢复后继续维护')
        return
      default:
        throw Error('此操作无法完成，请返回家电档案')
    }
  }

  const isClosed = record => record.closed || record.end <= now
  function liveTallies(record) {
    return record.choices.map(x => ({ ...x, count: Object.values(record.votes).filter(id => id === x.id).length }))
  }
  function winners(record) {
    const counts = liveTallies(record)
    const high = Math.max(0, ...counts.map(x => x.count))
    return high ? counts.filter(x => x.count === high) : []
  }
  function outcome(record) {
    const leading = winners(record)
    return leading.length === 1 ? leading[0] : leading.find(x => x.id === record.decided)
  }
  const endLabel = record => record.end.replace('T', ' ') + '（北京）'
  function pollList() {
    const entries = polls.filter(x => pollFilter === '全部' || (pollFilter === '已结束') === isClosed(x))
    return select('pollFilter', '查看投票', pollFilter, ['全部', '进行中', '已结束']) +
      btn('切换', 'poll-filter') + btn('发起投票', 'poll-new', true) +
      (entries.map(x => card(x.title, badge(isClosed(x) ? '已结束' : '进行中', isClosed(x) ? '' : 'amber') +
        pair('发起人', x.author) + pair('截止时间', endLabel(x)) + pair('参与', Object.keys(x.votes).length + ' 位家人') +
        btn(isClosed(x) ? '查看结果' : '打开投票', 'poll-view:' + x.id))).join('') ||
        empty('这个范围没有投票', 'poll-all', '查看全部投票'))
  }
  function pollForm() {
    return input('pollTitle', '投票主题', '', 'text', { max: 30, required: true }) +
      input('pollDetail', '说明', '', 'textarea', options.note) +
      input('pollDeadline', '截止时间（北京）', '2026-12-06T20:00', 'datetime-local', options.required) +
      Array.from({ length: optionCount }, (_, i) => input('pollOption' + i, '选项 ' + (i + 1), '', 'text', { max: 24, required: true })).join('') +
      btn('增加选项', 'poll-option-add', false, optionCount >= 6) + btn('移除最后一项', 'poll-option-remove', false, optionCount <= 2) +
      btn('发布投票', 'open:poll-publish', true) + btn('取消编辑', 'open:poll-discard')
  }
  function pollDetail() {
    const record = poll()
    if (!record) return missing('投票已不存在', 'goto:0')
    const selected = draft.pollChoice || record.votes[viewer]
    return header(record.title, isClosed(record) ? '投票已结束' : '每人一票，截止前可修改') +
      card('投票说明', hint(record.detail || '发起人没有填写补充说明。') + pair('截止时间', endLabel(record)) +
        pair('已参与', Object.keys(record.votes).length + ' 位家人') +
        pair('我的投票', record.choices.find(x => x.id === record.votes[viewer])?.text || '尚未投票')) +
      (isClosed(record) ? btn('查看结果', 'poll-results', true) : record.choices.map(choice =>
        card(choice.text, btn(selected === choice.id ? '当前选择' : '选择这项', 'poll-choice:' + choice.id, selected === choice.id))).join('') +
        btn(record.votes[viewer] ? '更新我的投票' : '提交我的投票', 'open:poll-cast', true, !selected) +
        (canEdit(record) ? btn('提前结束投票', 'open:poll-close') : ''))
  }
  function pollResults() {
    const record = poll('VP-closed')
    if (!record) return missing('投票结果已不存在', 'goto:0')
    if (!isClosed(record)) return empty('投票进行中，结束后可查看票数', 'goto:2', '返回投票')
    const total = Object.keys(record.votes).length
    const chosen = outcome(record)
    const leading = winners(record)
    const task = model.tasks.find(x => x.id === record.linkedTaskId)
    return header(record.title, '共 ' + total + ' 位家人参与') +
      liveTallies(record).map(choice => card(choice.text, pair('票数', choice.count + ' 票') +
        `<progress aria-label="${e(choice.text)}票数" max="${Math.max(1, total)}" value="${choice.count}"></progress>`)).join('') +
      (!leading.length ? notice('无人投票，尚无可排入日历的结果。') :
        !chosen ? notice('最高票并列。发起人可从并列选项中确定最终安排。') +
          (canEdit(record) ? btn('确认并列结果', 'open:poll-decide', true) : '') :
          card('确定结果', hint(chosen.text)) +
          (task ? card('已排入日历', pair('事项', task.title) + pair('日期', task.date) + pair('负责人', task.owner) + btn('查看关联事项', 'poll-linked-task')) :
            record.linkedTaskId ? notice('这次结果已生成过安排。') :
            canEdit(record) ? btn('生成安排', 'poll-convert', true) : hint('发起人或家庭管理员可以生成安排。'))) +
      btn('返回投票列表', 'goto:0')
  }
  function pollConvert() {
    const record = poll('VP-closed')
    const choice = record && isClosed(record) && outcome(record)
    if (!choice || !canEdit(record) || record.linkedTaskId) return empty('当前结果无法再次生成安排', 'goto:3', '返回投票结果')
    return card('投票结果', hint(choice.text)) +
      input('pollTaskTitle', '事项名称', choice.text, 'text', options.name) +
      input('pollTaskDate', '安排日期', '2027-01-01', 'date', options.required) +
      input('pollTaskStart', '开始时间（选填）', '10:00', 'time') +
      input('pollTaskPlace', '地点（选填）', '', 'text', { max: 50 }) +
      select('pollTaskOwner', '负责人', '未分配', [...members, '未分配']) +
      btn('生成并排入日历', 'open:poll-schedule', true) + btn('返回结果', 'open:poll-convert-discard')
  }
  const pollDialogs = {
    'poll-publish': {
      title: '发布给家庭成员？', confirm: '确认发布', action: 'poll-publish-save',
      body: () => pair('投票主题', value('pollTitle') || '待填写') +
        pair('选项', Array.from({ length: optionCount }, (_, i) => value('pollOption' + i)).filter(Boolean).join('、') || '待填写') +
        pair('截止时间', value('pollDeadline', '2026-12-06T20:00').replace('T', ' ')) +
        hint('发布后主题、选项和截止时间固定。'),
    },
    'poll-cast': {
      title: '确认提交选择？', confirm: '确认投票', action: 'poll-cast-save',
      prepare: () => { pollId = 'VP-active'; if (!draft.pollChoice) draft.pollChoice = 'park' },
      body: () => pair('投票主题', poll()?.title || '投票已不存在') +
        pair('我的选择', poll()?.choices.find(x => x.id === (draft.pollChoice || poll().votes[viewer]))?.text || '请先选择一项') +
        hint('截止前可以修改选择，每人只计一票。'),
    },
    'poll-close': {
      title: '提前结束这场投票？', confirm: '结束并查看结果', action: 'poll-close-save',
      prepare: () => { pollId = 'VP-active' },
      body: () => pair('投票主题', poll()?.title || '投票已不存在') +
        pair('目前参与', Object.keys(poll()?.votes || {}).length + ' 人') + hint('确认后立即封票，之后无法改票。'),
    },
    'poll-decide': {
      title: '确定并列结果', confirm: '采用这个选项', action: 'poll-decide-save',
      prepare: () => { pollId = 'VP-tie' },
      body: () => {
        const record = poll('VP-tie')
        const names = record ? winners(record).map(x => x.text) : []
        return names.length ? select('pollWinningName', '并列选项', names[0], names) +
          hint('选择结果会记录为由发起人确定，各选项原始票数会保留。') : hint('当前没有并列选项。')
      },
    },
    'poll-schedule': {
      title: '确认生成安排？', confirm: '确认生成', action: 'poll-schedule-save',
      prepare: () => { pollId = 'VP-closed' },
      body: () => pair('事项', value('pollTaskTitle', outcome(poll('VP-closed'))?.text) || '待填写') +
        pair('日期', value('pollTaskDate', '2027-01-01') || '待填写') +
        pair('负责人', value('pollTaskOwner', '未分配')) + hint('生成后可在家庭月历里找到这条安排。'),
    },
    'poll-discard': {
      title: '放弃投票草稿？', confirm: '放弃草稿', action: 'poll-discard-save',
      body: () => hint('返回列表后，本次未发布的内容将清空。'),
    },
    'poll-convert-discard': {
      title: '放弃这次安排草稿？', confirm: '返回结果', action: 'poll-convert-discard-save',
      body: () => hint('投票结果会保留，你可以稍后重新填写安排。'),
    },
  }
  function pollAct(action, arg) {
    switch (action) {
      case 'poll-filter':
        pollFilter = value('pollFilter', pollFilter)
        route(0)
        return
      case 'poll-all':
        pollFilter = '全部'
        route(0)
        return
      case 'poll-new':
        pollId = ''
        optionCount = 2
        route(1)
        return
      case 'poll-view': {
        const record = polls.find(x => x.id === arg)
        if (!record) throw Error('找不到这场投票')
        pollId = arg
        route(isClosed(record) ? 3 : 2)
        return
      }
      case 'poll-option-add':
        if (optionCount < 6) optionCount++
        return
      case 'poll-option-remove':
        if (optionCount > 2) {
          optionCount--
          delete draft['pollOption' + optionCount]
        }
        return
      case 'poll-publish-save': {
        const title = value('pollTitle')
        const detail = value('pollDetail')
        const end = value('pollDeadline', '2026-12-06T20:00')
        required(title, '投票主题', 30)
        checkLength(detail, '投票说明', 200)
        const [date, time] = end.split('T')
        dateCheck(date, '截止日期')
        if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time || '') || end <= now) throw Error('截止时间须晚于现在')
        const choices = Array.from({ length: optionCount }, (_, i) => value('pollOption' + i))
        choices.forEach((text, i) => required(text, '选项 ' + (i + 1), 24))
        if (new Set(choices).size !== choices.length) throw Error('选项内容不能重复')
        pollId = uid('VP')
        polls.unshift({ id: pollId, title, detail, end, author: viewer, closed: false, choices: choices.map(text => ({ id: uid('VC'), text })), votes: {} })
        route(2, '已发布，家人可以投票')
        return
      }
      case 'poll-choice':
        if (!poll() || isClosed(poll())) throw Error('投票已结束，请查看结果')
        if (!poll().choices.some(x => x.id === arg)) throw Error('选项已不存在，请刷新')
        draft.pollChoice = arg
        return
      case 'poll-cast-save': {
        const record = poll()
        if (!record || isClosed(record)) throw Error('投票已结束，请查看结果')
        const selected = draft.pollChoice || record.votes[viewer]
        if (!record.choices.some(x => x.id === selected)) throw Error('请选择投票选项')
        const changed = record.votes[viewer] && record.votes[viewer] !== selected
        record.votes[viewer] = selected
        route(2, changed ? '你的投票已更新' : '你的投票已提交')
        return
      }
      case 'poll-close-save': {
        const record = available(poll(), '投票')
        if (isClosed(record)) throw Error('投票已结束，请查看结果')
        record.closed = true
        route(3, '已结束投票，结果已公布')
        return
      }
      case 'poll-results':
        if (!poll() || !isClosed(poll())) throw Error('结果在投票结束后公布')
        if (!pollId) pollId = poll().id
        route(3)
        return
      case 'poll-decide-save': {
        const record = available(poll('VP-tie'), '投票')
        const leading = winners(record)
        if (!isClosed(record) || leading.length < 2 || record.decided || record.linkedTaskId) throw Error('投票结果已更新，请重新查看')
        const match = leading.find(x => x.text === value('pollWinningName', leading[0].text))
        if (!match) throw Error('请选择并列选项')
        record.decided = match.id
        route(3, '已确定结果，原始票数仍保留')
        return
      }
      case 'poll-convert':
        if (!pollId) pollId = poll('VP-closed').id
        route(4)
        return
      case 'poll-linked-task': {
        const taskId = poll('VP-closed')?.linkedTaskId
        const task = model.tasks.find(x => x.id === taskId && !x.deletedAt)
        if (!task) throw Error('这条安排已无法打开')
        model.viewTask = task.id
        current = 3
        phase = 'all'
        route(2)
        return
      }
      case 'poll-schedule-save': {
        const record = available(poll('VP-closed'), '投票')
        if (record.linkedTaskId) {
          route(3, '这次结果已生成过安排')
          return
        }
        const chosen = isClosed(record) && outcome(record)
        if (!chosen) throw Error('请先确定投票结果')
        const title = value('pollTaskTitle', chosen.text)
        const date = value('pollTaskDate', '2027-01-01')
        const start = value('pollTaskStart', '10:00')
        const place = value('pollTaskPlace')
        const owner = value('pollTaskOwner', '未分配')
        required(title, '事项名称', 30)
        dateCheck(date, '安排日期')
        checkLength(place, '地点', 50)
        if (start && !/^([01]\d|2[0-3]):[0-5]\d$/.test(start)) throw Error('请填写有效的开始时间')
        if (![...members, '未分配'].includes(owner)) throw Error('负责人已离开家庭，请重新选择')
        const task = saveTask({ title, date, start, end: '', place, owner, sourcePollId: record.id })
        record.linkedTaskId = task.id
        route(3, '已生成安排 · ' + task.title)
        return
      }
      case 'poll-discard-save':
        route(0)
        return
      case 'poll-convert-discard-save':
        route(3)
        return
      case 'poll-ended':
        pollId = 'VP-closed'
        route(3, '已打开封票后的结果')
        return
      case 'poll-tie':
        pollId = 'VP-tie'
        route(3)
        return
      default:
        throw Error('此操作无法完成，请返回投票列表')
    }
  }

  return {
    29: {
      phase: 3, name: '物品位置与借还', entry: '我的 → 家庭工具 → 物品位置',
      flow: '搜索物品 → 查看常放位置与当前借用人 → 登记借出 → 确认归还 → 查看流水。',
      rule: '同一物品最多一条未归还记录。创建人或家庭管理员维护，家人可查看。归还保留原借出与实际归还日期。',
      edge: '两人同时登记时重新读取借还状态；归还失败保留填写内容并允许重试。',
      screens: [
        { name: '家庭物品', render: assetList }, { name: '物品详情', render: assetDetail },
        { name: '添加或编辑物品', render: assetForm }, { name: '借还记录', render: assetHistory },
      ],
      dialogs: assetDialogs,
      faults: [
        { title: '物品已被借出', body: '另一位家人刚刚登记了借出。查看这次借出的借用人和日期，再决定是否继续操作。', label: '查看最新借还状态', action: 'asset-stale' },
        { title: '没有权限登记这次借还', body: '家人可以查看物品和借还记录。由物品创建人或家庭管理员登记。', label: '返回物品详情', action: 'asset-read-only' },
      ],
      back() { if (pageIndex === 2) open('asset-discard'); else route(pageIndex === 3 ? 1 : 0) },
      act: assetAct,
    },
    30: {
      phase: 3, name: '家电保修与保养', entry: '我的 → 家庭工具 → 家电档案',
      flow: '添加家电 → 查看保修期限 → 记录保养并设置下次日期 → 查看保养历史 → 归档或恢复。',
      rule: '按北京日期计算保修状态。最近一次保养记录提供下次日期；归档暂停提醒、保留历史。',
      edge: '选填日期允许留空。若购买日期晚于保修截止，保留输入并定位到日期字段。',
      screens: [
        { name: '家电档案', render: applianceList }, { name: '家电详情', render: applianceDetail },
        { name: '添加或编辑家电', render: applianceForm }, { name: '保养历史', render: applianceHistory },
      ],
      dialogs: applianceDialogs,
      faults: [
        { title: '保修截止早于购买日期', body: '保修截止不能早于购买日期，请核对购买凭证后再保存。', label: '返回核对日期', action: 'appliance-check-dates' },
        { title: '这台家电已归档', body: '档案可以查看，恢复到使用中后才能编辑或登记保养。', label: '查看归档档案', action: 'appliance-archived' },
      ],
      back() { if (pageIndex === 2) open('appliance-discard'); else route(pageIndex === 3 ? 1 : 0) },
      act: applianceAct,
    },
    31: {
      phase: 3, name: '家庭投票', entry: '我的 → 家庭工具 → 家庭投票',
      flow: '发起单选投票 → 家人提交或改票 → 截止后查看票数 → 确定并列结果 → 可选转为日历事项。',
      rule: '每位有效成员仅计一票。投票结束后展示票数；并列由有权限者从最高票候选中确定，一场投票最多生成一次安排。',
      edge: '提交时如果已截止则进入结果；无人投票时没有可转换结果。重复生成直接返回原安排信息。',
      screens: [
        { name: '家庭投票', render: pollList }, { name: '发起投票', render: pollForm },
        { name: '参与投票', render: pollDetail }, { name: '投票结果', render: pollResults },
        { name: '把结果排入日历', render: pollConvert },
      ],
      dialogs: pollDialogs,
      faults: [
        { title: '投票已结束，无法改票', body: '提交前已到截止时间。原有选择不变，可以查看已公布结果。', label: '查看投票结果', action: 'poll-ended' },
        { title: '最高票并列', body: '票数保持不变。发起人可在并列选项中确定这次安排。', label: '查看并列选项', action: 'poll-tie' },
      ],
      back() {
        if (pageIndex === 1) open('poll-discard')
        else if (pageIndex === 4) open('poll-convert-discard')
        else route(0)
      },
      act: pollAct,
    },
  }
})()
