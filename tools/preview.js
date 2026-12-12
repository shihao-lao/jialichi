const fs = require('fs')
const read = (ext) =>
  fs.readFileSync(
    ext === 'wxss' ? 'mini/app.wxss' : 'tools/demo/home.' + ext,
    'utf8'
  )
const tpl = read('wxml')
  .replace(/<image/g, '<img')
  .replace(/\bview\b/g, 'div')
const css = read('wxss')
  .replace(/page\{/, 'body{')
  .replace(/(\d+)rpx/g, (_, n) => n / 7.5 + 'rem')
const assets = Object.fromEntries(
  fs
    .readdirSync('mini/assets')
    .map((x) => [
      '/assets/' + x,
      'data:image/svg+xml;base64,' +
        fs.readFileSync('mini/assets/' + x).toString('base64')
    ])
)
fs.writeFileSync(
  '预览.html',
  `<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>家里吃 · 本机体验</title>
<style>
html{font-size:min(1vw,4.3px);background:#e9e6dd}body{margin:auto;max-width:430px;min-height:100vh;font-family:"Microsoft YaHei",sans-serif}
block{display:contents}[bindtap]{cursor:pointer}img{object-fit:cover}input{display:block;border:0;font:inherit;width:calc(100% - 44rem / 7.5)}
${css}
.sheet,.nav,.bar,.mask{margin:auto;max-width:430px;box-sizing:border-box}.bar{max-width:394px}.pot{object-fit:contain}
</style><template id="tpl">${tpl}</template><main></main><script>
const assets=${JSON.stringify(assets)}
${fs.readFileSync('tools/browser.js', 'utf8')}
const bundle={}
function require(id){return bundle[id]}

;(function(module){const categories = ['全部','荤菜','素菜','汤羹','主食']
const key = 'jlc-v1'
const seed = [
 ['外婆红烧肉',1,'小火慢炖，配米饭刚刚好',45],
 ['番茄炒蛋',2,'酸甜多汁，鸡蛋嫩滑',10],
 ['葱香鸡腿',1,'煎至金黄，撒一把小葱',25],
 ['青菜豆腐汤',3,'清淡鲜甜，暖胃又暖心',15],
 ['蒜蓉小青菜',2,'大火快炒，清脆爽口',8],
 ['黄金蛋炒饭',4,'粒粒分明，葱香十足',12]
].map(([name,c,desc,time],i)=>({id:i+1,name,c,desc,time,img:'/assets/'+i+'.svg',live:true}))
function family(name, dishes=[]) {
 return {name,dishes,meals:{}}
}

function load(){return wx.getStorageSync(key)||{active:0,homes:[family('幸福小家',seed)]}}
function persist(data){wx.setStorageSync(key,data)}
module.exports={categories,family,load,persist}
 bundle["../services/local"]=module.exports})({})
;(function(module){function day(d=new Date()){
 const cn=new Date(d.getTime()+8*3600000)
 return cn.toISOString().slice(0,10)
}
function toggle(cart,id){return cart.includes(id)?cart.filter(i=>i!==id):cart.concat(id)}
function aggregate({orders,status,chosen}){
 const list=[]
 for(const order of orders){
  for(const dish of order.items){
   let row=list.find(x=>x.id===dish.id)
   if(!row){row={...dish,names:[],selected:!status||chosen.includes(dish.id)};list.push(row)}
   row.names.push(order.name)
  }
 }
 return list
}
function replaceOrder(orders,order){return [...orders.filter(o=>o.uid!==order.uid),order]}
function canAdvance(status,next){return (status===0&&next===1)||(status===1&&next===2)}
module.exports={day,toggle,aggregate,replaceOrder,canAdvance}
 bundle["../domain/meal"]=module.exports})({})
;(function(module){const {categories,family,load,persist}=require('../services/local')
const {day,toggle,aggregate,replaceOrder,canAdvance}=require('../domain/meal')
module.exports=()=>({
 data:{categories,slots:['早餐','午餐','晚餐'],people:['小满','阿禾','大厨'],tabs:['点菜','餐桌','厨房','家庭'],
 tab:0,cat:0,slot:2,who:0,modal:'',cart:[],note:'',form:{},ready:false},
 onLoad(){
  this.db=load()
  this.refresh()
 },
 onShow(){if(this.data.ready)this.refresh()},
 refresh(patch={}){
  const s={...this.data,...patch}, h=this.db.homes[this.db.active]
  const date=day(), id=date+s.slots[s.slot]
  const m=h.meals[id]||{orders:[],status:0,chosen:[]}
  const list=aggregate(m)
 const mine=m.orders.find(o=>o.uid==='demo-'+s.who)
  const dishes=h.dishes.map(d=>({...d,kind:categories[d.c],picked:s.cart.includes(d.id)}))
  const menu=dishes.filter(d=>d.live&&(!s.cat||d.c===s.cat))
  this.h=h; this.mid=id; this.m=m
  this.setData({...patch,ready:true,date,home:h.name,homes:this.db.homes.map(x=>x.name),active:this.db.active,
   chef:s.who===2,dishes,menu,list,orders:m.orders,status:m.status,
   phase:['点单中','准备中','开饭啦'][m.status],mine:!!mine,
   picked:dishes.filter(d=>d.picked&&d.live),notes:m.orders.filter(o=>o.note)})
 },
 save(patch={}){
  try{persist(this.db)}
  catch(e){this.db=load();this.refresh();return this.tip('存储空间不足，请清理后重试')}
  this.refresh({modal:'',...patch})
 },
 tip(title){wx.showToast({title,icon:'none'})},
 input(e){this.setData({[e.currentTarget.dataset.k]:e.detail.value})},
 tap(e){
  const {a,v}=e.currentTarget.dataset, n=Number(v), s=this.data
  const reset={cart:[],note:'',cat:0,modal:''}
  if(day()!==s.date){this.refresh(reset);return this.tip('已更新为今天的菜单')}
  if(['edit','store','live','choose','confirm','done','photo'].includes(a)&&!s.chef)return this.tip('请先在家庭页切换为大厨')
  switch(a){
   case 'tab':return this.refresh({tab:n,modal:''})
   case 'cat':return this.refresh({cat:n})
   case 'slot':if(n!==s.slot)this.refresh({...reset,slot:n});return
   case 'who':return this.refresh({...reset,who:n,tab:n===2?1:0})
   case 'open':return this.setData({modal:v,newHome:''})
   case 'home':this.db.active=n;return this.save({...reset,tab:0})
   case 'create':{
    const name=s.newHome.trim()
    if(!name||s.homes.includes(name))return this.tip('请输入新的家庭名称')
    this.db.active=this.db.homes.push(family(name))-1
    return this.save({...reset,tab:2,who:2})
   }
   case 'pick':if(!s.status)this.refresh({cart:toggle(s.cart,n)});return
   case 'submit':{
    if(s.status||!s.picked.length)return
    const name=s.people[s.who]
    this.m.orders=replaceOrder(this.m.orders,{uid:'demo-'+s.who,name,note:s.note.trim(),items:s.picked.map(({id,name})=>({id,name}))})
    this.h.meals[this.mid]=this.m
    this.save({...reset,tab:1});return
   }
   case 'choose':if(s.status)return;return this.setData({list:s.list.map(x=>x.id===n?{...x,selected:!x.selected}:x)})
   case 'confirm':
    if(!canAdvance(s.status,1))return
    this.m.chosen=s.list.filter(x=>x.selected).map(x=>x.id)
    if(!this.m.chosen.length)return this.tip('至少选一道菜')
    this.m.status=1;return this.save()
   case 'done':if(canAdvance(s.status,2)){this.m.status=2;this.save()}return
   case 'live':{
    const d=this.h.dishes.find(x=>x.id===n);d.live=!d.live
    return this.save({cart:s.cart.filter(i=>i!==n)})
   }
   case 'edit':return this.setData({modal:'dish',form:{...(this.h.dishes.find(x=>x.id===n)||{c:1,name:'',desc:'',time:'',live:true,img:''})}})
   case 'kind':return this.setData({'form.c':n})
   case 'photo':return wx.chooseMedia({count:1,mediaType:['image'],success:r=>{
    wx.saveFile({tempFilePath:r.tempFiles[0].tempFilePath,success:f=>this.setData({'form.img':f.savedFilePath}),fail:()=>this.tip('图片保存失败')})
   }})
   case 'store':{
    const d={...s.form,name:s.form.name.trim()}
    if(!d.name)return this.tip('请填写菜名')
    if(d.time&&!/^[1-9]\d{0,2}$/.test(d.time))return this.tip('请输入1到999分钟')
    if(d.id)this.h.dishes=this.h.dishes.map(x=>x.id===d.id?d:x)
    else this.h.dishes.unshift({...d,id:Date.now()})
    return this.save({cat:0})
   }
  }
 }
})
 bundle["../pages/demo"]=module.exports})({})
Page(bundle['../pages/demo']())
</script></html>`
)
