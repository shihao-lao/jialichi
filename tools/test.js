const fs = require('fs')
const script = `
try{
const click=(a,v=0)=>{let el=document.querySelector('[data-a="'+a+'"][data-v="'+v+'"]');if(!el)throw Error(a+v);el.click()}
const check=x=>{if(!x)throw Error(document.body.innerText)}
const enter=(k,v)=>{let el=document.querySelector('[data-k="'+k+'"]');el.value=v;el.oninput()}
check(!document.querySelector('.plus'))
click('tab',2);click('edit');enter('form.name','红烧肉');click('store')
click('tab',3);click('who',0);click('suggest');enter('wishName','炒青菜');enter('wishNote','少盐');click('sendWish')
check(document.querySelectorAll('.plus').length===1)
click('tab',3);click('who',2);click('tab',2)
document.querySelector('[data-a="adopt"]').click();check(document.querySelector('[data-k="form.name"]').value==='炒青菜');click('store')
click('tab',3);click('who',0);check(document.body.innerText.includes('已上架，可点菜'))
const ids=Array.from(document.querySelectorAll('.plus'),el=>el.dataset.v)
click('pick',ids[0]);click('open','cart');enter('note','少糖');click('submit')
click('tab',3);click('who',1);click('pick',ids[0]);click('pick',ids[1]);click('open','cart');click('submit')
click('tab',3);click('who',2);check(document.body.innerText.includes('2 人想吃')&&document.body.innerText.includes('少糖'))
click('choose',ids[1]);click('confirm');click('done');check(document.body.innerText.includes('开饭啦'))
click('tab',0);check(!document.querySelector('.plus'))
click('open','families');enter('newHome','二号家庭');click('create')
check(!document.querySelector('.card'));click('edit');enter('form.name','测试面');click('store')
click('tab',0);check(document.querySelectorAll('.card').length===1);click('tab',1);check(!document.querySelector('.card'))
click('open','families');click('home');check(document.querySelectorAll('.card').length===2)
click('tab',1);click('open','reopen');click('reopen')
check(document.body.innerText.includes('2 人想吃'))
click('confirm');click('done');click('open','next');click('next')
check(document.body.innerText.includes('第2轮')&&!document.querySelector('.card'))
click('open','history');check(document.querySelector('.sheet').innerText.includes('少糖'));click('open','')
click('tab',3);click('who',1)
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
    .replace('</script>', script + '</script>')
)
