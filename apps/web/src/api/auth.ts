import request from '@/utils/request'

export interface LoginRequest {
  username: string
  password: string
  code: string
}

export interface AuthUser {
  id: number
  userName: string
  nickname: string | null
  role: 'admin' | 'user'
  isActive: boolean
  email: string | null
  phone: string | null
  lastLoginAt: string | null
  createdAt: string
}

export interface UserResponse {
  status: number
  message: string
  data: AuthUser
}

export interface LoginResponse extends UserResponse {
  token: string
}

export const signIn = (data: LoginRequest, signal?: AbortSignal) =>
  request.post<LoginResponse>('/auth/login', data, { signal }).then(({ data }) => data)

export const getProfile = (signal?: AbortSignal) =>
  request.get<UserResponse>('/auth/profile', { signal, inlineError: true }).then(({ data }) => data)
