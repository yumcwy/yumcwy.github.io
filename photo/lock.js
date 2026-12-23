/*
 * 从密码算出密钥；把加密的 app 下载、解开，存进浏览器。密码页（index.html）和打开以后的 app（refresh.js）都用它。
 *
 * 存好以后由 sw.js 拿出来用。app 的页面最后才存，所以存到一半断掉也不要紧：用的还是原来的版本。
 */
const HOME = new URL('./', import.meta.url).href
/** 放 app 的页面，以及它是哪个版本。每个版本的其他文件单独放一个，名字是这个后面加上版本。 */
const STORE = 'photo-globe'
/** 放网页里自带的行程，见 trips.mjs。它们不跟着版本换，下载过的不用再下载。 */
const TRIPS = 'photo-globe-trips'
const KEY = 'photo-globe-key'
const EC = { name: 'ECDH', namedCurve: 'P-256' }

const decode = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0))

async function get(name) {
  const response = await fetch(HOME + name, { cache: 'no-cache' })
  if (!response.ok) throw new Error(`${name}：HTTP ${response.status}`)
  return response
}

/** 网站上现在的版本，以及解开它要用的几个数，见 seal.mjs */
export const current = async () => (await get('version.json')).json()

/** 这里存着哪个版本，没有就是 0 */
export async function stored() {
  const response = await (await caches.open(STORE)).match(`${HOME}version`)
  return response ? Number(await response.text()) : 0
}

/** 全角和半角、大小写、空格、短横都不计较，这样在手机上输或者复制过来都不容易错。 */
export const normalize = (password) => password.normalize('NFKC').toLowerCase().replace(/[\s\p{Pd}]/gu, '')

/** 从密码算出私钥。故意重复算几十万遍（手机上不到一秒），这样试密码会慢很多。 */
export async function keyOf(password, { salt, rounds, x, y }) {
  const secret = await crypto.subtle.importKey('raw', new TextEncoder().encode(normalize(password)), 'PBKDF2', false, ['deriveBits'])
  const how = { name: 'PBKDF2', hash: 'SHA-256', salt: decode(salt), iterations: rounds }
  const bits = new Uint8Array(await crypto.subtle.deriveBits(how, secret, 256))
  const d = btoa(String.fromCharCode(...bits)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
  return { kty: 'EC', crv: 'P-256', d, x, y }
}

/** 解开网站上的一段内容。密码不对时会报错，具体在哪一步报错，每种浏览器不一样。 */
async function decrypt(key, version, n, data) {
  const mine = await crypto.subtle.importKey('jwk', key, EC, false, ['deriveKey'])
  const theirs = await crypto.subtle.importKey('raw', decode(version.once), EC, false, [])
  const aes = await crypto.subtle.deriveKey({ name: 'ECDH', public: theirs }, mine, { name: 'AES-GCM', length: 256 }, false, ['decrypt'])
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv: new Uint8Array(12).fill(n) }, aes, data)
}

/** 解开一包文件，见 seal.mjs。返回一串 [路径, 类型, 内容]。 */
export async function unpack(key, once, data) {
  const packed = await decrypt(key, { once }, 1, data)
  const all = await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
  let at = 4 + new DataView(all).getUint32(0)
  const list = JSON.parse(new TextDecoder().decode(all.slice(4, at)))
  return list.map(([path, type, size]) => [path, type, all.slice(at, (at += size))])
}

const respond = (type, body) => new Response(body, { headers: { 'content-type': type } })

/** 密码对不对。check 是一段加密的空内容，不用下载整个 app 就能知道。 */
export const fits = (key, version) =>
  decrypt(key, version, 0, decode(version.check)).then(
    () => true,
    () => false,
  )

/** 下载加密的文件，每收到一段就报告下载了几分之几 */
async function download({ file, size }, onProgress) {
  const reader = (await get(file)).body.getReader()
  const parts = []
  for (let received = 0; ; ) {
    const { done, value } = await reader.read()
    if (done) return new Blob(parts).arrayBuffer()
    parts.push(value)
    onProgress?.((received += value.length) / size)
  }
}

/** 网站上的版本比这里的新时，下载、解开、存好。 */
export async function update(key, version, onProgress) {
  // 只往新的换：网站刚更新的十来分钟里，有时拿到的还是旧的 version.json
  if (version.built <= (await stored())) return

  const app = await unpack(key, version.once, await download(version, onProgress))
  await updateTrips(key, version)
  const store = await caches.open(STORE)
  const files = await caches.open(`${STORE} ${version.built}`)
  for (const [path, type, body] of app) await (path ? files : store).put(HOME + path, respond(type, body))
  await store.put(`${HOME}version`, new Response(String(version.built)))
}

/** 下载还没有的行程，返回有没有新的。trips.json 是它们的名字，app 按它一包一包地读，见 src/data/builtIn.ts。 */
export async function updateTrips(key, { trips = [] }) {
  const store = await caches.open(TRIPS)
  const names = JSON.stringify(trips.map(({ name }) => name))
  if ((await (await store.match(`${HOME}trips.json`))?.text()) === names) return false
  for (const { name, file, once } of trips) {
    const folder = `${HOME}trips/${name}/`
    if (await store.match(`${folder}trip.json`)) continue
    // trip.json 放最后存，存到一半断掉时，下次会重新下载
    for (const [path, type, body] of await unpack(key, once, await download({ file }))) await store.put(folder + path, respond(type, body))
  }
  await store.put(`${HOME}trips.json`, respond('application/json', names))
  return true
}

/** 删掉旧版本的文件，只留上一个：别的标签页可能还开着它。比现在新的是没下载完的，也先不动。 */
export async function tidyUp() {
  const now = await stored()
  const older = (await caches.keys()).filter((name) => name.startsWith(`${STORE} `) && Number(name.split(' ')[1]) < now)
  await Promise.all(older.slice(0, -1).map((name) => caches.delete(name)))
}

/** 打开 app。网址后面加上时间，否则 Safari 可能直接拿出它刚才记住的页面，不去问 sw.js。refresh.js 会把网址改回来。 */
export const openApp = () => location.replace(`${HOME}?${Date.now()}`)

/** 丢掉存下来的 app，下次打开时重新下载。相册里的东西不在这里面，不受影响。 */
export const drop = () => caches.delete(STORE)

export const savedKey = () => JSON.parse(localStorage.getItem(KEY))
export const saveKey = (key) => localStorage.setItem(KEY, JSON.stringify(key))
