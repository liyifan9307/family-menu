const S = require('../../utils/schedule')
const auth = require('../../utils/auth')

const choices = {
  kind:[['birthday','生日'],['anniversary','纪念日'],['certificate','证件到期'],['other','其他']],
  repeat:[['none','不重复'],['year','每年重复']],
  leadDays:[[null,'不提醒'],[0,'当天'],[1,'提前 1 天'],[3,'提前 3 天'],[7,'提前 7 天']],
}
const blank = today => ({title:'',date:today,kind:'birthday',repeat:'year',leadDays:3,note:''})
const labels = Object.fromEntries(Object.entries(choices).map(([key,list])=>[key,list.map(([,label])=>label)]))
const format = item => ({
  ...item,
  kindLabel:choices.kind.find(([value])=>value===item.kind)?.[1]||'其他',
  repeatLabel:choices.repeat.find(([value])=>value===item.repeat)?.[1]||'不重复',
  reminderLabel:choices.leadDays.find(([value])=>value===item.leadDays)?.[1]||'不提醒',
  countdown:item.days===null?'没有下一次日期':item.days===0?'就是今天':item.days>0?'还有 '+item.days+' 天':'已过 '+(-item.days)+' 天',
})
const displayForm = fields => ({
  form:fields,
  formKind:Math.max(0,choices.kind.findIndex(([value])=>value===fields.kind)),
  formRepeat:Math.max(0,choices.repeat.findIndex(([value])=>value===fields.repeat)),
  formLead:Math.max(0,choices.leadDays.findIndex(([value])=>value===fields.leadDays)),
  noteLength:[...(fields.note||'')].length,
  leapAnniversary:fields.repeat==='year'&&fields.date.slice(5)==='02-29',
})
const editable = item => Object.fromEntries(Object.keys(blank(item.date)).map(key=>[key,item[key]]))
const validDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value)&&!value.startsWith('0000')&&
  Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value
const definite = error => !!error.code&&error.code!=='SERVER_ERROR'

Page({
  data:{
    mode:'list',group:'upcoming',upcoming:[],past:[],loading:true,
    issue:'',blocked:false,day:'',fieldsError:'',focusField:'',busy:false,conflict:false,
    unknownSave:false,unknownDelete:false,modal:'',item:null,permissions:{},
    options:labels,...displayForm(blank('')),
  },
  onLoad(query={}) {
    this.familyId=auth.getCurrentFamilyId()
    this.dateId=query.id||''
    if(!this.familyId||(query.familyId&&query.familyId!==this.familyId)){
      this.block('家庭已切换，请从当前家庭重新打开')
      return
    }
    if(this.dateId)this.setData({mode:'detail'})
  },
  onShow() {
    if(!this.safeFamily()||this.data.mode==='editor'||this.data.busy)return
    if(this.data.mode==='detail')return this.loadDetail()
    return this.loadList()
  },
  onUnload() {
    this.closed=true
    this.seq=(this.seq||0)+1
    if(wx.disableAlertBeforeUnload)wx.disableAlertBeforeUnload()
  },
  onPullDownRefresh() {
    return Promise.resolve(this.onShow()).finally(()=>wx.stopPullDownRefresh())
  },
  safeFamily() {
    if(this.closed||this.data.blocked)return false
    if(this.familyId!==auth.getCurrentFamilyId()){
      this.block('家庭已切换，请从当前家庭重新打开')
      return false
    }
    return true
  },
  block(issue) {
    this.seq=(this.seq||0)+1
    this.pending=null
    this.setData({blocked:true,issue,loading:false,upcoming:[],past:[],item:null,permissions:{},
      ...displayForm(blank('')),modal:'',unknownSave:false,unknownDelete:false})
    this.guardExit(false)
  },
  guardExit(enable) {
    if(this.exitGuard===enable)return
    this.exitGuard=enable
    if(enable&&wx.enableAlertBeforeUnload)wx.enableAlertBeforeUnload({message:'仍有未保存的日期内容，确认退出？'})
    else if(!enable&&wx.disableAlertBeforeUnload)wx.disableAlertBeforeUnload()
  },
  familyEntry() { S.handleLost() },
  request(action,data={}) { return S.call(action,{...data,familyId:this.familyId}) },
  permissionFailure(error) {
    if(S.lost(error)){
      this.block(error.message||'当前账号已无法访问这个家庭')
      return true
    }
    return false
  },
  async loadList() {
    if(!this.safeFamily())return
    const seq=this.seq=(this.seq||0)+1
    this.setData({loading:true,issue:'',upcoming:[],past:[]})
    try{
      const result=await S.all('listImportantDates',{familyId:this.familyId})
      if(seq!==this.seq||!this.safeFamily())return
      const rows=result.items.map(format)
      const compare=(a,b)=>a.nextDate.localeCompare(b.nextDate)||a.id.localeCompare(b.id)
      this.setData({
        loading:false,day:result.today,upcoming:rows.filter(row=>row.days!==null&&row.days>=0).sort(compare),
        past:rows.filter(row=>row.days===null||row.days<0).sort((a,b)=>{
          if(a.nextDate&&b.nextDate)return -compare(a,b)
          return (b.nextDate||'').localeCompare(a.nextDate||'')||a.id.localeCompare(b.id)
        }),
      })
    }catch(error){
      if(seq!==this.seq||!this.safeFamily())return
      if(!this.permissionFailure(error))this.setData({loading:false,issue:error.message||'暂时无法读取重要日期'})
    }
  },
  async loadDetail() {
    if(!this.safeFamily())return
    const seq=this.seq=(this.seq||0)+1
    this.setData({loading:true,issue:'',item:null,permissions:{}})
    try{
      const r=await this.request('getImportantDate',{dateId:this.dateId})
      if(seq!==this.seq||!this.safeFamily())return
      this.showDetail(r)
    }catch(error){
      if(seq!==this.seq||!this.safeFamily())return
      if(!this.permissionFailure(error))this.setData({loading:false,item:null,permissions:{},issue:error.message||'暂时无法读取这条日期'})
    }
  },
  showDetail(result) {
    this.dateId=result.item.id
    const fromEditor=this.data.mode==='editor'
    this.setData({mode:'detail',loading:false,issue:'',item:format(result.item),permissions:result.permissions,day:result.today},()=>{
      if(fromEditor)wx.pageScrollTo({scrollTop:0,duration:0})
    })
  },
  setGroup(e) {
    const {group}=e.currentTarget.dataset
    if(['past','upcoming'].includes(group))this.setData({group})
  },
  open(e) {
    if(!this.safeFamily())return
    this.dateId=e.currentTarget.dataset.id
    this.setData({mode:'detail'})
    return this.loadDetail()
  },
  backToList() {
    if(!this.safeFamily()||this.data.busy||this.data.unknownDelete)return
    this.dateId=''
    this.setData({mode:'list',item:null,permissions:{},modal:'',fieldsError:''})
    return this.loadList()
  },
  startForm(item) {
    if(!this.safeFamily()||this.data.busy)return
    this.seq=(this.seq||0)+1
    const fields=item?editable(item):blank(this.data.day||S.today())
    this.formId=item?.id||''
    this.formVersion=item?.version
    this.initial=JSON.stringify(fields)
    this.pending=null
    this.setData({mode:'editor',loading:false,...displayForm(fields),fieldsError:'',focusField:'',issue:'',
      conflict:false,unknownSave:false,missing:false,modal:'',isEditing:!!item})
  },
  add() { this.startForm(null) },
  edit() { if(this.data.item&&this.data.permissions.edit)this.startForm(this.data.item) },
  input(e) {
    const {key}=e.currentTarget.dataset
    if(['title','note'].includes(key))this.updateForm(key,e.detail.value)
  },
  dateChange(e) {this.updateForm('date',e.detail.value)},
  optionChange(e) {
    const {key}=e.currentTarget.dataset
    const choice=choices[key]?.[Number(e.detail.value)]
    if(choice)this.updateForm(key,choice[0])
  },
  updateForm(key,value) {
    if(this.data.busy||this.data.unknownSave||!this.safeFamily())return
    const form={...this.data.form,[key]:value}
    this.setData({...displayForm(form),fieldsError:'',focusField:''})
    this.guardExit(JSON.stringify(form)!==this.initial)
  },
  cancelForm() {
    if(this.data.busy||this.data.unknownSave)return
    if(JSON.stringify(this.data.form)!==this.initial)this.setData({modal:'discard'})
    else this.discard()
  },
  discard() {
    this.guardExit(false)
    this.pending=null
    this.setData({modal:'',fieldsError:'',unknownSave:false})
    if(this.formId){this.setData({mode:'detail'});return this.loadDetail()}
    return this.backToList()
  },
  showFieldError(message,key) {
    this.setData({fieldsError:message,focusField:key||''},()=>{
      wx.pageScrollTo({selector:key==='title'?'#date-title':key==='date'?'#date-value':key==='note'?'#date-note':'#important-date-error',duration:160})
    })
  },
  async save() {
    if(!this.safeFamily()||this.data.busy||this.data.conflict)return
    if(!this.pending){
      const f=this.data.form
      if(!f.title.trim()||[...f.title.trim()].length>30){this.showFieldError('请填写 1～30 字的名称','title');return}
      if(!validDate(f.date)){this.showFieldError('请填写有效的公历日期','date');return}
      if([...f.note.trim()].length>120){this.showFieldError('备注最多 120 字','note');return}
      this.pending={requestId:S.requestId(),fields:{...f,title:f.title.trim(),note:f.note.trim()},
        ...(this.formId?{dateId:this.formId,expectedVersion:this.formVersion}:{})}
    }
    this.setData({busy:true,fieldsError:'',focusField:''})
    try{
      const result=await this.request('saveImportantDate',this.pending)
      if(!this.safeFamily())return
      this.pending=null
      this.guardExit(false)
      this.setData({unknownSave:false,conflict:false,...displayForm(blank(''))})
      this.showDetail(result)
      wx.showToast({title:'重要日期已保存',icon:'success'})
    }catch(error){
      if(!this.safeFamily())return
      if(this.permissionFailure(error))return
      if(definite(error))this.pending=null
      if(error.code==='NOT_FOUND'){
        this.setData({unknownSave:false,conflict:false,missing:true})
        this.showFieldError('这条日期已被删除，可以复制草稿并返回列表')
      }else if(error.code==='NO_PERMISSION'){
        this.guardExit(false)
        this.setData({mode:'detail',item:null,permissions:{},issue:'你已没有编辑此日期的权限',...displayForm(blank(''))})
      }else{
        this.setData({unknownSave:!!this.pending,conflict:error.code==='VERSION_CONFLICT'})
        this.showFieldError(this.pending?'保存结果待确认。请重试原提交。':error.message||'保存失败，已保留填写内容')
      }
    }finally{
      if(this.safeFamily())this.setData({busy:false})
    }
  },
  copyDraft() {
    const f=this.data.form
    wx.setClipboardData({data:[f.title,f.date,f.note].filter(Boolean).join('\n')})
  },
  async latest() {
    if(this.data.busy||!this.safeFamily())return
    this.setData({busy:true})
    try{
      const result=await this.request('getImportantDate',{dateId:this.formId})
      if(!this.safeFamily())return
      if(!result.permissions.edit){
        this.showDetail(result)
        this.guardExit(false)
        this.setData({fieldsError:'',conflict:false,...displayForm(blank(''))})
        return
      }
      this.setData({latest:format(result.item),modal:'latest'})
    }catch(error){
      if(!this.safeFamily())return
      if(this.permissionFailure(error))return
      if(error.code==='NOT_FOUND')this.setData({missing:true,conflict:false})
      this.showFieldError(error.message||'暂时无法读取最新日期')
    }finally{
      if(this.safeFamily())this.setData({busy:false})
    }
  },
  keepDraft() {
    this.formVersion=this.data.latest.version
    this.setData({modal:'',conflict:false,fieldsError:'已核对最新版，请确认本次修改后保存'})
  },
  askDelete() {
    if(this.data.permissions.delete&&this.safeFamily())this.setData({modal:'delete',fieldsError:''})
  },
  async remove() {
    if(!this.safeFamily()||this.data.busy||!this.data.item)return
    if(!this.pendingDelete)this.pendingDelete={dateId:this.dateId,expectedVersion:this.data.item.version,requestId:S.requestId()}
    this.setData({busy:true,fieldsError:''})
    try{
      await this.request('deleteImportantDate',this.pendingDelete)
      if(!this.safeFamily())return
      this.pendingDelete=null
      this.setData({busy:false,unknownDelete:false})
      await this.backToList()
      if(this.safeFamily())wx.showToast({title:'已删除',icon:'success'})
    }catch(error){
      if(!this.safeFamily())return
      if(this.permissionFailure(error))return
      if(definite(error))this.pendingDelete=null
      this.setData({unknownDelete:!!this.pendingDelete,fieldsError:this.pendingDelete?'删除结果待确认，请重试原提交':error.message||'删除失败'})
      if(['NOT_FOUND','VERSION_CONFLICT','NO_PERMISSION'].includes(error.code)){
        this.setData({modal:'',fieldsError:''})
        await this.loadDetail()
      }
    }finally{
      if(this.safeFamily())this.setData({busy:false})
    }
  },
  closeModal() {
    if(!this.data.busy&&!this.data.unknownDelete)this.setData({modal:'',fieldsError:this.data.mode==='editor'?this.data.fieldsError:''})
  },
  noop() {},
})
