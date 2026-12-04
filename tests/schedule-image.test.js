const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const schedule = require('../utils/schedule')

function load(items, { shareAvailable = true, saveFailureAt = 0 } = {}) {
  let page, exportsCount = 0, fontSize = 26
  const text = [], saved = [], calls = [], shared = [], toasts = [], exports = [], positions = [], modals = []
  const ctx = {
    setFillStyle() {}, fillRect() {}, setFontSize(size) { fontSize = size }, setTextBaseline() {},
    measureText: value => ({ width: Array.from(value).reduce((width, char) => width + fontSize * (/^[\x00-\x7F]$/.test(char) ? 0.6 : 1), 0) }),
    fillText(value, x, y) { text.push(value); positions.push({ value, x, y }) },
    setStrokeStyle() {}, setLineWidth() {}, stroke() {},
    beginPath() {}, moveTo() {}, arc() {}, arcTo() {}, closePath() {}, fill() {},
    save() {}, clip() {}, restore() {},
    drawImage() { throw Error('纯图片不能绘制小程序码') },
    draw: (_, done) => done(),
  }
  const S = {
    display: schedule.display,
    all: async (action, params) => {
      calls.push(action)
      assert.equal(action, 'listByDate')
      assert.equal(params.familyId, 'family-a')
      assert.equal(params.date, '2026-11-26')
      return { items }
    },
    call: async () => { throw Error('不能调用分享链接或小程序码接口') },
  }
  vm.runInNewContext(fs.readFileSync('pages/schedule/share.js', 'utf8'), {
    Page: value => { page = value },
    require: name => name.endsWith('/schedule') ? S : name.endsWith('/api')
      ? { getFamily: async id => { assert.equal(id, 'family-a'); return { family: { name: '我的家' } } } }
      : { getCurrentFamilyId: () => 'family-a' },
    wx: {
      createCanvasContext: () => ctx,
      canvasToTempFilePath: options => {
        exports.push(options)
        options.success({ tempFilePath: 'poster-' + ++exportsCount })
      },
      showShareImageMenu: shareAvailable ? options => shared.push(options) : undefined,
      saveImageToPhotosAlbum: options => { saved.push(options.filePath); if (saved.length === saveFailureAt) options.fail({errMsg:"saveImageToPhotosAlbum:fail auth deny"}); else options.success() },
      showToast: options => toasts.push(options.title), showModal: options => modals.push(options), openSetting() {},
    }, Date, console,
  })
  page.setData = values => Object.assign(page.data, values)
  page.familyId = 'family-a'
  page.data.date = '2026-11-26'
  return { page, text, saved, calls, shared, toasts, exports, positions, modals }
}
const item = { title: '接孩子', timeStart: '16:00', place: '幼儿园一号门', childName: '小宝', ownerName: '爸爸', status: 'pending' }
test('图片直接读取家庭日程，生成无扫码文案的多张图片并可全部保存', async () => {
  const confirmed = { ...item, timeStart: '', requiresConfirmation: true, ownerConfirmed: true, status: 'done' }
  const { page, text, saved, calls } = load([item, item, confirmed])
  await page.build()
  assert.equal(page.data.error, '')
  assert.equal(page.data.loading, false)
  assert.equal(page.data.images.length, 2)
  assert.deepEqual(calls, ['listByDate'])
  assert.ok(text.some(t => t.includes('我的家')))
  assert.ok(text.some(t => t.includes('小宝') && t.includes('爸爸')))
  assert.ok(text.some(t => t.includes('生成于')))
  assert.ok(text.includes('当天'))
  assert.ok(text.some(t => t.includes('已确认')))
  assert.ok(text.includes('已完成'))
  assert.equal(text.some(t => /扫码|链接到期/.test(t)), false)
  await page.save()
  assert.deepEqual(saved, ['poster-1', 'poster-2'])
})
test('无日程时显示空态，不生成或保存分享图片', async () => {
  const { page, text, saved } = load([])
  await page.build()
  assert.equal(page.data.empty, true)
  assert.equal(page.data.loading, false)
  assert.equal(page.data.images.length, 0)
  assert.deepEqual(text, [])
  await page.save()
  assert.deepEqual(saved, [])
})

test('分享预览可以切换图片，保存仍包含所有分页', async () => {
  const { page, saved } = load([item, item, item])
  await page.build()
  assert.equal(page.data.activeImage, 0)
  page.selectImage({ currentTarget: { dataset: { index: 1 } } })
  assert.equal(page.data.activeImage, 1)
  page.selectImage({ currentTarget: { dataset: { index: 3 } } })
  assert.equal(page.data.activeImage, 1)
  await page.save()
  assert.deepEqual(saved, ['poster-1', 'poster-2'])
})

test('发到微信打开当前分页的原生图片菜单，不先写相册或附带小程序入口', async () => {
  const { page, shared, saved, toasts } = load([item, item, item])
  await page.build()
  page.selectImage({ currentTarget: { dataset: { index: 1 } } })
  page.shareToWeChat()
  page.shareToWeChat()
  assert.equal(shared.length, 1)
  assert.equal(shared[0].path, 'poster-2')
  assert.equal(shared[0].needShowEntrance, false)
  assert.deepEqual(saved, [])
  shared[0].fail({ errMsg: 'showShareImageMenu:fail cancel' })
  shared[0].complete()
  assert.deepEqual(toasts, [])
  page.shareToWeChat()
  assert.equal(shared.length, 2)
})

test('图片菜单不可用时提示相册路径，不自动保存', async () => {
  const { page, saved, toasts } = load([item], { shareAvailable: false })
  await page.build()
  page.shareToWeChat()
  assert.match(toasts[0], /保存到相册/)
  assert.deepEqual(saved, [])
})

test('标题和地点完整换行，导出的图片随内容增高', async () => {
  const title = '家庭事项'.repeat(12)
  const place = '社区活动中心东门旁'.repeat(10)
  const { page, text, exports, positions } = load([item, item, { ...item, title, place }])
  await page.build()
  const longPoster = exports[1]
  assert.ok(longPoster.height > exports[0].height)
  assert.equal(longPoster.destWidth, 1200)
  assert.equal(longPoster.destHeight, longPoster.height * 2)
  assert.ok(text.join('').includes(title))
  assert.ok(text.join('').includes(place))
  assert.ok(positions.at(-1).y < longPoster.height)
})


test('多图保存首张或中途权限失败时停止且保留全部预览，取消设置后可重试',async()=>{
 for(const saveFailureAt of [1,2]){
  const {page,saved,modals,toasts}=load([item,item,item,item,item],{saveFailureAt})
  await page.build()
  const images=Array.from(page.data.images)
  assert.equal(images.length,3)
  await page.save()
  assert.equal(saved.length,saveFailureAt)
  assert.equal(page.data.saving,false)
  assert.deepEqual(Array.from(page.data.images),images)
  assert.equal(toasts.some(t=>t.includes('已保存')),false)
  assert.equal(modals[0].title,'图片未全部保存')
  modals[0].success({confirm:false})
  page.selectImage({currentTarget:{dataset:{index:2}}})
  assert.equal(page.data.activeImage,2)
  await page.save()
  assert.equal(saved.length,saveFailureAt+3)
  assert.equal(page.data.saving,false)
  assert.ok(toasts.some(t=>t.includes('已保存')))
 }
})
