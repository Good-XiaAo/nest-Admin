<script setup lang="ts">
import { Grid } from '@element-plus/icons-vue'
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue'
import type { MenuInstance } from 'element-plus'
import { getActiveMenuGroups, type MenuItem } from '@/router/navigation'
import AdminMenuItems from './AdminMenuItems.vue'

const {
  items,
  active,
  collapsed = false,
} = defineProps<{ items: MenuItem[]; active: string; collapsed?: boolean }>()
const emit = defineEmits<{ select: [] }>()
const expandedMenu = useTemplateRef<MenuInstance>('expandedMenu')
const activeGroups = computed(() => getActiveMenuGroups(items, active))
const compactMenu = ref(collapsed)
const railEntering = ref(false)
const MENU_FADE_MS = 180
const menuFade = `${MENU_FADE_MS}ms ease-in-out`
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

watch(
  () => collapsed,
  (compact, _previous, onCleanup) => {
    railEntering.value = !compact && compactMenu.value && !reducedMotion.matches
    if (!compact || reducedMotion.matches) compactMenu.value = compact
    if (reducedMotion.matches || (!compact && !railEntering.value)) return

    // 只在切换侧栏模式时启用整体淡入淡出，不在点击子菜单时重播。
    const timer = window.setTimeout(() => {
      if (compact) compactMenu.value = true
      else railEntering.value = false
    }, MENU_FADE_MS + 20)
    onCleanup(() => window.clearTimeout(timer))
  },
)

// 仅在导航变化时展开活动项的分组，折叠侧栏不改变用户点开的分组。
watch([() => active, activeGroups], async ([, groups], _previous, onCleanup) => {
  if (!groups.length) return
  let stale = false
  onCleanup(() => {
    stale = true
  })
  // 等子菜单挂载并完成 Element Plus 的注册后再展开。
  await nextTick()
  if (!stale) groups.forEach((group) => expandedMenu.value?.open(group))
})
</script>

<template>
  <div
    class="admin-nav flex h-full min-h-0 flex-col"
    :class="{ 'is-compact': collapsed, 'is-rail-entering': railEntering }"
  >
    <RouterLink
      :to="{ name: 'home' }"
      aria-label="Nest Admin 首页"
      class="admin-nav-brand flex h-16 shrink-0 items-center gap-3 overflow-hidden border-b text-slate-50"
      @click="emit('select')"
    >
      <span
        class="admin-nav-logo grid shrink-0 place-items-center rounded-xl bg-brand-600 text-white"
      >
        <Grid class="size-5" aria-hidden="true" />
      </span>
      <span class="admin-nav-brand-copy whitespace-nowrap" aria-hidden="true">
        <span class="block text-sm font-semibold">Nest Admin</span>
        <span class="admin-nav-muted block text-xs">管理后台</span>
      </span>
    </RouterLink>

    <nav aria-label="主导航" class="min-h-0 flex-1 overflow-x-hidden overflow-y-auto py-4">
      <div class="admin-nav-caption" aria-hidden="true">
        <div class="overflow-hidden">
          <p class="admin-nav-muted px-5 pb-2 text-xs font-medium tracking-wider whitespace-nowrap">
            导航
          </p>
        </div>
      </div>
      <!-- 保留展开菜单实例，二级分组状态不会被图标模式的临时弹层重置。 -->
      <el-menu
        v-show="!compactMenu"
        ref="expandedMenu"
        class="admin-menu admin-menu--expanded"
        :aria-hidden="compactMenu || undefined"
        :collapse-transition="false"
        :default-active="active"
        :default-openeds="activeGroups"
        router
        @select="emit('select')"
      >
        <AdminMenuItems :items="items" :active="active" />
      </el-menu>
      <el-menu
        v-if="compactMenu"
        class="admin-menu admin-menu--compact"
        collapse
        :collapse-transition="false"
        :default-active="active"
        popper-class="admin-menu-popper"
        router
        @select="emit('select')"
      >
        <AdminMenuItems :items="items" :active="active" />
      </el-menu>
    </nav>
  </div>
</template>

<style scoped>
.admin-nav {
  --admin-nav-logo-size: 2.25rem;
  background-color: var(--admin-nav-bg);
}

.admin-nav-brand {
  border-color: var(--admin-nav-border);
  padding-inline: calc((var(--admin-nav-compact-width) - var(--admin-nav-logo-size)) / 2);
}

.admin-nav-logo {
  width: var(--admin-nav-logo-size);
  height: var(--admin-nav-logo-size);
}

.admin-nav :deep(.admin-menu-label) {
  display: inline-block;
}

.admin-nav-caption {
  display: grid;
  grid-template-rows: 1fr;
  transition:
    grid-template-rows var(--admin-nav-motion),
    opacity var(--admin-nav-motion);
}

.admin-nav.is-compact .admin-nav-brand-copy {
  opacity: 0;
  transform: translateX(-0.875rem);
}

.admin-menu--expanded > :deep(.el-menu-item > .admin-menu-label),
.admin-menu--expanded > :deep(.el-sub-menu > .el-sub-menu__title > .admin-menu-label),
.admin-menu--expanded > :deep(.el-sub-menu > .el-sub-menu__title > .el-sub-menu__icon-arrow),
.admin-menu--expanded > :deep(.el-sub-menu > .el-menu--inline) {
  opacity: var(--admin-nav-entry-opacity, 1);
  transition: opacity var(--admin-nav-menu-fade, 0ms);
}

.admin-nav.is-compact .admin-menu--expanded {
  --admin-nav-entry-opacity: 0;
}

.admin-nav.is-compact .admin-menu--expanded :deep(.el-menu--inline) {
  pointer-events: none;
}

@media (prefers-reduced-motion: no-preference) {
  .admin-nav {
    --admin-nav-reveal: 210ms cubic-bezier(0.2, 0.65, 0.3, 1);
    --admin-nav-dismiss: 140ms ease-in;
    --admin-nav-menu-fade: v-bind(menuFade);
  }

  .admin-nav-brand-copy {
    transition:
      opacity var(--admin-nav-reveal) 65ms,
      transform var(--admin-nav-reveal) 65ms;
  }

  .admin-nav.is-compact .admin-nav-brand-copy {
    transition:
      opacity var(--admin-nav-dismiss),
      transform var(--admin-nav-dismiss);
  }

  .is-rail-entering .admin-menu--expanded > :deep(.el-menu-item > .admin-menu-label),
  .is-rail-entering
    .admin-menu--expanded
    > :deep(.el-sub-menu > .el-sub-menu__title > .admin-menu-label),
  .is-rail-entering
    .admin-menu--expanded
    > :deep(.el-sub-menu > .el-sub-menu__title > .el-sub-menu__icon-arrow),
  .is-rail-entering
    .admin-menu--expanded
    > :deep(
      .el-sub-menu
        > .el-menu--inline:not(
          .el-collapse-transition-enter-active,
          .el-collapse-transition-leave-active
        )
    ) {
    animation: admin-nav-menu-in var(--admin-nav-menu-fade);
  }

  /* 二级菜单沿用组件库的高度过渡，单独淡入淡出，不触发侧栏动效。 */
  .admin-menu--expanded :deep(.el-menu--inline.el-collapse-transition-enter-active),
  .admin-menu--expanded :deep(.el-menu--inline.el-collapse-transition-leave-active) {
    transition:
      max-height var(--el-transition-duration) ease-in-out,
      padding-top var(--el-transition-duration) ease-in-out,
      padding-bottom var(--el-transition-duration) ease-in-out,
      opacity var(--el-transition-duration) ease-in-out;
  }

  .admin-menu--expanded :deep(.el-menu--inline.el-collapse-transition-enter-from),
  .admin-menu--expanded :deep(.el-menu--inline.el-collapse-transition-leave-to) {
    opacity: 0;
  }
}

@keyframes admin-nav-menu-in {
  from {
    opacity: 0;
  }

  to {
    opacity: 1;
  }
}

.admin-nav.is-compact .admin-nav-caption {
  grid-template-rows: 0fr;
  opacity: 0;
}

.admin-nav-muted {
  color: var(--admin-nav-muted);
}

/* 折叠时的二级菜单会挂载到 body，单独用弹层类名继承侧栏配色。 */
.admin-menu,
.admin-menu :deep(.el-menu),
:global(.admin-menu-popper .el-menu) {
  --el-menu-bg-color: var(--admin-nav-bg);
  --el-menu-hover-bg-color: var(--admin-nav-hover);
  --el-menu-text-color: var(--admin-nav-text);
  --el-menu-active-color: var(--admin-nav-active-text);
}

:global(.admin-menu-popper.el-popper.is-light) {
  background-color: var(--admin-nav-bg);
  border-color: var(--admin-nav-border);
}

.admin-menu {
  --el-menu-item-height: 44px;
  --el-menu-sub-item-height: 40px;
  --admin-menu-gutter: 0.625rem;
  --el-menu-icon-width: 1.25rem;
  --el-menu-base-level-padding: calc(
    (var(--admin-nav-compact-width) - 2 * var(--admin-menu-gutter) - var(--el-menu-icon-width)) / 2
  );
  border-right: 0;
  padding-inline: var(--admin-menu-gutter);
}

.admin-menu :deep(.el-menu-item),
.admin-menu :deep(.el-sub-menu__title) {
  border-radius: 8px;
  margin-block: 2px;
}

.admin-menu :deep(.el-menu-item:focus-visible),
.admin-menu :deep(.el-sub-menu__title:focus-visible),
:global(.admin-menu-popper .el-menu-item:focus-visible) {
  outline: 2px solid var(--admin-nav-active-text);
  outline-offset: -2px;
}

.admin-menu :deep(.el-menu-item.is-active),
.admin-nav.is-compact .admin-menu > :deep(.el-sub-menu.is-active > .el-sub-menu__title),
:global(.admin-menu-popper .el-menu-item.is-active) {
  background-color: var(--admin-nav-active-bg);
  font-weight: 600;
}

.admin-menu--compact {
  width: 100%;
}

/* 按最终窄栏宽度对齐，避免图标在宽度过渡期间来回移动。 */
.admin-menu--compact > :deep(.el-menu-item .el-menu-tooltip__trigger),
.admin-menu--compact > :deep(.el-sub-menu > .el-sub-menu__title) {
  justify-content: flex-start;
  padding-inline: var(--el-menu-base-level-padding);
}
</style>
