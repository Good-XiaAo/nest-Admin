<script setup lang="ts">
import { House } from '@element-plus/icons-vue'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
</script>

<template>
  <section aria-labelledby="home-title">
    <header class="mb-6">
      <h1 id="home-title" class="text-2xl font-semibold tracking-tight text-slate-950">首页</h1>
      <p class="mt-2 text-sm text-slate-600">欢迎使用 Nest Admin 管理后台。</p>
    </header>
    <div class="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      <span class="grid size-11 place-items-center rounded-xl bg-brand-50 text-brand-700">
        <House class="size-5" aria-hidden="true" />
      </span>
      <h2 class="mt-4 text-xl font-semibold break-words text-slate-950">
        欢迎回来{{ auth.user ? `，${auth.user.nickname || auth.user.userName}` : '' }}
      </h2>
      <div v-if="auth.profileStatus === 'error'" class="mt-2 text-sm text-slate-600" role="status">
        <p>账号信息加载失败，请重试。</p>
        <el-button class="mt-4" type="primary" plain @click="auth.ensureProfile()"
          >重新加载</el-button
        >
      </div>
      <p v-else class="mt-2 text-sm text-slate-600" role="status">
        {{ auth.user ? '你已成功登录。' : '正在加载账号信息…' }}
      </p>
    </div>
  </section>
</template>
