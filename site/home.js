const $ = id => document.getElementById(id)
const meals = [...document.querySelectorAll('.switch button')]
const menu = [
  [[7,'手工鲜肉包','松软多汁'],[8,'皮蛋瘦肉粥','慢火熬煮'],[4,'鲜肉锅贴','香脆焦底']],
  [[5,'宫保鸡丁','咸甜微辣'],[2,'蒜蓉小青菜','清脆爽口'],[10,'清蒸鲈鱼','葱姜提鲜']],
  [[0,'外婆红烧肉','小火慢炖'],[1,'番茄炒蛋','酸甜下饭'],[3,'玉米排骨汤','鲜甜暖胃']]
]
const state = meals.map(() => ({picked:new Set(), note:'', sent:[], message:''}))
const motion = matchMedia('(prefers-reduced-motion: reduce)')
let current = 2
function update(){
  const {picked,sent,note,message} = state[current]
  const same = picked.size === sent.length && sent.every(i => picked.has(i)) && note.trim() === message
  $('send').disabled = !picked.size && !sent.length
  $('send').textContent = !picked.size && !sent.length ? '先选一道菜' :
    !picked.size || same ? '撤回我的点菜' :
    (sent.length ? '更新清单' : '加入大厨清单') + ' · ' + picked.size + ' 道'
  Array.from($('choices').children).forEach((button,i)=>{
    button.setAttribute('aria-pressed',picked.has(i))
    button.querySelector('use').setAttribute('href',picked.has(i)?'#check':'#plus')
  })
}
function renderReceipt(){
  const {sent,message} = state[current]
  $('meal').textContent = meals[current].textContent
  $('receipt').replaceChildren()
  let total = 0
  menu[current].forEach(([,name],i)=>{
    const names = [['小满'],['阿禾'],[]][i]
    if(sent.includes(i)) names.push('我')
    if(!names.length) return
    total++
    const row = document.createElement('div')
    row.className = 'row'
    row.innerHTML = '<div><b></b><p></p></div><span></span>'
    row.querySelector('b').textContent = name
    row.querySelector('p').textContent = names.join('、')
    row.querySelector('span').textContent = names.length + ' 人想吃'
    $('receipt').append(row)
  })
  if(message){
    const note = document.createElement('div')
    note.className='row'
    note.append(document.createElement('p'))
    note.firstChild.textContent='我的留言：' + message
    $('receipt').append(note)
  }
  $('sum').textContent = (sent.length? '已加入你的点菜 · 3':'2') + ' 人点菜，共 ' + total + ' 道菜'
}
function selectMeal(index){
  current = index
  meals.forEach((button,i)=>button.setAttribute('aria-pressed',i===index))
  $('note').value = state[index].note
  $('choices').replaceChildren()
  menu[index].forEach(([id,name,desc],i)=>{
    const button = document.createElement('button')
    button.className = 'dish'
    button.innerHTML = `<img width="74" height="74" alt="" src="/img/${id}.webp"><span>${name}<small>${desc}</small></span><svg aria-hidden="true"><use/></svg>`
    button.onclick = ()=>{
      const {picked} = state[current]
      if(picked.has(i)) picked.delete(i)
      else picked.add(i)
      update()
    }
    $('choices').append(button)
  })
  update()
  renderReceipt()
}
meals.forEach((button,i)=>button.onclick = ()=>selectMeal(i))
$('note').oninput = ()=>{
  state[current].note = $('note').value
  update()
}
$('send').onclick = ()=>{
  const data = state[current]
  if(!data.picked.size || (data.sent.length === data.picked.size && data.sent.every(i=>data.picked.has(i)) && data.note.trim()===data.message)){
    data.picked.clear()
    data.note = $('note').value = ''
  }
  data.sent = [...data.picked]
  data.message = data.note.trim()
  renderReceipt()
  update()
  const paper = document.querySelector('aside')
  if(!motion.matches) paper.animate([{transform:'rotate(-2deg) translateY(-14px)'},{transform:'rotate(2deg)'}],{duration:420,easing:'ease-out'})
  paper.scrollIntoView({block:'nearest'})
}
selectMeal(current)
if('IntersectionObserver' in window && !motion.matches){
  const observer = new IntersectionObserver(entries=>{
    for(const entry of entries) if(entry.isIntersecting){
      entry.target.classList.add('reveal')
      observer.unobserve(entry.target)
    }
  })
  document.querySelectorAll('article,.demo,.questions').forEach(el=>observer.observe(el))
}