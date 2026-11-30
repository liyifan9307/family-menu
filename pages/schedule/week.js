const S=require('../../utils/schedule')
const auth=require('../../utils/auth')
const weekdays=['周日','周一','周二','周三','周四','周五','周六']

Page({
 data:{loading:true,error:'',days:[]},
 onShow(){return this.reload()},
 onHide(){this.sequence=(this.sequence||0)+1},
 onUnload(){this.onHide()},
 onPullDownRefresh(){return this.reload().finally(()=>wx.stopPullDownRefresh())},
 async reload(){
  const sequence=this.sequence=(this.sequence||0)+1
  const familyId=this.familyId=auth.getCurrentFamilyId()
  const current=()=>sequence===this.sequence&&familyId===auth.getCurrentFamilyId()
  const today=S.today()
  this.setData({loading:true,error:'',days:[]})
  try{
   const days=await Promise.all(Array.from({length:7},async(_,index)=>{
    const date=S.shift(today,index)
    const {items}=await S.all('listByDate',{familyId,date})
    const weekday=weekdays[new Date(date+'T00:00:00Z').getUTCDay()]
    return {date,label:index===0?'今天 · '+weekday:weekday,items:S.display(items)}
   }))
   if(current())this.setData({days,loading:false})
  }catch(error){
   if(!current())return
   this.setData({loading:false,error:error.message||'无法读取安排，请重试'})
   if(S.lost(error))S.handleLost()
  }
 },
 openDay(e){
  if(this.familyId!==auth.getCurrentFamilyId())return this.reload()
  wx.navigateTo({url:'/pages/schedule/schedule?date='+encodeURIComponent(e.currentTarget.dataset.date)+'&familyId='+encodeURIComponent(this.familyId)})
 },
 openItem(e){
  if(this.familyId!==auth.getCurrentFamilyId())return this.reload()
  wx.navigateTo({url:'/pages/schedule/schedule?scheduleId='+encodeURIComponent(e.currentTarget.dataset.id)+'&familyId='+encodeURIComponent(this.familyId)})
 },
})
