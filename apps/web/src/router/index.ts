import { createRouter, createWebHistory } from 'vue-router'
import type { NavigationGuard, RouteLocationNormalized } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { allowsRole } from './navigation'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/login',
      name: 'login',
      component: () => import('@/views/login/index.vue'),
      meta: { title: '登录' },
    },
    {
      path: '/',
      component: () => import('@/layouts/AdminLayout.vue'),
      meta: { requiresAuth: true },
      children: [
        { path: '', redirect: { name: 'home' } },
        {
          path: 'home',
          name: 'home',
          component: () => import('@/views/home/index.vue'),
          meta: { title: '首页', menu: { icon: 'home', order: 10 } },
        },
        {
          path: 'system',
          meta: { title: '系统管理', roles: ['admin'], menu: { icon: 'system', order: 20 } },
          children: [
            { path: '', redirect: { name: 'user-search' } },
            {
              path: 'users',
              name: 'user-search',
              component: () => import('@/views/system/users/index.vue'),
              meta: { title: '用户查询', menu: { icon: 'user', order: 10 } },
            },
          ],
        },
        {
          path: 'profile',
          name: 'profile',
          component: () => import('@/views/profile/index.vue'),
          meta: { title: '个人中心' },
        },
        {
          path: '403',
          name: 'forbidden',
          component: () => import('@/views/status/index.vue'),
          props: { status: 403 },
          meta: { title: '无权访问' },
        },
      ],
    },
    {
      path: '/:pathMatch(.*)*',
      name: 'not-found',
      component: () => import('@/views/status/index.vue'),
      props: { status: 404 },
      meta: { title: '页面不存在' },
    },
  ],
})

const loginRedirect = (to: RouteLocationNormalized) => ({
  name: 'login',
  query: { redirect: to.fullPath },
})

const checkRouteAccess: NavigationGuard = (to) => {
  const auth = useAuthStore()
  const authenticated = auth.checkSession()
  if (to.meta.requiresAuth && !authenticated) return loginRedirect(to)
  if (to.name === 'login' && authenticated) return { name: 'home' }

  const restricted = to.matched.filter((record) => record.meta.roles)
  if (!restricted.length) return

  const checkRole = () =>
    restricted.every((record) => allowsRole(record.meta, auth.user))
      ? undefined
      : { name: 'forbidden' }

  if (auth.user) return checkRole()
  // 刷新后只有令牌，先恢复服务端角色。请求失败时回首页重试，不误判为无权限。
  return auth.ensureProfile().then(() => {
    if (!auth.checkSession()) return loginRedirect(to)
    return auth.user ? checkRole() : { name: 'home' }
  })
}

router.beforeEach(checkRouteAccess)
// 懒加载组件期间登录态可能失效，确认导航前再次检查。
router.beforeResolve(checkRouteAccess)
router.afterEach((to, _from, failure) => {
  if (failure) return
  document.title = `${to.meta.title ?? '首页'} · Nest Admin`
})

export default router
