import { computed, onScopeDispose, ref } from 'vue'
import { defineStore } from 'pinia'
import { getProfile, type AuthUser } from '@/api/auth'
import { readStorage, writeStorage } from '@/utils/storage'

const TOKEN_KEY = 'nest-admin:token'

type ProfileStatus = 'idle' | 'loading' | 'ready' | 'error'

const getTokenExpiry = (token: string): number => {
  try {
    const payload = token.split('.')[1]
    if (!payload) return 0
    const decoded: unknown = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')))
    if (typeof decoded !== 'object' || decoded === null || !('exp' in decoded)) return 0
    return typeof decoded.exp === 'number' && Number.isFinite(decoded.exp) ? decoded.exp * 1000 : 0
  } catch {
    return 0
  }
}

export const useAuthStore = defineStore('auth', () => {
  const token = ref(readStorage('session', TOKEN_KEY) ?? '')
  const expiresAt = ref(getTokenExpiry(token.value))
  const user = ref<AuthUser | null>(null)
  const profileStatus = ref<ProfileStatus>('idle')
  const isAuthenticated = computed(() => Boolean(token.value))
  let expiryTimer: number | undefined
  let pendingProfile: { controller: AbortController; promise: Promise<AuthUser | null> } | undefined

  const cancelProfile = () => {
    const pending = pendingProfile
    pendingProfile = undefined
    pending?.controller.abort()
  }

  const clearSession = () => {
    window.clearTimeout(expiryTimer)
    expiryTimer = undefined
    cancelProfile()
    token.value = ''
    expiresAt.value = 0
    user.value = null
    profileStatus.value = 'idle'
    writeStorage('session', TOKEN_KEY, null)
  }

  // 时间不属于响应式依赖，请求和路由在使用登录态前实时校验。
  const checkSession = () => {
    const authenticated = Boolean(token.value) && expiresAt.value > Date.now()
    if (!authenticated && token.value) clearSession()
    return authenticated
  }

  const scheduleExpiry = () => {
    window.clearTimeout(expiryTimer)
    if (!checkSession()) return
    expiryTimer = window.setTimeout(clearSession, expiresAt.value - Date.now())
  }

  const setSession = (nextToken: string, nextUser: AuthUser) => {
    const expiry = getTokenExpiry(nextToken)
    if (expiry <= Date.now() || !nextUser || typeof nextUser.userName !== 'string') {
      throw new Error('登录响应无效，请重新登录')
    }
    cancelProfile()
    token.value = nextToken
    expiresAt.value = expiry
    user.value = nextUser
    profileStatus.value = 'ready'
    writeStorage('session', TOKEN_KEY, nextToken)
    scheduleExpiry()
  }

  // 路由守卫和后台布局共享同一个请求，禁止旧会话的响应覆盖新账号。
  const ensureProfile = (): Promise<AuthUser | null> => {
    if (!checkSession()) return Promise.resolve(null)
    if (user.value) return Promise.resolve(user.value)
    if (pendingProfile) return pendingProfile.promise

    const controller = new AbortController()
    const requestToken = token.value
    const isCurrent = () =>
      !controller.signal.aborted && token.value === requestToken && checkSession()

    profileStatus.value = 'loading'
    const promise = getProfile(controller.signal)
      .then(({ data }) => {
        if (!isCurrent()) return null
        if (
          !data ||
          typeof data.userName !== 'string' ||
          data.isActive !== true ||
          (data.role !== 'admin' && data.role !== 'user')
        ) {
          throw new Error('账号资料响应无效')
        }
        user.value = data
        profileStatus.value = 'ready'
        return data
      })
      .catch(() => {
        if (isCurrent()) profileStatus.value = 'error'
        return null
      })
      .finally(() => {
        if (pendingProfile?.controller === controller) pendingProfile = undefined
      })
    pendingProfile = { controller, promise }
    return promise
  }

  const handleVisibilityChange = () => {
    if (document.visibilityState === 'visible') scheduleExpiry()
  }

  scheduleExpiry()
  document.addEventListener('visibilitychange', handleVisibilityChange)
  onScopeDispose(() => {
    window.clearTimeout(expiryTimer)
    cancelProfile()
    document.removeEventListener('visibilitychange', handleVisibilityChange)
  })

  return {
    token,
    user,
    profileStatus,
    isAuthenticated,
    checkSession,
    setSession,
    ensureProfile,
    clearSession,
  }
})
