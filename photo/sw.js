/*
 * 存好的文件直接拿出来用，断网也能打开；没有存的（密码页、地图）照常去网上拿。
 * 解密、更新都不在这里，见 lock.js，所以这个文件几乎不用改。
 */
addEventListener('install', () => skipWaiting())

addEventListener('fetch', (event) => {
  const { request } = event
  const url = request.url.split(/[?#]/)[0]
  if (request.method !== 'GET' || !url.startsWith(registration.scope)) return
  event.respondWith(caches.match(url).then((saved) => saved ?? fetch(request)))
})
