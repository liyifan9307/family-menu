const S = require('../../utils/schedule')
const auth = require('../../utils/auth')
const weekdays = ['日', '一', '二', '三', '四', '五', '六']

function monthCells(month, today) {
  const firstDate = month + '-01'
  const first = new Date(firstDate + 'T00:00:00Z')
  const nextMonth = new Date(first)
  nextMonth.setUTCMonth(first.getUTCMonth() + 1)
  const length = Number(S.shift(nextMonth.toISOString().slice(0, 10), -1).slice(8))
  const blanks = Array.from({ length: (first.getUTCDay() + 6) % 7 }, (_, index) => ({ key: 'blank-' + index }))
  const cells = Array.from({ length }, (_, index) => {
    const date = S.shift(firstDate, index)
    return { key: date, date, day: index + 1, today: date === today, pending: false }
  })
  return [...blanks, ...cells]
}

Page({
  data: {
    cells: [], monthLabel: '', date: '', dayLabel: '', pendingItems: [], hasItems: false,
    importantDates: [], dateMarkers: {}, dateLoading: true, dateError: false, loading: true, error: '', monthLoading: false, monthError: '',
  },

  onShow() {
    const familyId = auth.getCurrentFamilyId()
    if (!familyId) {
      wx.reLaunch({ url: '/pages/identity/identity' })
      return
    }
    const today = S.today()
    const date = familyId === this.familyId && this.data.date ? this.data.date : today
    this.familyId = familyId
    return this.showMonth(date)
  },

  onHide() {
    this.monthRequest = (this.monthRequest || 0) + 1
    this.dayRequest = (this.dayRequest || 0) + 1
    this.importantRequest = (this.importantRequest || 0) + 1
  },

  onUnload() { this.onHide() },

  onPullDownRefresh() {
    return Promise.resolve(this.onShow()).finally(() => wx.stopPullDownRefresh())
  },

  showMonth(date) {
    const month = date.slice(0, 7)
    const [year, monthNumber] = month.split('-').map(Number)
    const cells = monthCells(month, S.today())
    this.month = month
    this.setData({ cells, dateMarkers: {}, importantDates: [], dateError:false, monthLabel: year + '年' + monthNumber + '月' })
    return Promise.all([this.loadDay(date), this.loadMarkers(), this.loadImportantDates()])
  },

  async loadImportantDates() {
    const request=this.importantRequest=(this.importantRequest||0)+1
    const {familyId}=this
    const cells=this.data.cells.filter(cell=>cell.date)
    if(!cells.length)return
    this.setData({dateLoading:true,dateError:false})
    try {
      const r=await S.call('listImportantDateOccurrences',{familyId,from:cells[0].date,to:cells[cells.length-1].date})
      if(request!==this.importantRequest||familyId!==auth.getCurrentFamilyId())return
      const dateMarkers=Object.fromEntries(r.items.map(item=>[item.date,true]))
      this.setData({importantDates:r.items,dateMarkers,dateLoading:false})
    }catch(error){
      if(request===this.importantRequest&&familyId===auth.getCurrentFamilyId())this.setData({dateLoading:false,dateError:error.code!=='BAD_ACTION'})
    }
  },
  openImportantDate(event){
    const id=event.currentTarget.dataset.id
    wx.navigateTo({url:'/pages/important-dates/index?familyId='+encodeURIComponent(this.familyId)+(id?'&id='+encodeURIComponent(id):'')})
  },
  async loadMarkers() {
    const request = this.monthRequest = (this.monthRequest || 0) + 1
    const { familyId, month } = this
    const current = () => request === this.monthRequest && familyId === auth.getCurrentFamilyId()
    this.setData({ monthLoading: true, monthError: '' })
    try {
      let dates
      if (!this.legacyMonthService) {
        try {
          ({ dates } = await S.call('listMonthPendingDates', { familyId, month }))
        } catch (error) {
          if (error.code !== 'BAD_ACTION') throw error
          this.legacyMonthService = true
        }
      }
      if (!current()) return
      if (!dates) {
        // 旧云函数可继续使用，限制并发请求以免一次打开月历发出整月的请求。
        const cells = this.data.cells.filter(cell => cell.date)
        dates = []
        for (let index = 0; index < cells.length && current(); index += 4) {
          const batch = await Promise.all(cells.slice(index, index + 4).map(async ({ date }) => {
            const { items } = await S.all('listByDate', { familyId, date })
            return items.some(item => item.status === 'pending') ? date : ''
          }))
          dates.push(...batch.filter(Boolean))
        }
      }
      if (!current()) return
      const pendingDates = new Set(dates)
      const cells = this.data.cells.map(cell => ({
        ...cell,
        pending: cell.date === this.data.date && !this.data.loading && !this.data.error
          ? this.data.pendingItems.length > 0
          : pendingDates.has(cell.date),
      }))
      this.setData({ cells, monthLoading: false })
    } catch (error) {
      if (!current()) return
      this.setData({ monthLoading: false, monthError: '日期标记加载失败' })
      if (S.lost(error)) S.handleLost()
    }
  },

  async loadDay(date = this.data.date) {
    const request = this.dayRequest = (this.dayRequest || 0) + 1
    const familyId = this.familyId
    const current = () => request === this.dayRequest && familyId === auth.getCurrentFamilyId()
    const [, month, day] = date.split('-').map(Number)
    const weekday = weekdays[new Date(date + 'T00:00:00Z').getUTCDay()]
    const dayLabel = month + '月' + day + '日 · ' + (date === S.today() ? '今天 · ' : '') + '星期' + weekday
    this.setData({ date, dayLabel, loading: true, error: '', pendingItems: [], hasItems: false })
    try {
      const { items } = await S.all('listByDate', { familyId, date })
      if (!current()) return
      const pendingItems = S.display(items.filter(item => item.status === 'pending'))
      const cells = this.data.cells.map(cell => cell.date === date ? { ...cell, pending: pendingItems.length > 0 } : cell)
      this.setData({ cells, pendingItems, hasItems: items.length > 0, loading: false })
    } catch (error) {
      if (!current()) return
      this.setData({ loading: false, error: error.message || '无法读取当天事项，请重试' })
      if (S.lost(error)) S.handleLost()
    }
  },

  retryDay() { return this.loadDay() },

  async selectDay(event) {
    const date = event.currentTarget.dataset.date
    if (!date) return
    const loading = date === this.data.date ? null : this.loadDay(date)
    const request = this.dayRequest
    await loading
    if (request === this.dayRequest && this.data.date === date) this.revealAgenda()
  },

  revealAgenda() {
    if (!wx.createSelectorQuery || !wx.getWindowInfo) return
    const request = this.dayRequest
    const query = wx.createSelectorQuery()
    query.select('.day-heading').boundingClientRect()
    query.selectViewport().scrollOffset()
    query.exec(([heading, viewport]) => {
      if (request !== this.dayRequest || !heading || !viewport) return
      // 为首条事项和原生底栏预留空间，月历尽量保留在画面上。
      const needed = heading.bottom + 60 + 48 - wx.getWindowInfo().windowHeight
      if (needed > 0) wx.pageScrollTo({ scrollTop: viewport.scrollTop + needed, duration: 180 })
    })
  },

  changeMonth(event) {
    const first = new Date(this.month + '-01T00:00:00Z')
    first.setUTCMonth(first.getUTCMonth() + Number(event.currentTarget.dataset.offset))
    const firstDate = first.toISOString().slice(0, 10)
    const today = S.today()
    return this.showMonth(firstDate.slice(0, 7) === today.slice(0, 7) ? today : firstDate)
  },

  today() {
    const today = S.today()
    if (today.slice(0, 7) !== this.month) return this.showMonth(today)
    return this.loadDay(today)
  },

  add() {
    if (this.familyId !== auth.getCurrentFamilyId()) return this.onShow()
    wx.navigateTo({ url: '/pages/schedule/edit?date=' + this.data.date })
  },

  share() {
    if (this.familyId !== auth.getCurrentFamilyId()) return this.onShow()
    if (this.data.loading || this.data.error || !this.data.hasItems) return
    wx.navigateTo({ url: '/pages/schedule/share?date=' + this.data.date })
  },

  openDay() {
    if (this.familyId !== auth.getCurrentFamilyId()) return this.onShow()
    wx.navigateTo({ url: '/pages/schedule/schedule?date=' + this.data.date + '&familyId=' + encodeURIComponent(this.familyId) })
  },

  openItem(event) {
    if (this.familyId !== auth.getCurrentFamilyId()) return this.onShow()
    const id = event.currentTarget.dataset.id
    wx.navigateTo({ url: '/pages/schedule/schedule?scheduleId=' + encodeURIComponent(id) + '&familyId=' + encodeURIComponent(this.familyId) })
  },
})
