<script setup lang="ts">
import { useAuthStore } from '@/stores/auth'

defineProps<{ status: 403 | 404 }>()
const auth = useAuthStore()
</script>

<template>
  <component
    :is="status === 404 ? 'main' : 'section'"
    class="grid place-items-center bg-slate-50 px-4 py-12 text-center"
    :class="status === 404 ? 'min-h-dvh' : 'min-h-[60vh]'"
  >
    <div class="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
      <p class="text-5xl font-semibold tracking-tight text-brand-600">{{ status }}</p>
      <h1 class="mt-4 text-xl font-semibold text-slate-950">
        {{ status === 403 ? '无权访问' : '页面不存在' }}
      </h1>
      <p class="mt-2 text-sm text-slate-600">
        {{ status === 403 ? '当前账号没有访问此页面的权限。' : '请检查地址，或返回首页继续操作。' }}
      </p>
      <RouterLink
        :to="{ name: auth.isAuthenticated ? 'home' : 'login' }"
        class="mt-6 inline-flex min-h-10 items-center rounded-lg bg-brand-600 px-4 text-sm font-medium text-white hover:bg-brand-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
        >{{ auth.isAuthenticated ? '返回首页' : '前往登录' }}</RouterLink
      >
    </div>
  </component>
</template>
