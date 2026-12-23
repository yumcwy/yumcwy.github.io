/* 连续输错 3 次密码，要等 1 分钟才能再试；之后每再错一次，等待时间翻倍，最多等 1 小时。刷新页面不会重新算。 */
const NAME = 'photo-globe-tries'
const MINUTE = 60_000

const save = (tries) => localStorage.setItem(NAME, JSON.stringify(tries))

function read() {
  const tries = JSON.parse(localStorage.getItem(NAME)) ?? { wrong: 0, last: 0 }
  if (tries.last > Date.now()) {
    // 系统时间往回调过：从现在开始重新等一遍，不然要等到原来的那个时间
    tries.last = Date.now()
    save(tries)
  }
  return tries
}

/** 还能再错几次；开始要等以后就是 0 */
export const left = () => Math.max(0, 3 - read().wrong)

/** 还要等多少毫秒，不用等就是 0 */
export function wait() {
  const { wrong, last } = read()
  if (wrong < 3) return 0
  return Math.max(0, last + Math.min(2 ** (wrong - 3), 60) * MINUTE - Date.now())
}

export const wrong = () => save({ wrong: read().wrong + 1, last: Date.now() })
export const right = () => localStorage.removeItem(NAME)
