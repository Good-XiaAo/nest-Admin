<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { getProfile } from '@/api/auth'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const loading = ref(false)
const profileError = ref(false)
const controller = new AbortController()

const loadProfile = async () => {
  if (loading.value || controller.signal.aborted) return
  const token = auth.token
  loading.value = true
  profileError.value = false
  try {
    const { data } = await getProfile(controller.signal)
    if (!controller.signal.aborted && auth.token === token) auth.setUser(data)
  } catch {
    if (!controller.signal.aborted) profileError.value = true
  } finally {
    if (!controller.signal.aborted) loading.value = false
  }
}

onMounted(loadProfile)
onBeforeUnmount(() => controller.abort())
</script>

<template>
  <main class="min-h-screen bg-slate-50 px-4 py-8 sm:px-8">
    <div class="mx-auto max-w-5xl">
      <header class="mb-8 flex items-center justify-between gap-4">
        <div>
          <h1 class="text-xl font-semibold text-slate-800">Nest Admin</h1>
          <p class="mt-1 text-sm text-slate-500">管理首页</p>
        </div>
        <el-button @click="auth.clearSession">退出登录</el-button>
      </header>
      <section class="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <h2 class="text-2xl font-semibold text-slate-800">
          欢迎回来，{{ auth.user?.nickname || auth.user?.userName || '用户' }}
        </h2>
        <p class="mt-3 text-sm text-slate-500">
          {{
            loading
              ? '正在加载账号信息…'
              : profileError
                ? '账号信息加载失败，请重试。'
                : '你已成功登录。'
          }}
        </p>
        <el-button v-if="profileError" class="mt-4" type="primary" @click="loadProfile">
          重新加载
        </el-button>
      </section>
    </div>
  </main>
</template>
