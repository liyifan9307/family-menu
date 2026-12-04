const schedule = require('../../utils/schedule')
const auth = require('../../utils/auth')
const api = require('../../utils/api')

const POSTER_WIDTH = 600
const CANVAS_HEIGHT = 1800
const COLORS = {
  paper: '#f4efe4', card: '#fffdf7', heading: '#1d3024', ink: '#222c24',
  muted: '#4f5c50', quiet: '#586756', light: '#fcf9ef', leaf: '#c6ed9e',
  ring: '#42614a', rule: '#d8dccb', time: '#34543a',
}
const STATUS_COLORS = {
  pending: ['#ffe4a4', '#65411b'],
  done: ['#e4eddb', '#294632'],
  cancelled: ['#f5dcd3', '#873a34'],
}

function posterDate(value) {
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return year + '年' + month + '月' + day + '日 · 周' + '日一二三四五六'[date.getUTCDay()]
}

function drawPoster(ctx, items, familyName, date, number, total, generatedAt) {
  const inset = 28
  const panelWidth = POSTER_WIDTH - 2 * inset
  const left = 60
  const right = POSTER_WIDTH - left
  const contentWidth = right - left

  function font(size, weight) {
    ctx.setFontSize(size)
    ctx.font = weight + ' ' + size + 'px sans-serif'
  }

  function wrap(value, width, size, weight = 400) {
    font(size, weight)
    const result = []
    let line = ''
    for (const char of String(value || '').replace(/\s+/g, ' ').trim()) {
      if (line && ctx.measureText(line + char).width > width) {
        result.push(line)
        line = ''
      }
      line += char
    }
    if (line) result.push(line)
    return result
  }

  function write(lines, x, y, size, lineHeight, color, weight = 400) {
    font(size, weight)
    ctx.setFillStyle(color)
    for (const line of lines) {
      ctx.fillText(line, x, y)
      y += lineHeight
    }
    return y
  }

  function roundedPanel(x, y, width, height, radius, color) {
    const right = x + width
    const bottom = y + height
    ctx.beginPath()
    ctx.moveTo(x + radius, y)
    ctx.arcTo(right, y, right, bottom, radius)
    ctx.arcTo(right, bottom, x, bottom, radius)
    ctx.arcTo(x, bottom, x, y, radius)
    ctx.arcTo(x, y, right, y, radius)
    ctx.closePath()
    ctx.setFillStyle(color)
    ctx.fill()
  }

  ctx.setTextBaseline('top')
  ctx.setFillStyle(COLORS.paper)
  ctx.fillRect(0, 0, POSTER_WIDTH, CANVAS_HEIGHT)

  const familyLines = wrap(familyName, 350, 26, 600)
  const headerHeight = 184 + 34 * Math.max(1, familyLines.length)
  ctx.save()
  roundedPanel(inset, inset, panelWidth, headerHeight, 30, COLORS.heading)
  ctx.clip()
  ctx.setStrokeStyle(COLORS.ring)
  ctx.setLineWidth(1.5)
  for (const radius of [42, 66, 90, 114]) {
    ctx.beginPath()
    ctx.arc(530, 86, radius, 0, 2 * Math.PI)
    ctx.stroke()
  }
  ctx.beginPath()
  ctx.arc(530, 86, 24, 0, 2 * Math.PI)
  ctx.setFillStyle(COLORS.leaf)
  ctx.fill()
  ctx.restore()

  let y = write(familyLines, left, 57, 26, 34, COLORS.leaf, 600)
  y = write(['家庭安排'], left, y + 12, 54, 70, COLORS.light, 700)
  write([posterDate(date)], left, y + 6, 30, 40, COLORS.light, 500)

  y = inset + headerHeight + 18
  for (const item of items) {
    const time = [item.timeStart || '当天', item.timeEnd].filter(Boolean).join(' – ')
    const title = wrap(item.title, contentWidth, 38, 700)
    const details = [
      ['地点', item.place],
      ['人员', [item.childName, item.ownerName, item.confirmationLabel].filter(Boolean).join(' · ')],
      ['交接', item.handoffPending ? '等待接任人答复' : ''],
    ].filter(([, value]) => value).map(([label, value]) => [label, wrap(value, contentWidth - 76, 28)])
    const detailsHeight = details.reduce((height, [, lines]) => height + lines.length * 39 + 4, 0)
    const panelHeight = 100 + title.length * 49 + detailsHeight

    roundedPanel(inset, y, panelWidth, panelHeight, 24, COLORS.card)
    write([time], left, y + 27, 30, 40, COLORS.time, 600)
    if (item.statusLabel) {
      const [background, foreground] = STATUS_COLORS[item.status] || STATUS_COLORS.pending
      font(24, 600)
      const badgeWidth = Math.ceil(ctx.measureText(item.statusLabel).width) + 28
      const badgeX = right - badgeWidth
      roundedPanel(badgeX, y + 23, badgeWidth, 40, 20, background)
      write([item.statusLabel], badgeX + 14, y + 29, 24, 32, foreground, 600)
    }

    let detailY = write(title, left, y + 72, 38, 49, COLORS.ink, 700) + 4
    for (const [label, lines] of details) {
      write([label], left, detailY, 25, 39, COLORS.quiet)
      detailY = write(lines, left + 76, detailY, 28, 39, COLORS.muted) + 4
    }
    y += panelHeight + 16
  }

  ctx.setFillStyle(COLORS.rule)
  ctx.fillRect(left, y + 8, contentWidth, 2)
  const local = new Date(generatedAt + 8 * 3600000).toISOString()
  const stamp = '生成于 ' + Number(local.slice(5, 7)) + '月' + Number(local.slice(8, 10)) + '日 ' + local.slice(11, 16)
  write([stamp], left, y + 24, 23, 34, COLORS.quiet)
  if (total > 1) {
    const page = number + ' / ' + total
    font(23, 600)
    write([page], right - ctx.measureText(page).width, y + 24, 23, 34, COLORS.quiet, 600)
  }
  return write(['仅发给家人 · 安排有变动时请重新发送'], left, y + 58, 22, 30, COLORS.quiet) + 24
}

Page({
  data: {
    loading: true, error: '', empty: false, images: [], activeImage: 0,
    sharing: false, saving: false, date: '', canvasWidth: POSTER_WIDTH, canvasHeight: CANVAS_HEIGHT,
  },

  onLoad(options) {
    this.familyId = auth.getCurrentFamilyId()
    this.setData({ date: options.date || schedule.today() })
    this.build()
  },

  returnHome() { wx.switchTab({url:'/pages/home/home'}) },
  onShow() {
    if (this.familyId !== auth.getCurrentFamilyId()) {
      this.invalid = true
      this.setData({ images: [], loading: false, familyChanged: true, error: '家庭已切换，请返回重新进入' })
    }
  },

  // 静态分享图只读取当前家庭日程，不创建访客链接或小程序码。
  async build() {
    if (this.invalid || this.building) return
    this.building = true
    let stage = '读取家庭事项'
    this.setData({ loading: true, error: '', empty: false, images: [], activeImage: 0 })
    try {
      const result = await schedule.all('listByDate', { familyId: this.familyId, date: this.data.date })
      if (this.invalid || this.familyId !== auth.getCurrentFamilyId()) return
      if (!result.items.length) {
        this.setData({ empty: true, loading: false })
        return
      }
      const familyResult = await api.getFamily(this.familyId)
      if (this.invalid || this.familyId !== auth.getCurrentFamilyId()) return
      stage = '绘制分享图片'
      const items = schedule.display(result.items)
      const generatedAt = Date.now()
      const total = Math.ceil(items.length / 2)
      const images = []
      for (let index = 0; index < total; index++) {
        if (this.invalid) return
        images.push(await this.draw(items.slice(index * 2, index * 2 + 2), familyResult.family.name, index + 1, total, generatedAt))
      }
      if (!this.invalid) this.setData({ images, loading: false })
    } catch (error) {
      if (!this.invalid) this.setData({ error: stage + '未完成：' + (error.message || '请重试'), loading: false })
    } finally {
      this.building = false
    }
  },

  draw(items, familyName, number, total, generatedAt) {
    return new Promise((resolve, reject) => {
      const ctx = wx.createCanvasContext('poster', this)
      const height = drawPoster(ctx, items, familyName, this.data.date, number, total, generatedAt)
      ctx.draw(false, () => wx.canvasToTempFilePath({
        canvasId: 'poster', width: POSTER_WIDTH, height,
        destWidth: POSTER_WIDTH * 2, destHeight: height * 2,
        success: result => resolve(result.tempFilePath), fail: reject,
      }, this))
    })
  },

  selectImage(event) {
    const index = Number(event.currentTarget.dataset.index)
    if (Number.isInteger(index) && index >= 0 && index < this.data.images.length) {
      this.setData({ activeImage: index })
    }
  },

  preview() {
    const { activeImage, images } = this.data
    if (images[activeImage]) wx.previewImage({ current: images[activeImage], urls: images })
  },

  shareToWeChat() {
    const { activeImage, images, sharing, saving } = this.data
    const path = images[activeImage]
    if (this.invalid || sharing || saving || !path) return

    const showShareError = () => wx.showToast({ title: '暂时无法发到微信，可先保存到相册', icon: 'none' })
    if (typeof wx.showShareImageMenu !== 'function') {
      showShareError()
      return
    }
    this.setData({ sharing: true })
    wx.showShareImageMenu({
      path,
      needShowEntrance: false,
      fail: ({ errMsg = '' } = {}) => {
        if (!this.invalid && !/cancel/i.test(errMsg)) showShareError()
      },
      complete: () => { if (!this.invalid) this.setData({ sharing: false }) },
    })
  },

  async save() {
    if (this.data.saving || this.data.sharing || this.invalid || !this.data.images.length) return
    this.setData({ saving: true })
    try {
      for (const filePath of this.data.images) {
        await new Promise((resolve, reject) => wx.saveImageToPhotosAlbum({ filePath, success: resolve, fail: reject }))
      }
      wx.showToast({ title: '图片已保存，可发到微信', icon: 'none' })
    } catch (error) {
      wx.showModal({
        title: '图片未全部保存',
        content: '请检查相册权限，已生成的图片仍可预览。',
        confirmText: '打开设置',
        success: result => { if (result.confirm) wx.openSetting() },
      })
    } finally {
      this.setData({ saving: false })
    }
  },

  onUnload() {
    this.invalid = true
  },
})
