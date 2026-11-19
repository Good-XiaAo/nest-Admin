import { createApp, watch } from 'vue'
import { createPinia } from 'pinia'

import App from './App.vue'
import router from './router'
import { useAuthStore } from '@/stores/auth'

// Tailwind 入口，同时承载 Element Plus 的主题变量覆盖
import '@/assets/main.css'

const app = createApp(App)

app.use(createPinia())
app.use(router)

const auth = useAuthStore()
watch(
  [() => auth.isAuthenticated, () => router.currentRoute.value],
  ([authenticated, route]) => {
    if (!authenticated && route.meta.requiresAuth) {
      void router.replace({ name: 'login' })
    }
  },
  { immediate: true },
)

app.mount('#app')
