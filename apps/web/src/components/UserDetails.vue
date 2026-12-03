<script setup lang="ts">
import type { AuthUser } from '@/api/auth'

defineProps<{ user: AuthUser }>()

const dateFormat = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' })
const formatDate = (value: string | null) => {
  if (!value) return '—'
  const timestamp = Date.parse(value)
  return Number.isNaN(timestamp) ? '—' : dateFormat.format(timestamp)
}
</script>

<template>
  <dl class="grid grid-cols-1 gap-x-8 gap-y-5 text-sm sm:grid-cols-2 lg:grid-cols-3">
    <div class="min-w-0">
      <dt class="text-slate-500">用户名</dt>
      <dd class="mt-1 font-medium break-words text-slate-900">{{ user.userName }}</dd>
    </div>
    <div class="min-w-0">
      <dt class="text-slate-500">昵称</dt>
      <dd class="mt-1 break-words text-slate-900">{{ user.nickname || '—' }}</dd>
    </div>
    <div>
      <dt class="text-slate-500">角色</dt>
      <dd class="mt-1 text-slate-900">{{ user.role === 'admin' ? '管理员' : '普通用户' }}</dd>
    </div>
    <div>
      <dt class="text-slate-500">账号状态</dt>
      <dd class="mt-1">
        <el-tag :type="user.isActive ? 'success' : 'info'" effect="light">
          {{ user.isActive ? '已激活' : '未激活' }}
        </el-tag>
      </dd>
    </div>
    <div class="min-w-0">
      <dt class="text-slate-500">邮箱</dt>
      <dd class="mt-1 break-words text-slate-900">{{ user.email || '—' }}</dd>
    </div>
    <div>
      <dt class="text-slate-500">手机号</dt>
      <dd class="mt-1 text-slate-900">{{ user.phone || '—' }}</dd>
    </div>
    <div>
      <dt class="text-slate-500">创建时间</dt>
      <dd class="mt-1 text-slate-900">{{ formatDate(user.createdAt) }}</dd>
    </div>
    <div>
      <dt class="text-slate-500">最近登录</dt>
      <dd class="mt-1 text-slate-900">{{ formatDate(user.lastLoginAt) }}</dd>
    </div>
  </dl>
</template>
