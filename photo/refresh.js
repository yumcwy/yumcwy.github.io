/*
 * 构建时放进 app 的页面，每次都从网站上取最新的。
 *
 * 打开时、从后台切回来时，看看网站上有没有新版本，有就先存好，再问要不要换过去。
 * 手机上的 app 常常只是切到后台，好几天都不会重新打开，所以要问一声。
 */
import { current, drop, openApp, savedKey, stored, tidyUp, update, updateTrips } from './lock.js?1798048862265'

const HOUR = 3_600_000
/** 现在打开着的是哪个版本，由 build.mjs 写在页面里 */
const running = Number(document.querySelector('meta[name=built]').content)
let checked = 0

async function check() {
  if (document.hidden || Date.now() - checked < HOUR) return
  checked = Date.now()
  try {
    const version = await current()
    const key = savedKey()
    if (version.built > (await stored())) {
      if (key?.x !== version.x) return offer('密码换过了，点这里重新输', toPassword)
      await update(key, version)
    }
    if ((await stored()) > running) offer('有新版本，点这里更新', openApp)
    // 只多了自带的行程、或者上次没下载成功时，不用重新打开，告诉 app 来读就行
    else if (key?.x === version.x && (await updateTrips(key, version))) dispatchEvent(new Event('trips'))
  } catch (error) {
    checked = 0
    console.warn('没有检查更新：', error)
  }
}

/** sw.js 只存着 ./，所以 ./index.html 总是网站上的密码页。存好的 app 先不动，新密码输对了再换。 */
async function toPassword({ target }) {
  try {
    await current()
    location.replace('./index.html')
  } catch {
    target.textContent = '连不上网站，有网络时再点'
  }
}

function offer(text, action) {
  document.getElementById('new-version')?.remove()
  const button = document.createElement('button')
  button.id = 'new-version'
  button.textContent = text
  button.onclick = action
  document.body.append(button)
}

// app 自己要用底部的时候（正在导入、备份好了、选了几张照片、正在填表、手机上只看地球……），先让开
document.head.insertAdjacentHTML(
  'beforeend',
  `<style>
    #new-version {
      position: fixed; z-index: 2; bottom: 16px; left: 16px; width: min(368px, 100vw - 32px); min-height: 44px;
      border-radius: 10px; background: #c8321f; color: #fff; font-weight: 500; text-align: center;
      box-shadow: 0 6px 20px #0a1e2433;
    }
    body:has(.toast, .picked-bar, form.view, [data-split=globe]) #new-version { display: none; }
  </style>`,
)

/** 过了十秒还是一片空白，多半是存下来的文件缺了：丢掉重新下载，只试一次。照片和行程不在这里面，不受影响。 */
async function repair() {
  if (document.getElementById('root').childElementCount || sessionStorage.getItem('photo-globe-repaired')) return
  await current() // 连不上网站时不要动，否则就彻底打不开了
  sessionStorage.setItem('photo-globe-repaired', '1')
  await drop()
  openApp()
}

// 打开成功了，见 index.html 和 openApp
sessionStorage.removeItem('photo-globe-opening')
if (location.search) history.replaceState(null, '', './')
document.addEventListener('visibilitychange', check)
tidyUp()
check()
setTimeout(repair, 10_000)
