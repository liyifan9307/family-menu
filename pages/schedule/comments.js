const schedule = require('../../utils/schedule')
const auth = require('../../utils/auth')

const permissionErrors = ['NOT_MEMBER', 'FAMILY_NOT_FOUND', 'FAMILY_DISSOLVING']
function localTime(value) {
  return value ? new Date(value + 8 * 3600000).toISOString().slice(0, 16).replace('T', ' ') : ''
}
function display(row) {
  return { ...row, createdLabel: localTime(row.createdAt), deletedLabel: localTime(row.deletedAt) }
}
function title(view) {
  return { list: '事项留言', thread: '留言回复', history: '已删除留言', editor: '写留言' }[view]
}

Page({
  data: {
    view: 'list', loading: true, loadingMore: false, refreshing: false, busy: false,
    unavailable: false, error: '', moreError: '', message: '', items: [], parent: null,
    schedule: null, visibleCount: 0, cursor: null, editor: null, body: '', length: 0,
    composerError: '', focusBody: false, unknownResult: false, recoverable: false, anchor: '', submitted: null,
  },
  onLoad(options = {}) {
    this.familyId = options.familyId || auth.getCurrentFamilyId()
    this.scheduleId = options.scheduleId
    this.target = { view: 'list', parentId: null }
    wx.hideShareMenu()
  },
  onShow() {
    if (!this.validFamily()) {
      this.invalidate('家庭已切换，请从当前家庭重新打开事项')
      return
    }
    if (!this.data.editor && !this.data.busy) this.load(false, !!this.data.schedule)
  },
  onUnload() {
    this.sequence = (this.sequence || 0) + 1
    this.disableExitWarning()
  },
  onPullDownRefresh() {
    const pending = this.data.editor || this.data.busy
      ? Promise.resolve()
      : this.load(false, true)
    return pending.finally(() => wx.stopPullDownRefresh())
  },
  validFamily() {
    return !!this.familyId && this.familyId === auth.getCurrentFamilyId()
  },
  invalidate(error) {
    this.sequence = (this.sequence || 0) + 1
    this.request = null
    this.disableExitWarning()
    this.setData({
      loading: false, refreshing: false, loadingMore: false, unavailable: true,
      view: 'list', visibleCount: 0, items: [], parent: null, cursor: null, schedule: null,
      editor: null, body: '', length: 0, error, composerError: '', moreError: '', message: '', unknownResult: false, recoverable: false, submitted: null,
    })
  },
  async load(more = false, keep = false, showSubmission = false) {
    if (!this.validFamily()) return this.invalidate('家庭已切换，请从当前家庭重新打开事项')
    if (!this.scheduleId) return this.invalidate('缺少事项，请返回日历重新打开')
    if (more && (!this.data.cursor || this.data.loadingMore || this.data.loading || this.data.refreshing)) return
    this.retryMore = false
    const sequence = this.sequence = (this.sequence || 0) + 1
    if (more) this.setData({ loadingMore: true, moreError: '' })
    else this.setData({
      loading: !keep, refreshing: keep, loadingMore: false, error: '', moreError: '',
      ...(!showSubmission ? { submitted:null } : {}),
      ...(!keep ? { items: [], cursor: null, parent: null } : {}),
    })
    const { view, parentId } = this.target
    try {
      const result = await schedule.call('listScheduleComments', {
        familyId: this.familyId, scheduleId: this.scheduleId, parentId,
        history: view === 'history', cursor: more ? this.data.cursor : null,
      })
      if (sequence !== this.sequence) return
      if (!this.validFamily()) return this.invalidate('家庭已切换，请从当前家庭重新打开事项')
      const items = new Map((more ? this.data.items : []).map(item => [item.id, item]))
      result.items.forEach(item => items.set(item.id, display(item)))
      const submitted = this.data.submitted
      this.setData({
        schedule: result.schedule, items: [...items.values()], parent: result.parent && display(result.parent),
        submitted: items.has(submitted?.id) || result.parent?.id === submitted?.id ? null : submitted,
        cursor: result.nextCursor, visibleCount: result.visibleCount, unavailable: false,
      })
    } catch (error) {
      if (sequence !== this.sequence) return
      if (permissionErrors.includes(error.code) || error.code === 'NO_PERMISSION' || error.code === 'NOT_FOUND') return this.invalidate(error.message)
      if (error.code === 'PARENT_DELETED' && view === 'thread') {
        this.target = { view:'list', parentId:null }
        this.setData({ view:'list', parent:null, items:[], cursor:null, submitted:null, message:error.message })
        wx.setNavigationBarTitle({ title:title('list') })
        await this.load()
        return
      }
      this.retryMore = more
      if (more || keep) this.setData({ moreError: error.message || '留言暂时无法加载，请重试' })
      else this.setData({ error: error.message || '留言暂时无法加载，请重试' })
    } finally {
      if (sequence === this.sequence) this.setData({ loading: false, loadingMore: false, refreshing: false })
    }
  },
  retry() { return this.retryMore ? this.loadMore() : this.load(false, !!this.data.schedule) },
  loadMore() { if (!this.data.editor && !this.data.busy) return this.load(true) },
  onReachBottom() { return this.loadMore() },
  switchView(view, parentId = null) {
    if (this.data.busy) return
    this.target = { view, parentId }
    this.setData({ view, message: '', anchor: '', submitted: null })
    wx.setNavigationBarTitle({ title: title(view) })
    return this.load()
  },
  openThread(event) { return this.switchView('thread', event.currentTarget.dataset.id) },
  openHistory() { return this.switchView('history') },
  openList() { return this.switchView('list') },
  goBack() { wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/home/home' }) }) },
  item(id) { return this.data.items.find(row => row.id === id) || (this.data.parent?.id === id ? this.data.parent : null) },
  write() { this.openEditor({ mode: 'create' }) },
  reply(event) {
    const row = this.item(event.currentTarget.dataset.id)
    if (!row || row.deletedAt || row.parentId) return
    this.openEditor({ mode: 'reply', parentId: row.id, context: row })
  },
  edit(event) {
    const row = this.item(event.currentTarget.dataset.id)
    if (!row?.canEdit) return
    this.openEditor({ mode: 'edit', row })
  },
  openEditor(editor) {
    if (!this.validFamily() || this.data.unavailable || this.data.busy || !this.data.schedule) return
    const body = editor.row?.body || ''
    this.setData({ editor, body, length: Array.from(body).length, view: 'editor', composerError: '', focusBody: true, unknownResult: false, recoverable: false, submitted:null })
    wx.setNavigationBarTitle({ title: editor.mode === 'edit' ? '编辑留言' : editor.mode === 'reply' ? '回复留言' : title('editor') })
  },
  disableExitWarning() {
    if (this.exitAlert && typeof wx.disableAlertBeforeUnload === 'function') wx.disableAlertBeforeUnload()
    this.exitAlert = false
  },
  inputBody(event) {
    const body = event.detail.value
    if (body !== (this.data.editor?.row?.body || '') && !this.exitAlert && typeof wx.enableAlertBeforeUnload === 'function') {
      wx.enableAlertBeforeUnload({ message: '离开后将丢弃这次未保存的留言。' })
      this.exitAlert = true
    }
    this.setData({ body, length: Array.from(body).length, composerError: '', focusBody: false })
  },
  discard() {
    if (this.data.busy) return
    if (this.data.body === (this.data.editor?.row?.body || '')) return this.closeEditor()
    wx.showModal({
      title: '放弃未保存留言？', content: '继续编辑可以保留输入。',
      cancelText: '继续编辑', confirmText: '放弃留言',
      success: result => { if (result.confirm) this.closeEditor() },
    })
  },
  closeEditor() {
    this.disableExitWarning()
    this.request = null
    this.setData({ editor: null, body: '', length: 0, view: this.target.view, composerError: '', unknownResult: false, recoverable: false })
    wx.setNavigationBarTitle({ title: title(this.target.view) })
  },
  send() {
    if (!this.data.editor || this.data.busy) return
    const { editor, body } = this.data
    const text = body.trim()
    const length = Array.from(text).length
    if (length < 1 || length > 300) {
      this.setData({ composerError: '请填写 1～300 字的留言', focusBody: true })
      return
    }
    if (editor.mode === 'edit') return this.submit('updateScheduleComment', { commentId: editor.row.id, expectedVersion: editor.row.version, body: text })
    return this.submit('createScheduleComment', { parentId: editor.parentId || null, body: text })
  },
  deleteComment(event) {
    const row = this.item(event.currentTarget.dataset.id)
    if (this.data.busy || !row?.canDelete) return
    wx.showModal({
      title: '删除这条留言？', content: row.replyCount ? '正文会隐藏，其他家人的有效回复保留。' : '删除后这条留言会从列表移出。',
      confirmText: '删除留言', success: result => {
        if (result.confirm) this.submit('deleteScheduleComment', { commentId: row.id, expectedVersion: row.version })
      },
    })
  },
  async submit(action, values) {
    if (this.data.busy) return
    if (!this.validFamily()) return this.invalidate('家庭已切换，请返回重新打开')
    const key = JSON.stringify([action, values])
    if (this.request && this.request.key !== key) {
      const error = '上次提交结果待确认，请先用原内容重试。'
      this.setData(this.data.editor ? { composerError: error } : { message: error })
      return
    }
    if (!this.request) this.request = { key, id: schedule.requestId(), action, values }
    const { id } = this.request
    this.setData({ busy: true, composerError: '', recoverable: false, message: '' })
    try {
      const result = await schedule.call(action, { ...values, familyId: this.familyId, scheduleId: this.scheduleId, requestId: id })
      if (!this.validFamily()) return this.invalidate('家庭已切换，请返回重新打开')
      this.request = null
      this.disableExitWarning()
      const parentId = action === 'createScheduleComment' ? result.item?.parentId : this.target.parentId
      this.target = { view: parentId ? 'thread' : 'list', parentId: parentId || null }
      this.setData({
        editor: null, body: '', length: 0, view: this.target.view, visibleCount: result.visibleCount,
        submitted: result.item?.body ? display(result.item) : null,
        unknownResult: false, anchor: result.item?.id ? 'comment-' + result.item.id : '',
        message: action === 'deleteScheduleComment' ? '留言已删除' : action === 'updateScheduleComment' ? '留言已更新' : '留言已发送',
      })
      wx.setNavigationBarTitle({ title: title(this.target.view) })
      await this.load(false, true, true)
      this.scrollToItem()
    } catch (error) {
      if (!this.validFamily() || permissionErrors.includes(error.code)) return this.invalidate(error.message)
      const unknown = !error.code || error.code === 'SERVER_ERROR'
      if (!unknown) this.request = null
      const recoverable = ['VERSION_CONFLICT', 'PARENT_DELETED', 'NOT_FOUND'].includes(error.code)
      if (error.code === 'NOT_FOUND') {
        // Distinguish a deleted schedule from a removed comment without exposing old text.
        try { await schedule.call('getDetail', { familyId: this.familyId, scheduleId: this.scheduleId }) }
        catch (detailError) {
          if (permissionErrors.includes(detailError.code) || detailError.code === 'NOT_FOUND') return this.invalidate(detailError.message)
        }
      }
      const message = unknown ? '提交结果待确认，请用原内容重试。' : (error.message || '留言暂未保存')
      this.setData(this.data.editor ? { composerError: message, unknownResult: unknown, recoverable } : { message, unknownResult: unknown })
      if (!this.data.editor && recoverable) await this.load(false, true)
    } finally {
      this.setData({ busy: false })
    }
  },
  retrySubmission() {
    if (this.request) return this.submit(this.request.action, this.request.values)
  },
  async reloadEditor() {
    const editor = this.data.editor
    if (!editor || this.data.busy || !this.validFamily()) return
    const preservedBody = this.data.body
    this.setData({ busy: true })
    try {
      const parentId = editor.parentId || editor.row?.parentId || null
      const id = editor.row?.id || editor.parentId
      let cursor = null, row = null
      do {
        let result
        try { result = await schedule.call('listScheduleComments', { familyId: this.familyId, scheduleId: this.scheduleId, parentId, cursor }) }
        catch (error) { if (error.code !== 'PARENT_DELETED') throw error; break }
        if (!this.validFamily()) return this.invalidate('家庭已切换，请返回重新打开')
        row = (editor.mode === 'reply' ? result.parent : result.items.find(item => item.id === id)) || null
        cursor = row || editor.mode === 'reply' ? null : result.nextCursor
      } while (cursor)
      if (!row || row.deletedAt || (editor.mode === 'edit' && !row.canEdit)) {
        this.setData({ editor: { mode: 'create' }, composerError: '原留言已无法操作，草稿可作为新留言发送。', recoverable: false })
      } else {
        this.setData({
          editor: editor.mode === 'edit' ? { ...editor, row: display(row), context: display(row) } : { ...editor, context: display(row) },
          composerError: '已加载最新留言。请核对内容后再次提交。', recoverable: false,
        })
      }
      this.setData({ body: preservedBody, length: Array.from(preservedBody).length })
    } catch (error) {
      if (permissionErrors.includes(error.code) || error.code === 'NOT_FOUND') return this.invalidate(error.message)
      this.setData({ composerError: error.message || '暂时无法读取最新留言，请重试' })
    } finally {
      this.setData({ busy: false })
    }
  },
  scrollToItem() {
    if (!this.data.anchor || typeof wx.pageScrollTo !== 'function') return
    const selector = '#' + this.data.anchor
    if (this.data.items.some(row => 'comment-' + row.id === this.data.anchor)) wx.pageScrollTo({ selector, duration: 180 })
  },
})
