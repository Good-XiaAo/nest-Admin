<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowDown, Fold, Operation, SwitchButton, User } from '@element-plus/icons-vue'
import { getActiveMenu, getBreadcrumbs, getMenuItems } from '@/router/navigation'
import { useAuthStore } from '@/stores/auth'
import { readStorage, writeStorage } from '@/utils/storage'
import AdminNav from './AdminNav.vue'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const COLLAPSED_KEY = 'nest-admin:sidebar-collapsed'
const collapsed = ref(readStorage('local', COLLAPSED_KEY) === 'true')
const mobileOpen = ref(false)

const items = computed(() => getMenuItems(router.options.routes, auth.user))
const active = computed(() => getActiveMenu(route.matched))
const home = router.getRoutes().find((record) => record.name === 'home')
const breadcrumbs = computed(() => (home ? getBreadcrumbs(route.matched, home) : []))
const accountName = computed(() => auth.user?.nickname || auth.user?.userName || '账号')

const desktop = window.matchMedia('(min-width: 48rem)')
const closeMobileMenuOnDesktop = ({ matches }: MediaQueryListEvent) => {
  if (matches) mobileOpen.value = false
}
onMounted(() => desktop.addEventListener('change', closeMobileMenuOnDesktop))
onBeforeUnmount(() => desktop.removeEventListener('change', closeMobileMenuOnDesktop))
watch(collapsed, (value) => writeStorage('local', COLLAPSED_KEY, String(value)))
watch(
  () => route.fullPath,
  () => (mobileOpen.value = false),
)
watch(
  () => auth.token,
  (token) => {
    if (token && auth.profileStatus === 'idle') void auth.ensureProfile()
  },
  { immediate: true },
)

const handleAccountCommand = (command: unknown) => {
  if (command === 'profile') void router.push({ name: 'profile' })
  if (command === 'logout') auth.clearSession()
}
</script>

<template>
  <div class="flex min-h-dvh bg-slate-50 text-slate-900">
    <aside
      id="desktop-nav"
      class="desktop-nav sticky top-0 hidden h-dvh shrink-0 md:block"
      :class="{ 'is-compact': collapsed }"
    >
      <AdminNav :items="items" :active="active" :collapsed="collapsed" />
    </aside>

    <div class="min-w-0 flex-1">
      <header
        class="sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-slate-200/80 bg-white px-3 sm:gap-4 sm:px-6"
      >
        <button
          type="button"
          class="topbar-button inline-flex md:hidden"
          aria-label="打开导航菜单"
          :aria-expanded="mobileOpen"
          @click="mobileOpen = true"
        >
          <Operation class="size-5" aria-hidden="true" />
        </button>
        <button
          type="button"
          class="topbar-button hidden w-10 shrink-0 md:inline-flex"
          aria-controls="desktop-nav"
          :aria-label="collapsed ? '展开侧栏' : '折叠侧栏'"
          :aria-expanded="!collapsed"
          :title="collapsed ? '展开侧栏' : '折叠侧栏'"
          @click="collapsed = !collapsed"
        >
          <Fold
            class="sidebar-toggle-icon size-5"
            :class="{ 'is-rotated': collapsed }"
            aria-hidden="true"
          />
        </button>
        <nav aria-label="面包屑" class="min-w-0 flex-1">
          <ol
            class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600 sm:text-sm"
          >
            <li v-for="(crumb, index) in breadcrumbs" :key="index" class="flex items-center gap-2">
              <span v-if="index" class="text-slate-400" aria-hidden="true">/</span>
              <RouterLink
                v-if="crumb.to"
                :to="crumb.to"
                class="rounded-sm hover:text-brand-700 hover:underline focus-visible:outline-2 focus-visible:outline-brand-600"
                >{{ crumb.title }}</RouterLink
              >
              <span
                v-else-if="index === breadcrumbs.length - 1"
                class="font-semibold text-slate-950"
                aria-current="page"
                >{{ crumb.title }}</span
              >
              <span v-else>{{ crumb.title }}</span>
            </li>
          </ol>
        </nav>

        <el-dropdown trigger="click" class="shrink-0" @command="handleAccountCommand">
          <button
            type="button"
            class="topbar-button inline-flex gap-2 px-1 sm:px-2"
            aria-label="账号菜单"
          >
            <span
              class="grid size-8 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-700"
            >
              <User class="size-4" aria-hidden="true" />
            </span>
            <span class="hidden max-w-32 truncate text-sm font-medium text-slate-800 sm:block">{{
              accountName
            }}</span>
            <ArrowDown class="hidden size-3 sm:block" aria-hidden="true" />
          </button>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item command="profile" :icon="User">个人中心</el-dropdown-item>
              <el-dropdown-item command="logout" :icon="SwitchButton" divided
                >退出登录</el-dropdown-item
              >
            </el-dropdown-menu>
          </template>
        </el-dropdown>
      </header>

      <main class="mx-auto w-full max-w-7xl px-4 py-6 sm:px-8 sm:py-8">
        <RouterView />
      </main>
    </div>

    <el-drawer
      v-model="mobileOpen"
      title="导航菜单"
      direction="ltr"
      size="min(18rem, 88vw)"
      class="admin-nav-drawer"
    >
      <AdminNav :items="items" :active="active" @select="mobileOpen = false" />
    </el-drawer>
  </div>
</template>

<style scoped>
.desktop-nav {
  width: 15rem;
  transition: width var(--admin-nav-motion);
}

.desktop-nav.is-compact {
  width: var(--admin-nav-compact-width);
}

.sidebar-toggle-icon {
  transition: transform var(--admin-nav-motion);
}

.sidebar-toggle-icon.is-rotated {
  transform: rotate(180deg);
}

.topbar-button {
  min-width: 2.5rem;
  height: 2.5rem;
  align-items: center;
  justify-content: center;
  border-radius: 0.5rem;
  color: var(--color-slate-600);
  cursor: pointer;
}

.topbar-button:hover {
  background: var(--color-slate-100);
  color: var(--color-slate-950);
}

.topbar-button:focus-visible {
  outline: 2px solid var(--color-brand-600);
  outline-offset: 2px;
}

:global(.admin-nav-drawer) {
  --el-drawer-padding-primary: 0.875rem;
  --el-drawer-bg-color: var(--admin-nav-bg);
  --el-color-primary: var(--admin-nav-active-text);
}

:global(.admin-nav-drawer .el-drawer__header) {
  margin-bottom: 0;
  padding-bottom: 0.625rem;
  border-bottom: 1px solid var(--admin-nav-border);
  color: var(--admin-nav-text);
}

:global(.admin-nav-drawer .el-drawer__body) {
  padding: 0;
}
</style>
