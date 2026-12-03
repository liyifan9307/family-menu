const api = require('../../utils/api')
const auth = require('../../utils/auth')
const schedule = require('../../utils/schedule')

const pendingLabels = {
  confirm: '等我确认',
  acknowledge: '变更待知晓',
  handoff: '邀请我接任',
  owned: '我负责且未完成',
}

Page({
  data: { loading: true, familyName: '', error: '', families: [], currentFamilyId: '', showSwitcher: false, scheduleLoading: false, scheduleSummary: '', scheduleError: '', todayLabel: '', scheduleCount: 0, scheduleCountLabel: '', nextSchedule: null, pendingItems: [], pendingLoading: true, pendingError: '', attentionGroups: [] },
  onShow() { return this.reload() },
  onHide() { this.closeSwitcher() },
  toggleSwitcher() { this.setData({ showSwitcher: true }) },
  closeSwitcher() { this.setData({ showSwitcher: false }) },
  async switchFamily(e) {
    const id = e.detail.familyId
    if (!this.data.families.some(f => f.familyId === id)) return
    this.closeSwitcher()
    auth.setCurrentFamily(id)
    await this.reload()
  },
  async reload() {
    const sequence = this.sequence = (this.sequence || 0) + 1
    this.setData({ loading: true, error: '', familyName: '' })
    try {
      const session = await api.login(true)
      if (sequence !== this.sequence) return
      Object.assign(getApp().globalData, {
        member: session.member, families: session.families,
        currentFamilyId: session.currentFamilyId, loginStatus: session.status,
      })
      if (!session.currentFamilyId || !session.families.length) {
        wx.reLaunch({ url: '/pages/identity/identity' })
        return
      }
      if (sequence !== this.sequence) return
      const family = session.families.find(f => f.familyId === session.currentFamilyId)
      this.setData({ familyName: family ? family.name : '我的家', families: session.families, currentFamilyId: session.currentFamilyId })
      return Promise.all([
        this.loadSchedule(session.currentFamilyId, sequence),
        this.loadPending(session.currentFamilyId, sequence),
      ])
    } catch (err) {
      if (sequence !== this.sequence) return
      this.setData({ error: err.message || '加载失败，请稍后重试' })
    } finally {
      if (sequence === this.sequence) this.setData({ loading: false })
    }
  },
  async loadSchedule(familyId, sequence) {
    const date = schedule.today()
    const [, month, day] = date.split('-').map(Number)
    const weekday = '日一二三四五六'[new Date(date + 'T00:00:00Z').getUTCDay()]
    this.setData({ scheduleLoading: true, scheduleSummary: '', scheduleError: '', nextSchedule: null, scheduleCount: 0, scheduleCountLabel: '', todayLabel: month + ' 月 ' + day + ' 日 · 星期' + weekday })
    try {
      const r = await schedule.all('listByDate', {familyId, date})
      if(sequence !== this.sequence || familyId !== this.data.currentFamilyId) return
      const time = new Date(Date.now()+8*3600000).toISOString().slice(11,16)
      // 优先显示还没到时间的待办，没有时再显示较早的未完成安排。
      const pending = schedule.display(r.items).filter(i=>i.status==='pending')
      const next = pending.find(i=>i.timeStart>=time)||pending[0]
      this.setData({nextSchedule:next||null,scheduleCount:r.items.length,scheduleCountLabel:String(r.items.length).padStart(2, '0'),scheduleSummary:next?(next.timeStart||'当天')+' · '+next.title:r.items.length?'今天的安排已结束':'今天还没有安排',scheduleLoading:false})
    } catch(e) { if(sequence===this.sequence)this.setData({scheduleError:e.message || '暂时无法读取安排',scheduleLoading:false}) }
  },
  async loadPending(familyId, sequence) {
    this.setData({ pendingItems: [], attentionGroups: [], pendingLoading: true, pendingError: '' })
    try {
      const { items, attention = {} } = await schedule.call('listMyPending', { familyId })
      if (sequence !== this.sequence || familyId !== this.data.currentFamilyId) return
      const today = schedule.today()
      const pendingItems = Object.keys(pendingLabels).flatMap(group =>
        items.filter(item => item.group === group).map(item => ({
          ...item,
          category: pendingLabels[group],
          dateLabel: item.date.slice(0, 4) === today.slice(0, 4)
            ? Number(item.date.slice(5, 7)) + '月' + Number(item.date.slice(8, 10)) + '日'
            : item.date,
          overdue: item.overdue === undefined ? item.date < today : item.overdue,
        }))
      )
      const labels={unassigned:'待安排',unconfirmed:'待负责人确认',overdue:'已到时未完成'}
      const attentionGroups=Object.keys(labels).map(key=>({key,title:labels[key],items:attention[key]||[]}))
      this.setData({ pendingItems, attentionGroups, pendingLoading: false })
    } catch (error) {
      if (sequence !== this.sequence || familyId !== this.data.currentFamilyId) return
      this.setData({ pendingLoading: false, pendingError: error.message || '暂时无法读取待处理事项' })
    }
  },
  retryPending() {
    return this.loadPending(this.data.currentFamilyId, this.sequence)
  },
  openPending(event) {
    const item = this.data.pendingItems.find(row => row.id === event.currentTarget.dataset.id)
    if (!item) return
    const params = { pendingId: item.id, pendingGroup: item.group, familyId: this.data.currentFamilyId }
    const query = Object.keys(params).map(key => key + '=' + encodeURIComponent(params[key])).join('&')
    wx.navigateTo({ url: '/pages/schedule/schedule?' + query })
  },
  openAttention(event) {
    const id=event.currentTarget.dataset.id
    if(!this.data.attentionGroups.some(group=>group.items.some(item=>item.id===id)))return
    wx.navigateTo({url:'/pages/schedule/schedule?scheduleId='+encodeURIComponent(id)+'&familyId='+encodeURIComponent(this.data.currentFamilyId)})
  },
  gotoSchedule() { wx.navigateTo({url:'/pages/schedule/schedule'}) },
  addSchedule() { wx.navigateTo({ url: '/pages/schedule/edit?date=' + schedule.today() }) },
  onPullDownRefresh() { return this.reload().finally(() => wx.stopPullDownRefresh()) },
  gotoMy() { wx.switchTab({ url: '/pages/my/my' }) },
  gotoDish() { wx.showToast({ title: '点菜功能即将开放', icon: 'none' }) },
})
