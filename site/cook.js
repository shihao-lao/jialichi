const pause = document.querySelector('#pause')
const cook = document.querySelector('#cook')
const motion = matchMedia('(prefers-reduced-motion: reduce)')
let playing = false

function clearBurst(){
  document.querySelectorAll('.burst').forEach(node=>node.remove())
  playing = false
}
pause.onclick = ()=>{
  clearBurst()
  const stopped = document.body.classList.toggle('paused')
  pause.setAttribute('aria-pressed', stopped)
  pause.setAttribute('aria-label', stopped?'播放动画':'暂停动画')
  pause.querySelector('path').setAttribute('d', stopped?'M6 4L19 12 6 20Z':'M8 5v14M16 5v14')
}
motion.onchange = clearBurst

cook.onclick = ()=>{
  if(playing) return
  playing = true
  const still = motion.matches || document.body.classList.contains('paused')
  const stage = cook.parentElement
  const cheer = document.createElement('span')
  cheer.className='burst cheer'
  cheer.textContent='开饭啦！'
  stage.append(cheer)
  if(!still){
    cheer.animate([{opacity:0,transform:'translateY(30px) scale(.5)'},{opacity:1,transform:'rotate(-8deg) scale(1.1)',offset:.2},{opacity:1,offset:.8},{opacity:0,transform:'translateY(-22px)'}],{duration:1450,fill:'both'})
    for(let i=0;i<26;i++){
      const dot=document.createElement('i')
      dot.className='burst confetti'
      dot.style.background=['#ec4016','#ffbd24','#3b8051','#fff8e4'][i%4]
      stage.append(dot)
      const a = i*2.4
      const r = stage.clientWidth*(.32+.21*(i%5)/4)
      const x = Math.sin(a)*r
      const y = Math.cos(a)*r
      dot.animate([{transform:'scale(0)'},{transform:'translate('+x+'px,'+(y-55)+'px) rotate(170deg)',offset:.6},{transform:'translate('+x*1.16+'px,'+(y+65)+'px) rotate(360deg)',opacity:0}],{duration:900+15*i,easing:'ease-out',fill:'both'})
    }
  }
  setTimeout(()=>{if(cheer.isConnected)clearBurst()},1450)
}
if(!motion.matches && 'IntersectionObserver' in window){
  const observer = new IntersectionObserver(entries=>{
    for(const entry of entries) if(entry.isIntersecting){
      entry.target.classList.add('reveal')
      observer.unobserve(entry.target)
    }
  })
  document.querySelectorAll('.together>div,.closing h2').forEach(el=>observer.observe(el))
}