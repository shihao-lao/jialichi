const form = document.querySelector('form')
const note = form.elements.message
const button = form.querySelector('button')
const alertBox = form.querySelector('[role=alert]')
const thanks = document.querySelector('.thanks')
let previous, id
note.oninput = ()=>{
  document.querySelector('output').textContent = note.value.length+' / 1000'
  alertBox.textContent = ''
}
form.onsubmit = async e=>{
  e.preventDefault()
  if(button.disabled) return
  const message = note.value.trim()
  if(!message){
    alertBox.textContent = '请写下具体内容。'
    note.focus()
    return
  }
  const kind = form.elements.kind.value
  if(previous !== kind+message){
    id = Array.from(crypto.getRandomValues(new Uint8Array(16)), n=>n.toString(16).padStart(2,'0')).join('')
    previous = kind+message
  }
  alertBox.textContent = ''
  button.disabled = true
  const original = button.innerHTML
  button.textContent = '正在送出…'
  const controller = new AbortController()
  const timeout = setTimeout(()=>controller.abort(),12000)
  try{
    const res = await fetch('/api/feedback',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,kind,message}),signal:controller.signal})
    if(res.status===429){
      alertBox.textContent='提交得有点频繁，请过十分钟再试。'
      return
    }
    if(!res.ok || (await res.json()).id!==id) throw Error()
    thanks.querySelector('p').textContent = '反馈编号 '+id.slice(0,12).toUpperCase()
    form.hidden = true
    thanks.hidden = false
    thanks.focus()
    form.reset()
    note.oninput()
    previous = undefined
  }catch{
    alertBox.textContent='暂时无法确认送达，内容已保留在本页，请重试。'
  }finally{
    clearTimeout(timeout)
    button.disabled = false
    button.innerHTML = original
  }
}
thanks.querySelector('button').onclick = ()=>{
  thanks.hidden = true
  form.hidden = false
  note.focus()
}