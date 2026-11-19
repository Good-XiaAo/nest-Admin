import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { afterEach, test } from 'node:test'
import * as Vue from 'vue'
import { compileScript, parse } from 'vue/compiler-sfc'
import axios from 'axios'
import { compileTypeScript, runModule } from './support/runtime.mjs'

const source = readFileSync(new URL('../src/views/login/index.vue', import.meta.url), 'utf8')
const { descriptor } = parse(source)
const script = compileScript(descriptor, { id: 'login-regression' }).content
const compiled = compileTypeScript(script)
const instances = []

const createLogin = ({
  signIn,
  getCaptcha,
  validate = async () => true,
  redirect,
  rememberedUsername = null,
  fillCredentials = true,
} = {}) => {
  let mounted
  let unmounted
  let imageCount = 0
  const calls = { captcha: [], login: [], revoked: [], messages: [], storage: [], targets: [] }
  const modules = {
    vue: {
      ...Vue,
      onMounted: (fn) => {
        mounted = fn
      },
      onBeforeUnmount: (fn) => {
        unmounted = fn
      },
    },
    'vue-router': {
      useRoute: () => ({ query: { redirect } }),
      useRouter: () => ({
        resolve: (target) => ({
          matched: target.startsWith('/home') ? [{ meta: { requiresAuth: true } }] : [],
        }),
        replace: async (target) => {
          calls.targets.push(target)
        },
      }),
    },
    axios,
    '@element-plus/icons-vue': { Lock: {}, User: {} },
    '@/api/auth': {
      signIn: async (data, signal) => {
        calls.login.push(JSON.parse(JSON.stringify(data)))
        return signIn
          ? signIn(data, signal)
          : { token: 'test-token', data: { userName: data.username } }
      },
    },
    '@/api/user': {
      getCaptcha: async (signal) => {
        calls.captcha.push(signal)
        return getCaptcha ? getCaptcha(signal) : new Blob(['<svg/>'], { type: 'image/svg+xml' })
      },
    },
    '@/stores/auth': { useAuthStore: () => ({ setSession: () => {} }) },
    '@/utils/request': { getErrorMessage: async (error) => error.message },
    '@/utils/storage': {
      readStorage: () => rememberedUsername,
      writeStorage: (kind, key, value) => {
        calls.storage.push({ kind, key, value })
      },
    },
  }
  const exports = runModule(compiled, modules, {
    AbortController,
    URL: {
      createObjectURL: () => `blob:captcha-${++imageCount}`,
      revokeObjectURL: (url) => {
        calls.revoked.push(url)
      },
    },
    ElMessage: {
      error: (message) => {
        calls.messages.push(message)
      },
      success: (message) => {
        calls.messages.push(message)
      },
      info: () => {},
    },
  })
  const scope = Vue.effectScope()
  const state = scope.run(() => exports.default.setup({}, { expose: () => {} }))
  state.formRef.value = { validate, clearValidate: () => {} }
  if (fillCredentials) {
    Object.assign(state.form, { username: 'reviewUser', password: 'Review1!', code: 'aB9x' })
  }
  const instance = {
    state,
    calls,
    mount: () => mounted(),
    unmount: () => {
      unmounted()
      scope.stop()
    },
    loadImage: () => state.handleCaptchaLoad({ target: { src: state.captchaUrl.value } }),
  }
  instances.push(instance)
  return instance
}

afterEach(() => {
  for (const instance of instances.splice(0)) instance.unmount()
})

test('restores only the remembered username and leaves the password empty', () => {
  const { state } = createLogin({ rememberedUsername: 'reviewUser', fillCredentials: false })
  assert.equal(state.form.username, 'reviewUser')
  assert.equal(state.form.password, '')
  assert.equal(state.rememberUsername.value, true)
})

test('reports local captcha and login errors once and ignores canceled requests', async () => {
  const { state, mount, calls, loadImage } = createLogin({
    getCaptcha: async () => {
      throw new Error('图片无效')
    },
    signIn: async () => {
      throw new Error('登录响应无效')
    },
  })
  await mount()
  assert.deepEqual(calls.messages, ['图片无效'])
  state.captchaUrl.value = 'blob:loaded'
  loadImage()
  await state.handleSubmit()
  assert.deepEqual(calls.messages, ['图片无效', '登录响应无效', '图片无效'])

  const canceled = createLogin({
    getCaptcha: async () => {
      throw new axios.CanceledError()
    },
  })
  await canceled.mount()
  assert.deepEqual(canceled.calls.messages, [])
})

test('requires image load and ignores stale image events after refreshing', async () => {
  const { state, mount, calls, loadImage } = createLogin()
  await mount()
  assert.equal(state.captchaReady.value, false)
  loadImage()
  assert.equal(state.captchaReady.value, true)
  const oldUrl = state.captchaUrl.value
  await state.refreshCaptcha()
  assert.equal(state.form.code, '')
  assert.equal(state.captchaReady.value, false)
  assert.deepEqual(calls.revoked, [oldUrl])
  state.handleCaptchaLoad({ target: { src: oldUrl } })
  assert.equal(state.captchaReady.value, false)
  state.handleCaptchaError({ target: { src: state.captchaUrl.value } })
  assert.equal(state.captchaUrl.value, '')
  assert.equal(state.captchaReady.value, false)
  assert.equal(calls.messages.length, 1)
})

test('submits only credentials, remembers only the username and blocks external redirects', async () => {
  const { state, mount, loadImage, calls } = createLogin({ redirect: '//external.example/' })
  await mount()
  loadImage()
  state.form.code = 'aB9x'
  state.rememberUsername.value = true
  await state.handleSubmit()
  assert.deepEqual(calls.login, [{ username: 'reviewUser', password: 'Review1!', code: 'aB9x' }])
  assert.deepEqual(calls.storage, [
    { kind: 'local', key: 'nest-admin:username', value: 'reviewUser' },
  ])
  assert.deepEqual(calls.targets, ['/home'])
  assert.equal(state.form.password, '')
  assert.equal(state.loading.value, false)
})

test('automatically refreshes a consumed captcha after a failed login', async () => {
  const { state, mount, loadImage, calls } = createLogin({
    signIn: async () => {
      throw new axios.AxiosError('Unauthorized')
    },
  })
  await mount()
  loadImage()
  state.form.code = 'aB9x'
  const oldUrl = state.captchaUrl.value
  await state.handleSubmit()
  assert.equal(calls.login.length, 1)
  assert.equal(calls.captcha.length, 2)
  assert.deepEqual(calls.revoked, [oldUrl])
  assert.equal(state.form.code, '')
  assert.equal(state.captchaReady.value, false)
  assert.equal(state.loading.value, false)
})

test('locks duplicate submissions while validation is pending', async () => {
  let finishValidation
  let validations = 0
  const pending = new Promise((resolve) => {
    finishValidation = resolve
  })
  const { state, mount, loadImage, calls } = createLogin({
    validate: () => {
      validations++
      return pending
    },
  })
  await mount()
  loadImage()
  const first = state.handleSubmit()
  await state.handleSubmit()
  assert.equal(validations, 1)
  assert.equal(calls.login.length, 0)
  finishValidation(true)
  await first
  assert.equal(calls.login.length, 1)
})

test('aborts on unmount and never creates a URL for a late captcha response', async () => {
  let complete
  const pending = new Promise((resolve) => {
    complete = resolve
  })
  const { state, mount, unmount, calls } = createLogin({ getCaptcha: () => pending })
  const mounting = mount()
  unmount()
  assert.equal(calls.captcha[0].aborted, true)
  complete(new Blob(['<svg/>'], { type: 'image/svg+xml' }))
  await mounting
  assert.equal(state.captchaUrl.value, '')
  assert.deepEqual(calls.revoked, [])
})
