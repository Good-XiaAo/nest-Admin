import assert from 'node:assert/strict'
import { afterEach, beforeEach, mock, test } from 'node:test'
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'
import { watch } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import axios, { AxiosError, CanceledError } from 'axios'
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { compileTypeScript, makeStorage, runModule } from './support/runtime.mjs'

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) {
      return nextResolve(new URL(`../src/${specifier.slice(2)}.ts`, import.meta.url).href, context)
    }
    return nextResolve(specifier, context)
  },
})

const { useAuthStore } = await import('../src/stores/auth.ts')
const { default: request, getErrorMessage } = await import('../src/utils/request.ts')
const { getCaptcha, getUserByUsername } = await import('../src/api/user.ts')
const { signIn } = await import('../src/api/auth.ts')
const navigationUtils = await import('../src/router/navigation.ts')
const { getActiveMenu, getActiveMenuGroups, getBreadcrumbs, getMenuItems } = navigationUtils

const makeToken = (seconds = 60) =>
  `e30.${Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + seconds })).toString('base64url')}.test`

const user = { id: 1, userName: 'reviewUser', nickname: null, role: 'user', isActive: true }
const admin = { ...user, id: 2, userName: 'reviewAdmin', role: 'admin' }
const response = (config, data, status = 200) => ({
  config,
  data,
  status,
  statusText: String(status),
  headers: {},
})
const httpError = (config, data, status = 400) =>
  new AxiosError('HTTP error', 'ERR_BAD_REQUEST', config, undefined, response(config, data, status))

let pinia
let messages
let stopWatcher

const mainScript = compileTypeScript(
  readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8'),
)
const routerScript = compileTypeScript(
  readFileSync(new URL('../src/router/index.ts', import.meta.url), 'utf8').replace(
    'import.meta.env.BASE_URL',
    "'/'",
  ),
)

const createAppRouter = () =>
  runModule(
    routerScript,
    {
      'vue-router': { createRouter, createWebHistory: createMemoryHistory },
      '@/stores/auth': { useAuthStore },
      '@/views/login/index.vue': { default: {} },
      '@/views/home/index.vue': { default: {} },
      './navigation': navigationUtils,
      '@/layouts/AdminLayout.vue': { default: {} },
      '@/views/profile/index.vue': { default: {} },
      '@/views/status/index.vue': { default: {} },
      '@/views/system/users/index.vue': { default: {} },
    },
    { document },
  ).default

const startApp = (router) => {
  const app = { use: () => {}, mount: () => {} }
  runModule(mainScript, {
    vue: {
      createApp: () => app,
      watch: (...args) => {
        stopWatcher = watch(...args)
        return stopWatcher
      },
    },
    pinia: { createPinia: () => pinia },
    './App.vue': { default: {} },
    './router': { __esModule: true, default: router },
    '@/stores/auth': { useAuthStore },
    '@/assets/main.css': {},
  })
}

const expireSession = () => {
  const auth = useAuthStore()
  auth.setSession(makeToken(), user)
  const now = Date.now()
  mock.method(Date, 'now', () => now + 61000)
  return auth
}

beforeEach(() => {
  globalThis.window = {
    sessionStorage: makeStorage(),
    localStorage: makeStorage(),
    setTimeout,
    clearTimeout,
  }
  globalThis.document = Object.assign(new EventTarget(), { visibilityState: 'visible' })
  messages = []
  globalThis.ElMessage = { error: (message) => messages.push(message) }
  pinia = createPinia()
  setActivePinia(pinia)
  request.defaults.adapter = async (config) => response(config, {})
})

afterEach(() => {
  stopWatcher?.()
  stopWatcher = undefined
  disposePinia(pinia)
  mock.reset()
  delete globalThis.window
  delete globalThis.document
  delete globalThis.ElMessage
})

test('normalizes JSON Blob and array validation errors into readable text', async () => {
  const blob = new Blob([JSON.stringify({ message: '验证码服务不可用' })], {
    type: 'application/json',
  })
  assert.equal(await getErrorMessage(httpError({}, blob)), '验证码服务不可用')
  assert.equal(
    await getErrorMessage(httpError({}, { message: ['用户名不能为空', '验证码不能为空'] })),
    '用户名不能为空；验证码不能为空',
  )
})

test('rejects an HTML or empty captcha response and accepts a nonempty image', async () => {
  for (const data of [new Blob(['<html/>'], { type: 'text/html' }), new Blob([])]) {
    request.defaults.adapter = async (config) => response(config, data)
    await assert.rejects(getCaptcha(), /验证码响应无效/)
  }
  const image = new Blob(['<svg/>'], { type: 'image/svg+xml' })
  request.defaults.adapter = async (config) => response(config, image)
  assert.equal(await getCaptcha(), image)
})

test('submits the login contract without sending an existing Bearer token', async () => {
  const auth = useAuthStore()
  auth.setSession(makeToken(), user)
  const credentials = { username: 'reviewUser', password: 'Review1!', code: 'aB9x' }
  const controller = new AbortController()
  request.defaults.adapter = async (config) => {
    assert.equal(config.url, '/auth/login')
    assert.deepEqual(JSON.parse(config.data), credentials)
    assert.equal(config.headers.get('Authorization'), undefined)
    assert.equal(config.signal, controller.signal)
    assert.equal(config.withCredentials, true)
    return response(config, { token: makeToken(), data: user, status: 200 })
  }
  assert.equal((await signIn(credentials, controller.signal)).data, user)
})

test('restores an unexpired token and adds Bearer credentials to protected requests', async () => {
  const token = makeToken()
  window.sessionStorage.setItem('nest-admin:token', token)
  const auth = useAuthStore()
  assert.equal(auth.isAuthenticated, true)
  request.defaults.adapter = async (config) => {
    assert.equal(config.headers.get('Authorization'), `Bearer ${token}`)
    return response(config, { data: user })
  }
  await request.get('/auth/profile')
  auth.clearSession()
  assert.equal(window.sessionStorage.getItem('nest-admin:token'), null)
  assert.equal(auth.isAuthenticated, false)
})

test('discards expired or malformed persisted tokens', () => {
  for (const token of [makeToken(-1), 'invalid-token']) {
    const scopedPinia = createPinia()
    window.sessionStorage.setItem('nest-admin:token', token)
    const auth = useAuthStore(scopedPinia)
    assert.equal(auth.isAuthenticated, false)
    assert.equal(auth.token, '')
    assert.equal(window.sessionStorage.getItem('nest-admin:token'), null)
    disposePinia(scopedPinia)
  }
})

test('a protected 401 clears the matching session and shows one error', async () => {
  const auth = useAuthStore()
  auth.setSession(makeToken(), user)
  request.defaults.adapter = async (config) => {
    throw httpError(config, { message: '账号不可用' }, 401)
  }
  await assert.rejects(request.get('/auth/profile'))
  assert.equal(auth.isAuthenticated, false)
  assert.deepEqual(messages, ['账号不可用'])
})

test('a stale 401 does not clear a newly established session', async () => {
  const auth = useAuthStore()
  auth.setSession(makeToken(60), user)
  let rejectRequest
  let sentConfig
  let markSent
  const sent = new Promise((resolve) => {
    markSent = resolve
  })
  request.defaults.adapter = (config) => {
    sentConfig = config
    markSent()
    return new Promise((_resolve, reject) => {
      rejectRequest = reject
    })
  }
  const pending = request.get('/auth/profile')
  await sent
  const newToken = makeToken(120)
  auth.setSession(newToken, user)
  rejectRequest(httpError(sentConfig, { message: '旧令牌失效' }, 401))
  await assert.rejects(pending)
  assert.equal(auth.token, newToken)
  assert.equal(auth.isAuthenticated, true)
})

test('canceled requests do not produce error notifications', async () => {
  request.defaults.adapter = async () => {
    throw new CanceledError()
  }
  await assert.rejects(request.get('/user/code'), (error) => axios.isCancel(error))
  assert.deepEqual(messages, [])
})

test('derives role visibility, active item and breadcrumbs from the actual routes', () => {
  const router = createAppRouter()
  const menu = (account) => getMenuItems(router.options.routes, account)
  for (const account of [null, user, { ...admin, isActive: false }]) {
    assert.deepEqual(
      menu(account).map((item) => item.title),
      ['首页'],
    )
  }
  const [homeMenu, systemMenu] = menu(admin)
  assert.equal(homeMenu.name, 'home')
  assert.equal(systemMenu.title, '系统管理')
  assert.deepEqual(
    systemMenu.children.map((item) => item.name),
    ['user-search'],
  )

  const home = router.resolve({ name: 'home' }).matched.at(-1)
  const matched = router.resolve('/system/users').matched
  assert.equal(getActiveMenu(matched), 'user-search')
  assert.deepEqual(getActiveMenuGroups(menu(admin), 'user-search'), [systemMenu.key])
  assert.deepEqual(getActiveMenuGroups(menu(user), 'user-search'), [])
  assert.equal(getActiveMenu(router.resolve('/profile').matched), '')
  assert.deepEqual(getBreadcrumbs(matched, home), [
    { title: '首页', to: { name: 'home' } },
    { title: '系统管理', to: undefined },
    { title: '用户查询', to: undefined },
  ])
  assert.deepEqual(getBreadcrumbs(router.resolve('/home').matched, home), [
    { title: '首页', to: undefined },
  ])
})

for (const account of [admin, user]) {
  test(`a direct visit restores the ${account.role} profile before granting access`, async () => {
    const token = makeToken()
    window.sessionStorage.setItem('nest-admin:token', token)
    const auth = useAuthStore()
    const router = createAppRouter()
    let requestCount = 0
    request.defaults.adapter = async (config) => {
      requestCount += 1
      assert.equal(config.url, '/auth/profile')
      assert.equal(config.headers.get('Authorization'), `Bearer ${token}`)
      return response(config, { data: account })
    }
    assert.equal(auth.user, null)
    await router.push('/system/users')
    assert.equal(router.currentRoute.value.name, account === admin ? 'user-search' : 'forbidden')
    assert.deepEqual(auth.user, account)
    assert.equal(requestCount, 1)
    await router.push('/profile')
    assert.equal(router.currentRoute.value.name, 'profile')
  })
}

test('a profile error denies a deep link and can be retried from home', async () => {
  window.sessionStorage.setItem('nest-admin:token', makeToken())
  const auth = useAuthStore()
  const router = createAppRouter()
  let requestCount = 0
  request.defaults.adapter = async (config) => {
    if (++requestCount === 1) throw httpError(config, {}, 503)
    return response(config, { data: admin })
  }
  await router.push('/system/users')
  assert.equal(router.currentRoute.value.name, 'home')
  assert.equal(auth.user, null)
  assert.equal(auth.profileStatus, 'error')
  assert.deepEqual(messages, [])
  assert.deepEqual(await Promise.all([auth.ensureProfile(), auth.ensureProfile()]), [admin, admin])
  assert.equal(auth.profileStatus, 'ready')
  assert.equal(requestCount, 2)
})

test('a pending profile cannot replace a newer logged-in account', async () => {
  window.sessionStorage.setItem('nest-admin:token', makeToken())
  const auth = useAuthStore()
  let complete
  let markSent
  const sent = new Promise((resolve) => (markSent = resolve))
  request.defaults.adapter = (config) =>
    new Promise((resolve) => {
      complete = () => resolve(response(config, { data: admin }))
      markSent(config)
    })
  const pending = auth.ensureProfile()
  const config = await sent
  auth.setSession(makeToken(120), user)
  assert.equal(config.signal.aborted, true)
  complete()
  assert.equal(await pending, null)
  assert.deepEqual(auth.user, user)
  assert.equal(auth.profileStatus, 'ready')
})

test('a rejected restored session returns to login with the original destination', async () => {
  window.sessionStorage.setItem('nest-admin:token', makeToken())
  const auth = useAuthStore()
  const router = createAppRouter()
  request.defaults.adapter = async (config) => {
    throw httpError(config, { message: '登录已失效' }, 401)
  }
  await router.push('/system/users?from=bookmark')
  assert.equal(router.currentRoute.value.name, 'login')
  assert.equal(router.currentRoute.value.query.redirect, '/system/users?from=bookmark')
  assert.equal(router.currentRoute.value.matched.length, 1)
  assert.equal(auth.isAuthenticated, false)
  assert.deepEqual(messages, ['登录已失效'])
})

test('an unknown route keeps its URL and shows the 404 route', async () => {
  const router = createAppRouter()
  await router.push('/system/missing')
  assert.equal(router.currentRoute.value.name, 'not-found')
  assert.equal(router.currentRoute.value.path, '/system/missing')
  assert.equal(document.title, '页面不存在 · Nest Admin')
})

test('user lookup requests one encoded username and handles 404 inline', async () => {
  const token = makeToken()
  useAuthStore().setSession(token, admin)
  const controller = new AbortController()
  const username = '测试/用户?'
  request.defaults.adapter = async (config) => {
    assert.equal(config.url, `/user/${encodeURIComponent(username)}`)
    assert.equal(config.signal, controller.signal)
    assert.equal(config.headers.get('Authorization'), `Bearer ${token}`)
    return response(config, user)
  }
  assert.deepEqual(await getUserByUsername(username, controller.signal), user)

  request.defaults.adapter = async (config) => {
    throw httpError(config, { message: '用户不存在' }, 404)
  }
  await assert.rejects(getUserByUsername('missing'), (error) => error.response?.status === 404)
  assert.deepEqual(messages, [])
})

test('logging out of home clears the session and replaces the route with plain /login', async () => {
  const auth = useAuthStore()
  auth.setSession(makeToken(), user)
  const router = createAppRouter()
  await router.push('/home')
  startApp(router)

  const navigation = new Promise((resolve) => {
    const removeHook = router.afterEach(() => {
      removeHook()
      resolve()
    })
  })
  auth.clearSession()
  await navigation
  assert.equal(auth.isAuthenticated, false)
  assert.equal(window.sessionStorage.getItem('nest-admin:token'), null)
  assert.equal(router.currentRoute.value.fullPath, '/login')
  assert.deepEqual(router.currentRoute.value.query, {})
})

test('clears an expired session before sending a request even when the timer has not run', async () => {
  const auth = expireSession()
  request.defaults.adapter = async (config) => {
    assert.equal(config.headers.get('Authorization'), undefined)
    return response(config, {})
  }
  await request.get('/auth/profile')
  assert.equal(auth.isAuthenticated, false)
  assert.equal(window.sessionStorage.getItem('nest-admin:token'), null)
})

test('redirects an expired session before entering a protected route', async () => {
  const auth = expireSession()
  const router = createAppRouter()
  await router.push('/home')
  assert.equal(router.currentRoute.value.path, '/login')
  assert.equal(router.currentRoute.value.query.redirect, '/home')
  assert.equal(auth.isAuthenticated, false)
})

test('checks expiry when the page becomes visible again', () => {
  const auth = expireSession()
  document.visibilityState = 'hidden'
  document.dispatchEvent(new Event('visibilitychange'))
  document.visibilityState = 'visible'
  document.dispatchEvent(new Event('visibilitychange'))
  assert.equal(auth.isAuthenticated, false)
  assert.equal(window.sessionStorage.getItem('nest-admin:token'), null)
})

test('disposing the store removes its visibility listener', () => {
  const auth = expireSession()
  disposePinia(pinia)
  document.dispatchEvent(new Event('visibilitychange'))
  assert.notEqual(auth.token, '')
})

for (const invalidation of ['logout', 'expiry']) {
  test(`rejects ${invalidation} while a protected route component is still loading`, async () => {
    const auth = useAuthStore()
    const router = createAppRouter()
    await router.push('/login')
    let beginLoading
    let finishLoading
    const loading = new Promise((resolve) => {
      beginLoading = resolve
    })
    const component = new Promise((resolve) => {
      finishLoading = resolve
    })
    router.removeRoute('home')
    router.addRoute({
      path: '/home',
      name: 'home',
      meta: { requiresAuth: true },
      component: () => {
        beginLoading()
        return component
      },
    })
    auth.setSession(makeToken(), user)
    const navigation = router.replace('/home')
    await loading
    if (invalidation === 'logout') auth.clearSession()
    else {
      const now = Date.now()
      mock.method(Date, 'now', () => now + 61000)
    }
    finishLoading({})
    await navigation
    assert.equal(router.currentRoute.value.path, '/login')
    assert.equal(auth.isAuthenticated, false)
  })
}

test('redirects when a protected route becomes current after the session was cleared', async () => {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/login', name: 'login', component: {} },
      { path: '/home', name: 'home', component: {}, meta: { requiresAuth: true } },
    ],
  })
  await router.push('/login')
  startApp(router)
  await router.push('/home')
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(router.currentRoute.value.path, '/login')
})
