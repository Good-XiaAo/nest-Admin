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
const { getCaptcha } = await import('../src/api/user.ts')
const { signIn } = await import('../src/api/auth.ts')

const makeToken = (seconds = 60) =>
  `e30.${Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + seconds })).toString('base64url')}.test`

const user = { id: 1, userName: 'reviewUser', nickname: null, role: 'user', isActive: true }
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
