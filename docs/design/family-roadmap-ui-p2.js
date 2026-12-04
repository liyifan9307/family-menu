/* P2 家庭忙闲与显示偏好使用独立的本地业务状态。 */
const roadmapP2Additions = (() => {
  const own = '爸爸'
  const members = ['爸爸', '妈妈', '爷爷']
  const referenceDay = '2026-12-04'
  const availability = {
    revision: 1,
    rows: [
      { id: 'busy-1', member: own, date: referenceDay, start: '16:00', end: '17:15', reason: '和客户开会', version: 1 },
      { id: 'busy-2', member: '妈妈', date: '2026-12-05', start: '08:00', end: '11:30', version: 1 },
      { id: 'busy-3', member: '爷爷', date: '2026-12-06', start: '13:00', end: '16:00', reason: '', version: 1 },
    ],
    filter: { member: '全部家人', from: referenceDay, to: '2026-12-10' },
    selected: 'busy-1',
    editVersion: 1,
    proposal: null,
    task: { id: 'F27-S1', title: '带小宝去游泳课', place: '体育馆东门', date: referenceDay, start: '16:30', end: '17:30', owner: '未指定', version: 1 },
    savedVersion: null,
  }
  const standard = '标准模式'
  const simple = '长辈简洁模式'
  const preferenceKey = 'family-roadmap.F28.display.dad'
  function storedMode() {
    try { return localStorage.getItem(preferenceKey) === simple ? simple : standard }
    catch { return standard }
  }
  const display = {
    mode: storedMode(), selection: null, detailFrom: 1, selected: 'large-1', showOther: false,
    todaysTasks: [
      { id: 'large-1', title: '接小宝放学', time: '16:30', place: '学校东门', owner: '爸爸', status: '待处理' },
      { id: 'large-2', title: '带小宝去游泳课', time: '18:00', place: '体育馆东门', owner: '妈妈', status: '待处理' },
    ],
  }
  const selectedSlot = () => availability.rows.find(row => row.id === availability.selected)
  const editSlot = () => selectedSlot() || { date: referenceDay, start: '', end: '', reason: '' }
  const overlap = (a, b) => a.date === b.date && a.start < b.end && b.start < a.end
  const ownerReason = row => row.member === own && row.reason ? pair('私密备注', row.reason) : ''
  const slotCard = (row, extra = '') => card(row.member + ' · 忙时',
    pair('日期', row.date) + pair('时段', row.start + '–' + row.end) + extra)
  const badge = label => '<span class="badge">' + e(label) + '</span>'
  function readSlot() {
    const prior = editSlot()
    return {
      date: draft.busyDate ?? prior.date,
      start: draft.busyStart ?? prior.start,
      end: draft.busyEnd ?? prior.end,
      reason: (draft.busyReason ?? prior.reason).trim(),
    }
  }
  function validDate(value) {
    const parsed = Date.parse(value + 'T00:00:00Z')
    return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(parsed)
      && new Date(parsed).toISOString().slice(0, 10) === value
  }
  function validSlot(slot) {
    if (!validDate(slot.date)) throw Error('请选择有效日期')
    if (![slot.start, slot.end].every(time => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time))) throw Error('请选择开始和结束时间')
    if (slot.start >= slot.end) throw Error('结束时间须晚于开始时间，跨天请分开登记')
  }
  function filteredSlots() {
    const { member, from, to } = availability.filter
    return availability.rows.filter(row => (member === '全部家人' || member === row.member)
      && row.date >= from && row.date <= to)
      .sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start) || a.id.localeCompare(b.id))
  }
  function availabilityList() {
    const { member, from, to } = availability.filter
    const rows = filteredSlots()
    return btn('登记我的忙时', 'a27-new', true)
      + card('查看家人忙闲',
        select('busyMemberFilter', '成员', member, ['全部家人', ...members])
        + input('busyFrom', '起始日期', from, 'date', { required: true })
        + input('busyTo', '截止日期', to, 'date', { required: true })
        + btn('应用筛选', 'a27-filter') + btn('清除筛选', 'a27-clear-filter'))
      + (rows.length ? rows.map(row => slotCard(row, btn('查看忙时', 'a27-view:' + row.id))).join('')
        : empty('这个范围没有登记忙时', 'a27-clear-filter', '清除筛选'))
      + hint('没有登记只表示暂无记录。')
      + btn('核对游泳接送指派', 'a27-assignment')
  }
  function availabilityForm() {
    const row = editSlot()
    if (row.member && row.member !== own) return empty('只能修改自己的登记', 'a27-list', '返回忙闲列表')
    return card(row.id ? '编辑我的忙时' : '登记我的忙时',
      pair('成员', own)
      + input('busyDate', '日期', row.date, 'date', { required: true })
      + input('busyStart', '开始时间', row.start, 'time', { required: true })
      + input('busyEnd', '结束时间', row.end, 'time', { required: true })
      + input('busyReason', '私密备注', row.reason, 'textarea', { max: 100 })
      + hint('私密备注只向你本人显示。'))
      + btn('保存忙时', 'a27-save', true) + btn('取消', 'a27-abandon')
  }
  function availabilityDetail() {
    const row = selectedSlot()
    if (!row) return empty('这条忙时已不存在', 'a27-list', '返回忙闲列表')
    const editable = row.member === own
    return slotCard(row, ownerReason(row)
      + (editable ? btn('编辑', 'a27-edit', true) + btn('删除', 'a27-delete-open') : hint('该时段由' + row.member + '登记。')))
      + btn('返回忙闲列表', 'a27-list')
  }
  function taskSummary(task) {
    return card(task.title, pair('日程', task.date + ' ' + task.start + '–' + task.end)
      + pair('地点', task.place) + pair('当前负责人', task.owner))
  }
  function assignmentForm() {
    const { task } = availability
    return taskSummary(task)
      + select('assignAvailabilityMember', '选择负责人', task.owner === '未指定' ? own : task.owner, members)
      + hint('选择家人后核对该事项时段。')
      + btn('检查忙时并指派', 'a27-check', true)
      + btn('返回忙闲列表', 'a27-list')
  }
  function assignmentResult() {
    const { task, savedVersion } = availability
    if (!savedVersion) return empty('尚未指派负责人', 'a27-assignment', '去核对负责人')
    return notice('已将安排指派给' + task.owner)
      + taskSummary(task) + btn('修改负责人', 'a27-assignment') + btn('返回忙闲列表', 'a27-list')
  }
  function startEdit(id) {
    availability.selected = id
    availability.editVersion = selectedSlot()?.version ?? null
    go(1)
  }
  function openP2Dialog(key) {
    modalSnapshot = { ...draft }
    modal = key
  }
  function createAvailability() {
    const current = selectedSlot()
    if (current && current.member !== own) throw Error('只能登记或修改自己的忙时')
    if (availability.selected && (!current || current.version !== availability.editVersion)) {
      throw Error('登记已经更新，请核对最新时段后重试')
    }
    const values = readSlot()
    validSlot(values)
    if (values.date < referenceDay && (!current || ['date', 'start', 'end'].some(key => current[key] !== values[key]))) {
      throw Error('过去的时段只可修改备注或删除')
    }
    if ([...values.reason].length > 100) throw Error('私密备注最多100字')
    if (availability.rows.some(row => row.id !== current?.id && row.member === own && overlap(row, values))) {
      throw Error('这个时段与自己另一条登记重叠，请核对开始和结束时间')
    }
    const record = { ...values, id: current?.id ?? uid('BUSY'), member: own, version: (current?.version ?? 0) + 1 }
    if (current) availability.rows.splice(availability.rows.indexOf(current), 1, record)
    else availability.rows.push(record)
    availability.revision++
    availability.selected = record.id
    availability.editVersion = record.version
    go(2)
    message = '已保存我的忙时'
  }
  function checkAssignment() {
    const { task } = availability
    const member = draft.assignAvailabilityMember ?? (task.owner === '未指定' ? own : task.owner)
    if (!members.includes(member)) throw Error('这位家人已离开，请重新选择')
    availability.proposal = { member, taskVersion: task.version, busyRevision: availability.revision }
    if (availability.rows.some(row => row.member === member && overlap(row, task))) openP2Dialog('a27-conflict')
    else commitAssignment()
  }
  function commitAssignment() {
    const { task, proposal } = availability
    if (!proposal || proposal.taskVersion !== task.version || proposal.busyRevision !== availability.revision) {
      throw Error('安排或忙时已更新，请取消后重新核对')
    }
    task.owner = proposal.member
    task.version++
    availability.savedVersion = task.version
    availability.proposal = null
    go(4)
  }
  function availabilityBack() {
    if (pageIndex === 1) return actAvailability('a27-abandon')
    if (pageIndex === 4) return go(3)
    return go(0)
  }
  function actAvailability(action, arg) {
    switch (action) {
      case 'a27-list': go(0); return
      case 'a27-filter': {
        const member = draft.busyMemberFilter ?? availability.filter.member
        const from = draft.busyFrom ?? availability.filter.from
        const to = draft.busyTo ?? availability.filter.to
        if (!validDate(from) || !validDate(to) || to < from) throw Error('请选择有效的起止日期')
        if (Date.parse(to) - Date.parse(from) > 30 * 86400000) throw Error('一次最多查看31天')
        availability.filter = { member, from, to }
        go(0)
        return
      }
      case 'a27-clear-filter': availability.filter = { member: '全部家人', from: referenceDay, to: '2026-12-10' }; go(0); return
      case 'a27-new': startEdit(''); return
      case 'a27-view': availability.selected = arg; go(2); return
      case 'a27-edit': {
        if (selectedSlot()?.member !== own) throw Error('只能修改自己的登记')
        startEdit(availability.selected)
        return
      }
      case 'a27-abandon':
        if (Object.keys(draft).length) openP2Dialog('a27-discard')
        else go(availability.selected ? 2 : 0)
        return
      case 'a27-discard': go(availability.selected ? 2 : 0); return
      case 'a27-save': createAvailability(); return
      case 'a27-delete-open':
        if (selectedSlot()?.member !== own) throw Error('只能删除自己的登记')
        availability.editVersion = selectedSlot().version
        openP2Dialog('a27-delete')
        return
      case 'a27-delete': {
        const row = selectedSlot()
        if (!row || row.version !== availability.editVersion) throw Error('登记已经更新，请返回忙闲列表')
        if (row.member !== own) throw Error('只能删除自己的登记')
        availability.rows = availability.rows.filter(item => item.id !== row.id)
        availability.revision++
        availability.selected = ''
        go(0)
        message = '已删除这段忙时'
        return
      }
      case 'a27-assignment': go(3); return
      case 'a27-check': checkAssignment(); return
      case 'a27-confirm-assign': commitAssignment(); return
      case 'a27-reload-item': {
        const localDraft = { ...draft }
        const row = selectedSlot()
        if (row) availability.editVersion = row.version
        go(row && Object.keys(localDraft).length ? 1 : row ? 2 : 0)
        if (row) draft = localDraft
        message = row ? '已读取最新登记，请核对当前时段' : '这条登记已不存在'
        return
      }
      case 'a27-recover-overlap': {
        const localDraft = { ...draft }
        go(1)
        draft = localDraft
        message = '请调整开始或结束时间'
        return
      }
      case 'a27-assignment-reload': {
        const previousDraft = { ...draft }
        go(3)
        draft = previousDraft
        delete draft.assignAvailabilityMember
        availability.proposal = null
        message = '已刷新家人名单，请选择仍在家庭里的成员'
        return
      }
      case 'a27-assignment-review': {
        availability.proposal = null
        go(3)
        message = '请核对事项当前负责人和时间后再继续'
        return
      }
    }
  }
  const previewMode = () => display.selection ?? display.mode
  function displaySettings() {
    return card('显示模式', pair('正在使用', display.mode)
      + btn(standard, 'a28-select:standard', previewMode() === standard)
      + btn(simple, 'a28-select:simple', previewMode() === simple)
      + hint('只影响当前账号打开小程序时的字号和首页布局。'))
      + btn('预览简洁首页', 'a28-preview')
      + btn('保存显示模式', 'open:a28-apply', true, previewMode() === display.mode)
      + btn('打开当前首页', 'a28-live')
  }
  function todayContent(preview) {
    const mode = preview ? simple : display.mode
    const shownTasks = mode === simple ? display.todaysTasks.filter(row => row.owner === own) : display.todaysTasks
    const otherTasks = mode === simple ? display.todaysTasks.filter(row => row.owner !== own) : []
    const taskLinks = rows => rows.map(row => card(row.title,
      pair('时间', row.time) + pair('地点', row.place) + pair('负责人', row.owner) + badge(row.status)
      + btn('打开事项', 'a28-detail:' + row.id, true))).join('')
    return '<div class="' + (mode === simple ? 'roadmap-large' : '') + '">'
      + (preview ? notice('预览中 · 当前账号仍使用' + display.mode) : badge(mode))
      + '<section class="hero"><p>12 月 4 日 · 星期五</p><strong>今天的安排</strong><p>'
      + e(mode === simple ? '我负责 ' + shownTasks.length + ' 项' : '全家 ' + shownTasks.length + ' 项')
      + '</p></section>'
      + (shownTasks.length ? taskLinks(shownTasks) : card('今天没有需要你负责的安排'))
      + (otherTasks.length ? btn(display.showOther ? '收起家人的安排' : '查看家人的安排', 'a28-toggle-family')
        + (display.showOther ? taskLinks(otherTasks) : '') : '')
      + (preview ? btn('返回设置', 'a28-settings') + btn('使用简洁模式', 'a28-preview-apply', true, display.mode === simple)
        : btn('显示设置', 'a28-settings'))
      + '</div>'
  }
  function largeDetail() {
    const row = display.todaysTasks.find(item => item.id === display.selected)
    if (!row) return empty('这条事项已不存在', 'a28-back-today', '返回今天')
    const large = display.detailFrom === 1 || display.mode === simple
    return '<div class="' + (large ? 'roadmap-large' : '') + '">'
      + card(row.title, pair('日期', '12 月 4 日 · 星期五') + pair('时间', row.time) + pair('地点', row.place)
        + pair('负责人', row.owner) + pair('状态', row.status))
      + (display.detailFrom === 3 && row.owner === own && row.status === '待处理'
        ? btn('标记完成', 'open:a28-done', true) : '')
      + btn('返回今天', 'a28-back-today', true)
      + '</div>'
  }
  function applyMode() {
    const next = previewMode()
    if (next === display.mode) {
      go(0)
      return
    }
    try { localStorage.setItem(preferenceKey, next) }
    catch { throw Error('显示设置暂未保存，当前模式未改变。取消后可重试。') }
    display.mode = next
    display.selection = null
    display.showOther = false
    go(3)
    message = '已切换至' + next
  }
  function displayBack() {
    if (pageIndex === 2) return go(display.detailFrom)
    if (pageIndex === 0) return actDisplay('a28-back-settings')
    return go(0)
  }
  function actDisplay(action, arg) {
    switch (action) {
      case 'a28-select': display.selection = arg === 'simple' ? simple : standard; return
      case 'a28-settings': go(0); return
      case 'a28-preview': display.showOther = false; go(1); return
      case 'a28-live': display.showOther = false; go(3); return
      case 'a28-toggle-family': display.showOther = !display.showOther; return
      case 'a28-detail': display.selected = arg; display.detailFrom = pageIndex; go(2); return
      case 'a28-back-today': go(display.detailFrom); return
      case 'a28-preview-apply': display.selection = simple; openP2Dialog('a28-apply'); return
      case 'a28-save': applyMode(); return
      case 'a28-done': {
        const row = display.todaysTasks.find(item => item.id === display.selected)
        if (!row || row.owner !== own || row.status !== '待处理') throw Error('事项已更新，请返回今天重新查看')
        row.status = '已完成'
        go(2)
        message = '已标记完成'
        return
      }
      case 'a28-back-settings':
        if (previewMode() !== display.mode) openP2Dialog('a28-discard')
        else go(3)
        return
      case 'a28-discard': display.selection = null; go(3); return
      case 'a28-retry':
        go(0)
        message = previewMode() === display.mode ? '可重新选择要使用的显示模式' : '保留了你的选择，请再次保存'
        return
      case 'a28-task-missing': go(display.detailFrom); return
      case 'a28-preference-reload':
        display.mode = storedMode()
        go(0)
        message = '已读取当前使用的显示模式'
        return
      case 'a28-empty-today':
        go(3)
        display.showOther = true
        return
    }
  }

  return {
    27: {
      phase: 2, name: '家人忙闲登记', entry: '家庭日历 · 忙闲；编辑事项 · 指派负责人',
      flow: '筛选家人时段，登记自己的忙时，指派时核对所选家人的重叠记录。',
      rule: '成员仅编辑自己的登记。其他家人只看忙时范围，冲突提示允许再次确认后继续指派。',
      edge: '保存校验时段与权限，旧版本先核对最新记录，暂无登记不代表一定有空。',
      screens: [
        { name: '忙闲列表', render: availabilityList },
        { name: '登记与编辑忙时', render: availabilityForm },
        { name: '忙时详情', render: availabilityDetail },
        { name: '指派与忙时核对', render: assignmentForm },
        { name: '指派结果', render: assignmentResult },
      ],
      dialogs: {
        'a27-discard': {
          title: '放弃这次编辑？', body: () => hint('未保存的日期、时间和备注会清除。'),
          confirm: '放弃编辑', action: 'a27-discard',
        },
        'a27-delete': {
          title: '删除这段忙时？',
          body: () => selectedSlot() ? slotCard(selectedSlot()) + hint('已安排的事项继续保留。') : hint('这条记录已不存在。'),
          confirm: '删除忙时', action: 'a27-delete',
          prepare: () => {
            if (selectedSlot()?.member !== own) availability.selected = availability.rows.find(row => row.member === own)?.id || ''
            availability.editVersion = selectedSlot()?.version ?? null
          },
        },
        'a27-conflict': {
          title: '所选家人有忙时',
          body: () => {
            const proposal = availability.proposal
            const member = proposal?.member || own
            return taskSummary(availability.task)
              + availability.rows.filter(row => row.member === member && overlap(row, availability.task)).map(row => slotCard(row)).join('')
              + hint(proposal ? '可取消后改选其他家人，也可以确认继续指派。' : '请先从指派页面发起核对。')
          },
          confirm: '仍然指派', action: 'a27-confirm-assign',
        },
      },
      faults: [
        { title: '忙时已被更新', body: '登记版本已经变化。重新读取最新时段，输入内容暂时保留。', label: '核对最新登记', action: 'a27-reload-item' },
        { title: '时段重叠或无效', body: '结束时间须晚于开始时间，同一成员的登记不能互相重叠。', label: '调整时段', action: 'a27-recover-overlap' },
        { title: '负责人已离开家庭', body: '已离开的成员无法被指派，原事项仍保留当前负责人。', label: '刷新家人名单', action: 'a27-assignment-reload' },
        { title: '事项状态已变化', body: '事项可能已完成或进入换人流程，本次指派尚未写入。', label: '查看当前事项', action: 'a27-assignment-review' },
      ],
      back: availabilityBack,
      act: actAvailability,
    },
    28: {
      phase: 2, name: '长辈简洁模式', entry: '我的 · 显示设置；简洁首页 · 显示设置',
      flow: '从设置预览简洁首页与事项详情，确认模式后自动打开新的首页。',
      rule: '按账号保存偏好。简洁模式放大字号和操作目标，首页优先展示我的今日安排。',
      edge: '退出预览保持原模式，保存失败保留所选模式，切换不改变任何事项或家庭权限。',
      screens: [
        { name: '显示偏好', render: displaySettings },
        { name: '简洁首页预览', render: () => todayContent(true) },
        { name: '大字事项详情', render: largeDetail },
        { name: '当前模式首页', render: () => todayContent(false) },
      ],
      dialogs: {
        'a28-apply': {
          title: '确认使用这个显示模式？',
          body: () => pair('当前模式', display.mode) + pair('切换到', previewMode()) + hint('之后可以在显示设置切回。'),
          confirm: '确认切换', action: 'a28-save',
          prepare: () => { if (previewMode() === display.mode) display.selection = display.mode === simple ? standard : simple },
        },
        'a28-discard': {
          title: '放弃这次模式更改？', body: () => hint('继续使用' + display.mode + '。'),
          confirm: '放弃更改', action: 'a28-discard',
        },
        'a28-done': {
          title: '标记这项安排为完成？',
          body: () => hint(display.todaysTasks.find(item => item.id === display.selected)?.title || '事项已不存在'),
          confirm: '确认完成', action: 'a28-done',
          prepare: () => {
            display.selected = display.todaysTasks.find(item => item.owner === own && item.status === '待处理')?.id || ''
            display.detailFrom = 3
          },
        },
      },
      faults: [
        { title: '显示模式暂未保存', body: '当前仍使用保存成功的模式。你的选择已保留。', label: '返回设置重试', action: 'a28-retry' },
        { title: '事项已无法查看', body: '家人可能删除了安排，或你已没有查看权限。', label: '返回今天', action: 'a28-task-missing' },
        { title: '暂时读不到显示偏好', body: '继续使用当前设备最近保存的模式。', label: '重新读取', action: 'a28-preference-reload' },
        { title: '今天没有你负责的安排', body: '你可以查看今天的其他家庭安排。', label: '查看家人安排', action: 'a28-empty-today' },
      ],
      back: displayBack,
      act: actDisplay,
    },
  }
})()
