const S = require('../../utils/schedule')
const auth = require('../../utils/auth')
const format = ms => new Date(ms + 8 * 3600000).toISOString().slice(0,16).replace('T',' ')
const showItem = item => S.display([item])[0]

Page({
  data:{loading:true,saving:false,unknownRestore:false,rows:[],snapshot:null,result:null,error:'',errorCode:'',nextCursor:null},
  onLoad(options){this.familyId=options.familyId||auth.getCurrentFamilyId()},
  onShow(){
    if(this.familyId!==auth.getCurrentFamilyId())return this.invalidate()
    if(this.pending&&this.data.saving){
      this.setData({saving:false,unknownRestore:true,error:'恢复结果待确认，请重试原请求',errorCode:'UNKNOWN'})
      return
    }
    if(this.data.result||this.pending)return
    return this.data.snapshot ? this.inspectId(this.data.snapshot.item._id) : this.load()
  },
  onHide(){this.seq=(this.seq||0)+1},
  onUnload(){this.onHide()},
  invalidate(){
    this.seq=(this.seq||0)+1
    this.pending=null
    this.setData({rows:[],nextCursor:null,snapshot:null,result:null,loading:false,saving:false,unknownRestore:false,error:'当前家庭已切换或无法访问',errorCode:'NOT_MEMBER'})
  },
  fail(error) {
    if(S.lost(error)||error.code==='NO_PERMISSION')return this.invalidate()
    const known=error.code&&error.code!=='SERVER_ERROR'
    if(known)this.pending=null
    this.setData({loading:false,unknownRestore:!!this.pending,error:this.pending?'恢复结果待确认，请重试原请求':error.message||'暂时无法完成，请重试',errorCode:error.code||'UNKNOWN'})
  },
  async load(append=false) {
    if(this.familyId!==auth.getCurrentFamilyId())return this.invalidate()
    this.retryAppend=append
    const seq=this.seq=(this.seq||0)+1
    this.setData({loading:true,error:'',errorCode:'',snapshot:null,result:null,...(append?{}:{rows:[],nextCursor:null})})
    try {
      const r=await S.call('listScheduleTrash',{familyId:this.familyId,cursor:append?this.data.nextCursor:null})
      if(seq!==this.seq||this.familyId!==auth.getCurrentFamilyId())return
      const rows=r.items.map(item=>({...item,deletedLabel:format(item.deletedAt),expiryLabel:format(item.expiresAt)}))
      this.setData({loading:false,rows:(append?this.data.rows:[]).concat(rows),nextCursor:r.nextCursor})
    }catch(error){if(seq===this.seq)this.fail(error)}
  },
  more(){if(!this.data.loading&&this.data.nextCursor)return this.load(true)},
  async inspectId(scheduleId) {
    this.target=scheduleId
    const seq=this.seq=(this.seq||0)+1
    this.setData({loading:true,error:'',errorCode:'',snapshot:null,result:null})
    try {
      const snapshot=await S.call('getScheduleRestorePreview',{familyId:this.familyId,scheduleId})
      if(seq!==this.seq||this.familyId!==auth.getCurrentFamilyId())return
      this.setData({snapshot:{...snapshot,item:showItem(snapshot.item),expiryLabel:format(snapshot.expiresAt)},loading:false})
    }catch(error){if(seq===this.seq)this.fail(error)}
  },
  inspect(event){if(!this.data.loading)return this.inspectId(event.currentTarget.dataset.id)},
  backToList(){if(this.pending)return;this.target='';return this.load()},
  retry(){
    if(this.data.errorCode==='NOT_MEMBER')return S.handleLost()
    if(this.pending)return this.restore()
    if(this.target)return this.inspectId(this.target)
    return this.load(!!this.retryAppend)
  },
  confirm(){
    if(!this.data.snapshot||this.data.saving)return
    if(this.pending)return this.restore()
    const {item}=this.data.snapshot
    wx.showModal({title:'恢复这条事项？',content:'「'+item.title+'」将回到 '+item.date+'，沿用原状态和清单。',confirmText:'恢复事项',success:r=>{if(r.confirm)this.restore()}})
  },
  async restore(){
    const s=this.data.snapshot
    if(this.data.saving||(!s&&!this.pending))return
    if(this.familyId!==auth.getCurrentFamilyId())return this.invalidate()
    if(!this.pending)this.pending={familyId:this.familyId,scheduleId:s.item._id,expectedVersion:s.expectedVersion,previewToken:s.previewToken,requestId:S.requestId()}
    const seq=this.seq
    this.setData({saving:true,unknownRestore:false,error:'',errorCode:''})
    try {
      const result=await S.call('restoreSchedule',this.pending)
      if(seq!==this.seq||this.familyId!==auth.getCurrentFamilyId())return
      this.pending=null
      this.setData({snapshot:null,result:{...result,item:showItem(result.item)}})
    }catch(error){
      if(seq!==this.seq)return
      this.fail(error)
      if(['ALREADY_RESTORED','TRASH_EXPIRED','NOT_FOUND','VERSION_CONFLICT','RESTORE_PREVIEW_CHANGED'].includes(error.code))this.setData({snapshot:null})
    }finally{if(seq===this.seq)this.setData({saving:false})}
  },
  openRestored(){
    const id=this.data.result?.item._id||this.target
    if(id)wx.navigateTo({url:'/pages/schedule/schedule?scheduleId='+encodeURIComponent(id)+'&familyId='+encodeURIComponent(this.familyId)})
  },
})
