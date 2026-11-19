import { computed, onScopeDispose, ref } from 'vue'
import { defineStore } from 'pinia'
import type { AuthUser } from '@/api/auth'
import { readStorage, writeStorage } from '@/utils/storage'

const TOKEN_KEY = 'nest-admin:token'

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
  const isAuthenticated = computed(() => Boolean(token.value))
  let expiryTimer: number | undefined

  const clearSession = () => {
    window.clearTimeout(expiryTimer)
    expiryTimer = undefined
    token.value = ''
    expiresAt.value = 0
    user.value = null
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
    token.value = nextToken
    expiresAt.value = expiry
    user.value = nextUser
    writeStorage('session', TOKEN_KEY, nextToken)
    scheduleExpiry()
  }

  const setUser = (nextUser: AuthUser) => {
    user.value = nextUser
  }

  const handleVisibilityChange = () => {
    if (document.visibilityState === 'visible') scheduleExpiry()
  }

  scheduleExpiry()
  document.addEventListener('visibilitychange', handleVisibilityChange)
  onScopeDispose(() => {
    window.clearTimeout(expiryTimer)
    document.removeEventListener('visibilitychange', handleVisibilityChange)
  })

  return { token, user, isAuthenticated, checkSession, setSession, setUser, clearSession }
})
