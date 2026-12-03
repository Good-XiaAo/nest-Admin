<script setup lang="ts">
import UserDetails from '@/components/UserDetails.vue'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
</script>

<template>
  <section aria-labelledby="profile-title">
    <header class="mb-6">
      <h1 id="profile-title" class="text-2xl font-semibold tracking-tight text-slate-950">
        个人中心
      </h1>
      <p class="mt-2 text-sm text-slate-600">查看当前登录账号的基本资料。</p>
    </header>
    <div class="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      <h2 class="mb-5 text-base font-semibold text-slate-950">账号资料</h2>
      <UserDetails v-if="auth.user" :user="auth.user" />
      <div v-else-if="auth.profileStatus === 'error'" class="text-sm text-slate-600" role="status">
        <p>账号信息加载失败，请重试。</p>
        <el-button class="mt-4" type="primary" plain @click="auth.ensureProfile()"
          >重新加载</el-button
        >
      </div>
      <p v-else class="text-sm text-slate-600" role="status">正在加载账号信息…</p>
    </div>
  </section>
</template>
