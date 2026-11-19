<template>
  <div
    class="relative flex min-h-screen items-center justify-center overflow-hidden bg-slate-900 px-4 py-10"
  >
    <!-- 背景装饰：两团模糊光斑，纯装饰不参与交互 -->
    <div
      class="pointer-events-none absolute -top-32 -left-24 h-96 w-96 rounded-full bg-brand-500/30 blur-3xl"
      aria-hidden="true"
    />
    <div
      class="pointer-events-none absolute -right-24 -bottom-32 h-96 w-96 rounded-full bg-sky-400/20 blur-3xl"
      aria-hidden="true"
    />

    <section
      class="login-card relative w-full max-w-md rounded-2xl border border-white/60 bg-white/95 p-8 shadow-2xl backdrop-blur-sm sm:p-10"
    >
      <!-- 品牌区 -->
      <header class="mb-8 text-center">
        <div
          class="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-brand-700 shadow-lg shadow-brand-600/30"
        >
          <svg
            class="h-7 w-7 text-white"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M12 2 3 7v10l9 5 9-5V7z" />
            <path d="M12 22V12M3 7l9 5 9-5" />
          </svg>
        </div>
        <h1 class="text-2xl font-semibold tracking-tight text-slate-800">Nest Admin</h1>
        <p class="mt-1.5 text-sm text-slate-500">欢迎回来，请登录你的账号</p>
      </header>

      <el-form
        ref="formRef"
        :model="form"
        :rules="rules"
        :disabled="loading"
        size="large"
        label-position="top"
        hide-required-asterisk
        @submit.prevent="handleSubmit"
      >
        <el-form-item label="用户名" prop="username">
          <el-input
            v-model.trim="form.username"
            placeholder="请输入用户名"
            autocomplete="username"
            clearable
            :prefix-icon="User"
          />
        </el-form-item>

        <el-form-item label="密码" prop="password">
          <el-input
            v-model="form.password"
            type="password"
            placeholder="请输入密码"
            autocomplete="current-password"
            show-password
            :prefix-icon="Lock"
          />
        </el-form-item>

        <el-form-item label="验证码" prop="code">
          <div class="flex w-full items-stretch gap-2">
            <el-input
              class="min-w-0 flex-1"
              v-model.trim="form.code"
              placeholder="请输入验证码"
              autocomplete="one-time-code"
              :maxlength="CAPTCHA_LENGTH"
              :disabled="loading || !captchaReady"
              clearable
            />
            <button
              class="h-10 w-32 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-50 p-0 transition-opacity focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:cursor-wait disabled:opacity-70"
              type="button"
              :disabled="captchaLoading || loading"
              :aria-busy="captchaLoading"
              aria-label="点击刷新验证码"
              @click="refreshCaptcha"
            >
              <img
                v-if="captchaUrl"
                :key="captchaUrl"
                :src="captchaUrl"
                alt="验证码，点击刷新"
                class="block h-full w-full object-contain"
                @load="handleCaptchaLoad"
                @error="handleCaptchaError"
              />
              <span v-else class="block px-2 text-sm text-slate-500">
                {{ captchaLoading ? '加载中...' : '点击刷新' }}
              </span>
            </button>
          </div>
        </el-form-item>

        <div class="mb-6 flex items-center justify-between">
          <el-checkbox v-model="rememberUsername">记住用户名</el-checkbox>
          <button
            type="button"
            class="text-sm font-medium text-brand-600 transition-colors hover:text-brand-700 hover:underline"
            @click="handleForgotPassword"
          >
            忘记密码？
          </button>
        </div>

        <el-button
          type="primary"
          class="w-full"
          :loading="loading"
          :disabled="!captchaReady"
          native-type="submit"
        >
          {{ loading ? '登录中...' : '登 录' }}
        </el-button>
      </el-form>

      <p class="mt-8 text-center text-xs text-slate-400">© 2026 Nest Admin · 仅用于内部管理</p>
    </section>
  </div>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import axios from 'axios'
import { Lock, User } from '@element-plus/icons-vue'
import type { FormInstance, FormRules } from 'element-plus'
import { signIn, type LoginRequest } from '@/api/auth'
import { getCaptcha } from '@/api/user'
import { useAuthStore } from '@/stores/auth'
import { getErrorMessage } from '@/utils/request'
import { readStorage, writeStorage } from '@/utils/storage'

const CAPTCHA_LENGTH = 4
const USERNAME_KEY = 'nest-admin:username'
const rememberedUsername = readStorage('local', USERNAME_KEY) ?? ''
const rememberUsername = ref(Boolean(rememberedUsername))
const router = useRouter()
const route = useRoute()
const auth = useAuthStore()
const controller = new AbortController()

const formRef = ref<FormInstance>()
const loading = ref(false)

const form = reactive<LoginRequest>({
  username: rememberedUsername,
  password: 'Admimin123!',
  code: '',
})

const captchaUrl = ref('')
const captchaLoading = ref(false)
const captchaLoaded = ref(false)
const captchaReady = computed(() => !captchaLoading.value && captchaLoaded.value)

watch(rememberUsername, (remember) => {
  if (!remember) writeStorage('local', USERNAME_KEY, null)
})

/** 释放上一次的 Blob URL，并清除已失效的图片。 */
const revokeCaptchaUrl = () => {
  if (captchaUrl.value) URL.revokeObjectURL(captchaUrl.value)
  captchaUrl.value = ''
  captchaLoaded.value = false
}

const showLocalError = async (error: unknown) => {
  if (controller.signal.aborted || axios.isAxiosError(error) || axios.isCancel(error)) return
  const message = await getErrorMessage(error)
  if (!controller.signal.aborted) ElMessage.error(message)
}

const refreshCaptcha = async () => {
  if (controller.signal.aborted || captchaLoading.value || loading.value) return
  captchaLoading.value = true
  try {
    // 刷新会替换服务端 session 中的验证码，旧输入和旧图不能继续使用。
    form.code = ''
    formRef.value?.clearValidate('code')
    revokeCaptchaUrl()

    const blob = await getCaptcha(controller.signal)
    // 请求可能晚于组件卸载完成，此时不能再创建无人释放的 Blob URL。
    if (controller.signal.aborted) return

    captchaUrl.value = URL.createObjectURL(blob)
  } catch (error) {
    await showLocalError(error)
  } finally {
    if (!controller.signal.aborted) captchaLoading.value = false
  }
}

const isCurrentCaptcha = (event: Event) =>
  !controller.signal.aborted && (event.target as HTMLImageElement).src === captchaUrl.value

const handleCaptchaLoad = (event: Event) => {
  if (isCurrentCaptcha(event)) captchaLoaded.value = true
}

const handleCaptchaError = (event: Event) => {
  if (!isCurrentCaptcha(event)) return
  revokeCaptchaUrl()
  ElMessage.error('验证码图片加载失败，请点击刷新重试')
}

onMounted(refreshCaptcha)
onBeforeUnmount(() => {
  controller.abort()
  revokeCaptchaUrl()
})

// 登录只检查必填信息；密码强度与注册长度策略由创建/改密接口负责。
const rules: FormRules<LoginRequest> = {
  username: [{ required: true, message: '请输入用户名', trigger: 'blur' }],
  password: [{ required: true, message: '请输入密码', trigger: 'blur' }],
  code: [
    { required: true, message: '请输入验证码', trigger: 'blur' },
    { pattern: /^[a-zA-Z0-9]{4}$/, message: '请输入 4 位字母或数字验证码', trigger: 'blur' },
  ],
}

/** 先加锁再校验，防重覆盖校验和提交；校验不通过时统一解锁。 */
const handleSubmit = async () => {
  if (controller.signal.aborted || !formRef.value || loading.value || !captchaReady.value) return

  loading.value = true
  let refreshAfterFailure = false
  try {
    const valid = await formRef.value.validate().catch(() => false)
    if (!valid || controller.signal.aborted) return

    const response = await signIn({ ...form }, controller.signal)
    if (controller.signal.aborted) return
    auth.setSession(response.token, response.data)
    writeStorage('local', USERNAME_KEY, rememberUsername.value ? form.username : null)
    form.password = ''
    form.code = ''
    ElMessage.success('登录成功')

    const redirect = route.query.redirect
    const target =
      typeof redirect === 'string' &&
      redirect.startsWith('/') &&
      !redirect.startsWith('//') &&
      router.resolve(redirect).matched.some((record) => record.meta.requiresAuth)
        ? redirect
        : '/home'
    await router.replace(target)
  } catch (error) {
    if (controller.signal.aborted || axios.isCancel(error)) return
    refreshAfterFailure = true
    await showLocalError(error)
  } finally {
    if (!controller.signal.aborted) {
      loading.value = false
      if (refreshAfterFailure) await refreshCaptcha()
    }
  }
}

const handleForgotPassword = () => {
  ElMessage.info('请联系管理员重置密码')
}
</script>
<style scoped>
/* 卡片入场：轻微上浮 + 淡入，尊重用户的「减弱动态效果」系统偏好 */
.login-card {
  animation: card-in 0.4s cubic-bezier(0.16, 1, 0.3, 1) both;
}

@keyframes card-in {
  from {
    opacity: 0;
    transform: translateY(12px) scale(0.98);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

@media (prefers-reduced-motion: reduce) {
  .login-card {
    animation: none;
  }
}

/* 让 Element Plus 的输入框边框更柔和，与卡片风格统一 */
:deep(.el-form-item__label) {
  font-weight: 500;
  color: var(--color-slate-600);
}

:deep(.el-input__wrapper) {
  border-radius: 0.5rem;
}
</style>
