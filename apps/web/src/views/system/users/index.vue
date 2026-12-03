<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { Search } from '@element-plus/icons-vue'
import axios from 'axios'
import type { AuthUser } from '@/api/auth'
import { getUserByUsername } from '@/api/user'
import UserDetails from '@/components/UserDetails.vue'
import { useAuthStore } from '@/stores/auth'
import { getErrorMessage } from '@/utils/request'

const auth = useAuthStore()
const username = ref('')
const inputError = ref('')
const requestError = ref('')
const notFound = ref(false)
const loading = ref(false)
const result = ref<AuthUser | null>(null)
let controller: AbortController | undefined

const resetSearch = () => {
  controller?.abort()
  controller = undefined
  loading.value = false
  inputError.value = ''
  requestError.value = ''
  notFound.value = false
  result.value = null
}

watch(() => auth.token, resetSearch)
onBeforeUnmount(() => controller?.abort())

const search = async () => {
  if (loading.value || !auth.checkSession()) return
  resetSearch()
  const target = username.value.trim()
  const length = [...target].length
  if (length < 2 || length > 32) {
    inputError.value = target ? '用户名长度必须为 2～32 个字符。' : '请输入完整用户名。'
    return
  }
  // /user/code 是验证码接口；浏览器会把 .. 作为上一级路径处理。
  if (target.toLowerCase() === 'code' || target === '..') {
    inputError.value = '该用户名与现有接口路径冲突，暂不支持通过此页查询。'
    return
  }

  const requestController = new AbortController()
  const token = auth.token
  controller = requestController
  loading.value = true
  const isCurrent = () => !requestController.signal.aborted && auth.token === token
  try {
    const data = await getUserByUsername(target, requestController.signal)
    if (!isCurrent()) return
    if (!data || typeof data.userName !== 'string') throw new Error('查询响应无效，请稍后重试。')
    result.value = data
  } catch (error) {
    if (!isCurrent()) return
    if (axios.isAxiosError(error) && error.response?.status === 404) {
      notFound.value = true
    } else {
      const message = await getErrorMessage(error)
      if (isCurrent()) requestError.value = message
    }
  } finally {
    if (controller === requestController) {
      controller = undefined
      loading.value = false
    }
  }
}
</script>

<template>
  <section aria-labelledby="users-title">
    <header class="mb-6">
      <h1 id="users-title" class="text-2xl font-semibold tracking-tight text-slate-950">
        用户查询
      </h1>
      <p class="mt-2 text-sm text-slate-600">按完整用户名查询单个账号的资料和状态。</p>
    </header>

    <form
      class="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8"
      @submit.prevent="search"
    >
      <label for="lookup-username" class="mb-2 block text-sm font-medium text-slate-900"
        >用户名</label
      >
      <div class="flex max-w-lg items-start gap-3">
        <el-input
          id="lookup-username"
          v-model="username"
          size="large"
          placeholder="输入完整用户名"
          :disabled="loading"
          :aria-invalid="inputError ? 'true' : undefined"
          :aria-describedby="inputError ? 'lookup-error' : undefined"
          clearable
          @input="inputError = ''"
        />
        <el-button
          type="primary"
          size="large"
          native-type="submit"
          :icon="Search"
          :loading="loading"
          >查询</el-button
        >
      </div>
      <p v-if="inputError" id="lookup-error" class="mt-2 text-sm text-red-700" role="alert">
        {{ inputError }}
      </p>
    </form>

    <section
      class="mt-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8"
      aria-labelledby="lookup-result-title"
    >
      <h2 id="lookup-result-title" class="mb-5 text-base font-semibold text-slate-950">查询结果</h2>
      <UserDetails v-if="result" :user="result" />
      <p v-else-if="requestError" class="text-sm text-red-700" role="alert">{{ requestError }}</p>
      <p v-else class="text-sm text-slate-600" role="status">
        {{
          loading
            ? '正在查询…'
            : notFound
              ? '未找到该用户，请检查用户名。'
              : '输入用户名后即可查询。'
        }}
      </p>
    </section>
  </section>
</template>
