const fs = require('fs')
const script = `
try{
const click=(a,v=0)=>{let el=document.querySelector('[data-a="'+a+'"][data-v="'+v+'"]');if(!el)throw Error(a+v);el.click()}
const switchMember=i=>{
  click('tab',3);click('open','myFamily');click('who',i)
  check(document.querySelector('.account-name').textContent===demo.data.people[i])
  click('tab',i===2?1:0)
}
const action=a=>document.querySelector('[data-a="'+a+'"]').click()
const check=x=>{if(!x)throw Error(document.body.innerText)}
const enter=(k,v)=>{let el=document.querySelector('[data-k="'+k+'"]');el.value=v;el.oninput()}
check(document.querySelector('.navitem.active').textContent.trim()==='首页')
check(!document.querySelector('.plus'))
click('slot',0);check(document.body.innerText.includes('今天早餐'))
click('slot',2)
for(const tab of [1,2,3,0]){
  click('tab',tab)
  check(document.querySelectorAll('.navitem.active').length===1)
  document.querySelectorAll('.navitem').forEach((el,index)=>{
    const i=[1,0,2,3][index]
    check(el.classList.contains('active')===(i===tab))
    check(el.querySelector('img').src===assets['/assets/nav'+i+(i===tab?'-active':'')+'.svg'])
  })
}
click('tab',3)
check(document.querySelector('.navitem.active').textContent.trim()==='我的')
check(document.querySelectorAll('.week .date-cell').length===7)
check(document.querySelectorAll('.diary-row').length===3)
click('month');click('month',-1);click('logDay',demo.data.today)
action('profile');enter('draftName','主厨');action('saveProfile')
check(document.querySelector('.account-name').textContent==='主厨')
const picker=wx.chooseMedia
const portrait=Object.values(assets).find(s=>s.startsWith('data:image/jpeg;base64,'))
wx.chooseMedia=({success})=>success({tempFiles:[{tempFilePath:portrait}]})
action('profile');action('avatar')
check(document.querySelector('.avatar-preview img').src===portrait)
action('saveProfile')
check(document.querySelector('.account-avatar img').src===portrait)
action('profile');action('resetAvatar');action('saveProfile')
check(!document.querySelector('.account-avatar img'))
wx.chooseMedia=picker
action('taste');enter('draftAvoid','香菜');action('saveTaste')
check(document.querySelector('.preferences').innerText.includes('香菜'))
action('preferences');click('samples',0);action('savePreferences')
check(!document.querySelector('.sample-mark'))
click('logMeal',2);enter('draftFoods','馄饨');action('saveLog')
check(document.querySelector('.diary').innerText.includes('馄饨'))
switchMember(0);click('tab',3)
check(!document.querySelector('.diary').innerText.includes('馄饨'))
switchMember(2);click('tab',3)
check(document.querySelector('.diary').innerText.includes('馄饨'))
click('logMeal',2);click('open','removeLog');action('clearLog')
check(!document.querySelector('.diary').innerText.includes('馄饨'))
click('tab',2);click('edit');enter('form.name','红烧肉');click('store')
switchMember(0);click('suggest');enter('wishName','炒青菜');enter('wishNote','少盐');click('sendWish')
check(document.querySelectorAll('.plus').length===1)
switchMember(2);click('tab',2)
document.querySelector('[data-a="adopt"]').click();check(document.querySelector('[data-k="form.name"]').value==='炒青菜');click('store')
switchMember(0);check(document.body.innerText.includes('已上架'))
click('cat',3);check(!document.querySelector('.plus'))
click('cat',1);check(document.querySelectorAll('.plus').length===2)
click('cat',0)
const ids=Array.from(document.querySelectorAll('.plus'),el=>el.dataset.v)
check(document.querySelector('.plus').getBoundingClientRect().height>=44)
click('pick',ids[0]);check(document.querySelector('.picked-card .yes').getAttribute('aria-label').startsWith('取消选择'))
check(document.querySelector('.bar').textContent.includes('未提交'))
check(document.querySelector('.bar').getBoundingClientRect().bottom<=document.querySelector('.nav').getBoundingClientRect().top)
click('pick',ids[0]);check(!document.querySelector('.picked-card')&&document.querySelector('.plus img').src===assets['/assets/add.svg'])
click('pick',ids[0]);click('open','cart');enter('note','少糖');click('submit')
click('tab',0);click('open','cart');check(document.querySelector('[data-k="note"]').value==='少糖')
document.querySelector('.sheet [data-a="pick"]').click();check(!document.querySelector('.sheet'))
click('pick',ids[0]);click('open','cart');enter('note','少盐');click('submit')
check(document.body.innerText.includes('少盐')&&!document.body.innerText.includes('少糖'))
click('open','cancel');click('open','');check(document.body.innerText.includes('少盐'))
click('open','cancel');click('cancel');check(!document.querySelector('.card'))
click('tab',0);click('pick',ids[0]);click('open','cart');check(!document.querySelector('[data-k="note"]').value)
enter('note','少糖');click('submit')
switchMember(1);click('pick',ids[0]);click('pick',ids[1]);click('open','cart');click('submit')
switchMember(2);check(document.body.innerText.includes('2 人想吃')&&document.body.innerText.includes('少糖'))
check(document.querySelector('.decision.accepted').textContent.trim()==='要做');click('choose',ids[1]);check(document.querySelector('.decision:not(.accepted)').textContent.trim()==='不做')
click('open','confirm')
check(document.querySelectorAll('.sheet .line').length===1)
check(document.querySelector('.sheet').innerText.includes('停止本轮点单'))
click('confirm');click('done');check(document.body.innerText.includes('开饭啦'))
click('tab',0);check(!document.querySelector('.plus'))
check(!document.querySelector('[data-v="families"],[data-a="create"],[data-a="home"]'))
click('tab',1);click('open','reopen');click('reopen')
check(document.body.innerText.includes('2 人想吃'))
click('open','confirm');click('confirm');click('done');click('open','next');click('next')
check(document.body.innerText.includes('第2轮')&&!document.querySelector('.card'))
click('open','history');check(document.querySelector('.sheet').innerText.includes('少糖'));click('open','')
switchMember(1)
document.querySelectorAll('.day-option')[1].click()
click('pick',ids[1]);click('open','cart');check(document.querySelector('.sheet').innerText.includes('明天晚餐'));click('submit')
check(document.body.innerText.includes('明天晚餐'))
document.querySelectorAll('.day-option')[0].click();check(!document.querySelector('.card'));click('open','history')
check(!document.querySelector('.sheet').innerText.includes('少糖'))
document.title='PASS'
}catch(e){document.title='FAIL '+e.message}
`
fs.writeFileSync(
  'work/test.html',
  fs
    .readFileSync('预览.html', 'utf8')
    .replace(
      'Page(demo)',
      "wx.setStorageSync('jlc-v1',{active:0,homes:[{...require('../services/local').family('测试家庭'),samplesInstalled:true}]});Page(demo)"
    )
    .replace('</script>', script + '</script>')
)
