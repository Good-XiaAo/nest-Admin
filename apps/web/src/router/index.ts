import { createRouter, createWebHistory } from 'vue-router'
import type { NavigationGuard } from 'vue-router'
import { useAuthStore } from '@/stores/auth'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    { path: '/', redirect: '/home' },
    {
      path: '/login',
      name: 'login',
      component: () => import('@/views/login/index.vue'),
      meta: { title: '登录' },
    },
    {
      path: '/home',
      name: 'home',
      component: () => import('@/views/home/index.vue'),
      meta: { title: '首页', requiresAuth: true },
    },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})

const checkRouteAuth: NavigationGuard = (to) => {
  const auth = useAuthStore()
  const authenticated = auth.checkSession()
  if (to.meta.requiresAuth && !authenticated) {
    return { name: 'login', query: { redirect: to.fullPath } }
  }
  if (to.name === 'login' && authenticated) return { name: 'home' }
}

router.beforeEach(checkRouteAuth)
// 懒加载组件期间登录态可能失效，确认导航前再次检查。
router.beforeResolve(checkRouteAuth)
router.afterEach((to, _from, failure) => {
  if (failure) return
  document.title = `${String(to.meta.title ?? '首页')} · Nest Admin`
})

export default router
