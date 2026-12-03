import request from '@/utils/request'
import type { AuthUser } from './auth'

/**
 * 获取图形验证码
 */
export const getCaptcha = async (signal?: AbortSignal): Promise<Blob> => {
  const { data } = await request.get<Blob>('/user/code', { responseType: 'blob', signal })
  if (!(data instanceof Blob) || !data.size || !data.type.startsWith('image/')) {
    throw new Error('验证码响应无效，请点击刷新重试')
  }
  return data
}

/** 按完整用户名查询一个账号，不读取用户列表。 */
export const getUserByUsername = (username: string, signal?: AbortSignal) =>
  request
    .get<AuthUser>(`/user/${encodeURIComponent(username)}`, { signal, inlineError: true })
    .then(({ data }) => data)
