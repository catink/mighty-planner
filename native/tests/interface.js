async function verifyPlanner() {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms))
  const call = (action, payload = '') =>
    window.webkit.messageHandlers.native.postMessage({ action, payload })
  const query = (s) => {
    const x = document.querySelector(s)
    if (!x) throw Error('no element ' + s)
    return x
  }
  const click = async (s) => {
    query(s).click()
    await wait(150)
  }
  function input(selector, value) {
    const el = query(selector)
    const proto =
      el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }
  try {
    for (let n = 0; n < 60 && !document.querySelector('.day'); n++) await wait(60)
    query('.day')
    if (document.querySelector('.day .task')) {
      if (!query('.day .task').textContent.includes('保存并重启验证')) throw Error('wrong reload')
      if (query('.day .cat').textContent !== '工作') throw Error('list lost on restart')
      await click('.day .check')
      query('.day .task.completed')
      return
    }
    const picker = query('form.quick select[aria-label="快速添加清单"]')
    picker.value = 'work'
    picker.dispatchEvent(new Event('change', { bubbles: true }))
    input('form.quick input', '下午3点30分 保存并重启验证')
    await wait(100)
    await click('form.quick button[type=submit]')
    if (query('.afternoon .cat').textContent !== '工作') throw Error('missing quick list')
    query('.afternoon .task')
    await click('.scope button[title=周计划]')
    query('.weekGrid .task')
    await click('.scope button[title=年度计划]')
    query('.largeGrid .task')
    await click('.nav-plan')
    await click('.afternoon .taskTitle')
    if (query('input[type=time]').getClientRects().length) throw Error('details open on rename')
    if (query('input[type=time]').value !== '15:30') throw Error('missing time')
    input('.titleInput', '保存并重启验证 · 通过')
    await wait(100)
    await click('.edit button[type=submit]')
  } catch (e) {
    await call('load')
    await call('save', JSON.stringify({ error: String(e), dom: document.body.innerText.slice(0, 1000) }))
  }
}
verifyPlanner()
