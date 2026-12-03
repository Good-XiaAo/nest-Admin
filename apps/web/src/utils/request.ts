import axios from 'axios'
import { useAuthStore } from '@/stores/auth'

declare module 'axios' {
  interface AxiosRequestConfig {
    /** 页面自行展示普通请求错误；会话失效仍由全局处理。 */
    inlineError?: boolean
  }
}

/**
 * 统一请求实例。
 * baseURL 用相对路径 /api，开发环境由 vite 代理转发到 server（见 vite.config.ts）。
 * withCredentials 必须开启：验证码文本存放在 express-session 中，
 * 后续登录校验依赖同一个会话 cookie。
 */
const request = axios.create({
  baseURL: '/api',
  timeout: 10000,
  withCredentials: true,
})

const normalizeMessage = (value: unknown): string | undefined => {
  if (typeof value === 'string') return value.trim() || undefined
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === 'string').join('；') || undefined
  }
}

export const getErrorMessage = async (error: unknown): Promise<string> => {
  if (!axios.isAxiosError<unknown>(error)) {
    return error instanceof Error ? error.message : '请求失败，请稍后重试'
  }

  let data: unknown = error.response?.data
  if (data instanceof Blob) {
    try {
      data = JSON.parse(await data.text()) as unknown
    } catch {
      data = null
    }
  }
  if (typeof data === 'object' && data !== null && 'message' in data) {
    const message = normalizeMessage(data.message)
    if (message) return message
  }
  if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') {
    return '请求超时，请稍后重试'
  }
  if (!error.response) return '网络异常，请检查连接后重试'
  if (error.response.status === 401) return '登录已失效，请重新登录'
  return '请求失败，请稍后重试'
}

request.interceptors.request.use((config) => {
  const auth = useAuthStore()
  if (auth.checkSession() && config.url !== '/auth/login' && config.url !== '/user/code') {
    config.headers.set('Authorization', `Bearer ${auth.token}`)
  }
  return config
})

request.interceptors.response.use(
  (response) => response,
  async (error: unknown) => {
    if (axios.isCancel(error)) return Promise.reject(error)
    if (axios.isAxiosError(error) && error.response?.status === 401) {
      const auth = useAuthStore()
      // 旧请求的 401 不应清除用户随后重新登录获得的新令牌。
      if (auth.token && error.config?.headers.get('Authorization') === `Bearer ${auth.token}`) {
        auth.clearSession()
      }
    }
    if (
      !axios.isAxiosError(error) ||
      !error.config?.inlineError ||
      error.response?.status === 401
    ) {
      ElMessage.error(await getErrorMessage(error))
    }
    return Promise.reject(error)
  },
)

export default request
