const { api, message } = require('../services/api')
const { confirmAction } = require('../services/members')
const { day, shiftDate, toggle } = require('../domain/meal')
const { slots, monthStart, payload } = require('../domain/diary')
const diary = require('../services/diary')

const blank = () => ({
  rows: [],
  cells: [],
  frequent: [],
  counts: [],
  total: 0,
  form: null,
  choices: [],
  served: [],
  conflict: null
})
function problem(e) {
  if (e.status === 422) return '请检查日期、餐次和内容长度'
  if (e.status === 404) return '当前服务暂不支持记餐，请稍后重试'
  if (e.status === 409) return '记录已变化，请重新核对'
  return message(e)
}
Page({
  data: {
    ...blank(),
    week: [...'一二三四五六日'],
    date: '',
    today: '',
    error: '',
    busy: '',
    expanded: false,
    elder: false
  },
  onLoad(query = {}) {
    this.query = query
    this.network = ({ isConnected }) => {
      if (this.hidden || this.closed) return
      if (!isConnected) this.setData({ error: '网络异常，请检查连接' })
      else this.refresh()
    }
    wx.onNetworkStatusChange?.(this.network)
  },
  onShow() {
    this.hidden = false
    clearInterval(this.timer)
    this.timer = setInterval(() => {
      if (this.data.form) {
        if (this.fid && !this.data.busy) this.candidates()
      } else if (
        day(new Date(Date.now() + this.offset)) !== this.data.today &&
        !this.data.error
      )
        this.refresh()
    }, 5000)
    return this.refresh()
  },
  onHide() {
    this.hidden = true
    clearInterval(this.timer)
  },
  onUnload() {
    this.onHide()
    this.closed = true
    if (this.editor) this.editor.closed = true
    this.editor = null
    wx.offNetworkStatusChange?.(this.network)
  },
  fail(e) {
    if (this.closed || e.stale) return
    if (e.status === 401) {
      this.setData(blank())
      this.onUnload()
      Object.assign(getApp(), {
        drafts: {},
        attempts: {},
        guide: null,
        receipt: null,
        slot: undefined,
        mealDate: undefined
      })
      wx.removeStorageSync('active')
      return wx.reLaunch({ url: '/pages/login' })
    }
    this.setData({ error: problem(e) })
  },
  async refresh(selected) {
    if (this.closed || this.data.busy) return
    this.setData({ busy: 'read', error: '' })
    try {
      const me = await api('/me')
      if (this.closed) return
      if (this.uid && this.uid !== me.uid) throw { status: 401 }
      this.uid = me.uid
      this.offset = Number.isFinite(me.serverTime)
        ? me.serverTime - Date.now()
        : 0
      const today = day(new Date(Date.now() + this.offset))
      const fid = me.homes[0]?.id
      if (this.fid && this.fid !== fid) {
        this.setData({ served: [], choices: [] })
        Object.assign(getApp(), {
          drafts: {},
          attempts: {},
          receipt: null,
          guide: null
        })
      }
      this.fid = fid
      this.setData({
        elder: wx.getStorageSync('elder:' + me.uid) === true,
        hasFamily: !!fid
      })
      if (this.editor) {
        if (!this.editor.source || this.editor.source !== fid)
          this.setData({ served: [], choices: [] })
        else await this.candidates()
        return
      }
      const s = this.data
      const date =
        selected ||
        (!s.date || s.date === s.today || s.date > today ? today : s.date)
      const view = await diary.load(date, today)
      if (this.closed) return
      this.setData({ ...view, notice: this.notice || '' })
      this.notice = ''
      const { slot, date: sourceDate } = this.query
      if (sourceDate === view.today && /^[012]$/.test(slot)) {
        this.query = {}
        this.edit(Number(slot))
      }
    } catch (e) {
      this.fail(e)
    } finally {
      if (!this.closed) this.setData({ busy: '' })
    }
  },
  async candidates() {
    const editor = this.editor
    if (
      !editor?.source ||
      editor.source !== this.fid ||
      editor.fetching ||
      editor.date !== this.data.today
    )
      return
    editor.fetching = true
    try {
      const meal = await api(
        '/families/' +
          editor.source +
          '/meals/' +
          editor.date +
          '/' +
          editor.slot
      )
      if (this.closed || editor !== this.editor || editor.source !== this.fid)
        return
      const served =
        meal.status === 'READY'
          ? [...new Set(meal.final.map((d) => d.name))]
          : []
      if (JSON.stringify(served) !== JSON.stringify(this.data.served)) {
        this.setData({ served })
        this.choices()
      }
    } catch (e) {
      if (this.closed || editor !== this.editor) return
      if (e.status === 401) return this.fail(e)
      if ([403, 404, 409, 422].includes(e.status)) {
        editor.source = null
        this.setData({ served: [], choices: [] })
        if (e.errorCode === 'NOT_MEMBER') {
          this.fid = null
          this.setData({ hasFamily: false })
          Object.assign(getApp(), {
            drafts: {},
            attempts: {},
            receipt: null,
            guide: null
          })
        }
      }
    } finally {
      editor.fetching = false
    }
  },
  choices() {
    const s = this.data
    const mark = (food) => ({ food, selected: s.form.foods.includes(food) })
    this.setData({
      choices: s.served.map(mark),
      quick: s.frequent.map((x) => mark(x.food))
    })
  },
  edit(slot) {
    const s = this.data,
      row = s.rows[slot]
    if (!row || s.form) return
    this.editor = { date: s.date, slot, source: this.fid }
    this.setData({
      form: { ...row, extra: '' },
      served: [],
      choices: [],
      error: '',
      notice: ''
    })
    this.choices()
    this.candidates()
    wx.pageScrollTo({ scrollTop: 0, duration: 0 })
  },
  input(e) {
    if (this.data.busy || !this.editor) return
    this.setData({ ['form.' + e.currentTarget.dataset.k]: e.detail.value })
  },
  async write(remove) {
    const editor = this.editor,
      s = this.data
    if (!editor || s.busy || s.conflict || (remove && !s.form.text)) return
    const label = editor.date + ' ' + slots[editor.slot]
    this.setData({ busy: remove ? 'delete' : 'save', error: '' })
    try {
      if (
        remove &&
        (!(await confirmAction(
          '删除 ' + label + ' 的食物和感受？删除后无法撤销。'
        )) ||
          this.closed)
      )
        return
      const body = remove ? { version: s.form.version } : payload(s.form)
      const result = await diary.save(editor, body, remove)
      if (this.closed) return
      if (result.conflict) {
        const latest = result.conflict
        return this.setData({
          conflict: {
            ...latest,
            text: latest.deleted ? '已删除' : latest.foods.join('、')
          }
        })
      }
      if (!result.success)
        return this.setData({ error: '尚未查到本次更改，请核对后重试' })
      this.notice = label + (remove ? ' 已删除' : ' 已保存')
      this.editor = null
      this.setData({ ...blank(), quick: [], busy: '', notice: this.notice })
      return this.refresh(editor.date)
    } catch (e) {
      this.fail(e)
    } finally {
      if (!this.closed && this.data.busy !== 'read') this.setData({ busy: '' })
    }
  },
  tap(e) {
    const { a, v } = e.currentTarget.dataset,
      s = this.data
    if (s.busy || this.closed) return
    if (a === 'retry') return this.refresh()
    if (s.form) {
      if (a === 'save' || a === 'delete') return this.write(a === 'delete')
      if (a === 'food') {
        const foods = toggle(s.form.foods, v)
        this.setData({ form: { ...s.form, foods } })
        return this.choices()
      }
      if (a === 'review' && s.conflict) {
        this.editor.attempt = null
        return this.setData({
          form: {
            ...s.form,
            version: s.conflict.version,
            text: s.conflict.deleted ? '' : s.conflict.text
          },
          conflict: null,
          error: ''
        })
      }
      if (a === 'cancel') {
        this.editor.closed = true
        this.editor = null
        this.setData({ ...blank(), quick: [], error: '' })
        return this.refresh(s.date)
      }
      return
    }
    if (a === 'family' || a === 'table')
      return wx.redirectTo({
        url:
          a === 'table' && s.hasFamily
            ? '/pages/table?table=1'
            : '/pages/family'
      })
    if (a === 'edit') return this.edit(Number(v))
    if (a === 'expand') return this.setData({ expanded: !s.expanded })
    if (!s.date) return
    const date =
      a === 'month'
        ? monthStart(s.date, Number(v))
        : a === 'yesterday'
          ? shiftDate(s.today, -1)
          : v
    if (date && date <= s.today) return this.refresh(date)
  }
})
