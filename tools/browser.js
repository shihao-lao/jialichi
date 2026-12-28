const wx = {
  pageScrollTo: () => scrollTo(0, 0),
  getStorageSync: (k) => JSON.parse(localStorage.getItem(k)),
  setStorageSync: (k, v) => localStorage.setItem(k, JSON.stringify(v)),
  showToast: ({ title }) => alert(title),
  requirePrivacyAuthorize: ({ success }) => success(),
  chooseMedia({ success, fail }) {
    const file = document.createElement('input')
    file.type = 'file'
    file.accept = 'image/*'
    file.oncancel = () => fail?.({ errMsg: 'cancel' })
    file.onchange = () => {
      if (!file.files.length) return file.oncancel()
      const img = new Image()
      img.onerror = () => {
        URL.revokeObjectURL(img.src)
        fail?.({ errMsg: 'invalid image' })
      }
      img.onload = () => {
        const c = document.createElement('canvas'),
          scale = Math.min(1, 640 / Math.max(img.width, img.height))
        c.width = img.width * scale
        c.height = img.height * scale
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
        URL.revokeObjectURL(img.src)
        success({
          tempFiles: [{ tempFilePath: c.toDataURL('image/jpeg', 0.8) }]
        })
      }
      img.src = URL.createObjectURL(file.files[0])
    }
    file.click()
  },
  saveFile: ({ tempFilePath, success }) =>
    success({ savedFilePath: tempFilePath })
}
function Page(p) {
  const main = document.querySelector('main'),
    template = document.querySelector('template')
  function render() {
    const root = template.content.cloneNode(true)
    function visit(el, ctx) {
      const expr = (s) => Function('ctx', 'with(ctx){return (' + s + ')}')(ctx)
      const fill = (s) => s.replace(/{{(.*?)}}/g, (_, x) => expr(x) ?? '')
      if (el.nodeType === 3) {
        el.data = fill(el.data)
        return
      }
      if (el.hasAttribute('wx:for')) {
        const arr = expr(el.getAttribute('wx:for').slice(2, -2))
        el.removeAttribute('wx:for')
        arr.forEach((item, index) => {
          const copy = el.cloneNode(true)
          el.before(copy)
          visit(copy, { ...ctx, item, index })
        })
        el.remove()
        return
      }
      if (
        el.hasAttribute('wx:if') &&
        !expr(el.getAttribute('wx:if').slice(2, -2))
      ) {
        el.remove()
        return
      }
      for (const { name, value } of [...el.attributes]) {
        const v = fill(value)
        if (name === 'src') el.src = assets[v] || v
        else el.setAttribute(name, v)
      }
      if (
        el.hasAttribute('disabled') &&
        el.getAttribute('disabled') === 'false'
      )
        el.removeAttribute('disabled')
      if (el.hasAttribute('bindtap')) {
        el.tabIndex = 0
        el.setAttribute('role', 'button')
        el.onkeydown = (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            el.click()
          }
        }
        el.onclick = (e) => {
          e.stopPropagation()
          p.tap(e)
        }
      }
      if (el.hasAttribute('bindinput'))
        el.oninput = () =>
          p.input({ currentTarget: el, detail: { value: el.value } })
      for (const child of [...el.childNodes]) visit(child, ctx)
    }
    visit(root.firstElementChild, p.data)
    const prev = main.querySelector('.sheet')?.scrollTop || 0
    main.replaceChildren(root)
    const sheet = main.querySelector('.sheet')
    if (sheet) sheet.scrollTop = prev
  }
  p.setData = (patch, forceRender = false) => {
    const old = p.data.tab
    for (const [k, v] of Object.entries(patch)) {
      if (k.startsWith('form.')) p.data.form[k.slice(5)] = v
      else p.data[k] = v
    }
    if (
      forceRender ||
      !Object.keys(patch).every((k) =>
        [
          'wishName',
          'wishNote',
          'note',
          'dirty',
          'newHome',
          'draftName',
          'draftTaste',
          'draftAvoid',
          'draftFoods',
          'form.name',
          'form.desc',
          'form.time'
        ].includes(k)
      )
    )
      render()
    if (old !== p.data.tab) scrollTo(0, 0)
  }
  Object.assign(p.data, {
    guide: false,
    focusDish: '',
    submitting: false,
    pendingAction: '',
    pendingTarget: '',
    photoBusy: false,
    error: '',
    photoError: '',
    photoDenied: false
  })
  p.onLoad()
}
