import type { RouteMeta, RouteRecordNormalized, RouteRecordRaw } from 'vue-router'
import type { AuthUser } from '@/api/auth'

export type MenuIcon = 'home' | 'system' | 'user'

declare module 'vue-router' {
  interface RouteMeta {
    title?: string
    requiresAuth?: boolean
    roles?: readonly AuthUser['role'][]
    menu?: { order: number; icon: MenuIcon }
  }
}

interface MenuEntry {
  key: string
  title: string
  icon: MenuIcon
  order: number
}

export type MenuItem = MenuEntry &
  ({ kind: 'link'; name: string } | { kind: 'group'; children: MenuItem[] })

export const allowsRole = (meta: RouteMeta | undefined, user: AuthUser | null) =>
  !meta?.roles || (user?.isActive === true && meta.roles.includes(user.role))

export const getMenuItems = (routes: readonly RouteRecordRaw[], user: AuthUser | null) => {
  const visit = (records: readonly RouteRecordRaw[], parentKey = ''): MenuItem[] => {
    const items: MenuItem[] = []
    for (const record of records) {
      const meta = record.meta
      if (!allowsRole(meta, user)) continue

      const key = record.path.startsWith('/')
        ? record.path
        : `${parentKey.replace(/\/$/, '')}/${record.path}`
      const children = record.children ? visit(record.children, key) : []
      if (!meta?.title || !meta.menu) {
        // 无菜单配置的布局层不占据菜单层级，其可见子路由仍可进入菜单。
        items.push(...children)
        continue
      }

      const item = { key, title: meta.title, ...meta.menu }
      if (record.children) {
        if (children.length) items.push({ ...item, kind: 'group', children })
      } else if (typeof record.name === 'string' && !record.redirect) {
        items.push({ ...item, kind: 'link', name: record.name })
      }
    }
    return items.sort((a, b) => a.order - b.order)
  }
  return visit(routes)
}

export const getActiveMenu = (matched: readonly RouteRecordNormalized[]) => {
  for (let index = matched.length - 1; index >= 0; index--) {
    const record = matched[index]
    if (typeof record?.name === 'string' && record.meta.menu) return record.name
  }
  return ''
}

export const getActiveMenuGroups = (items: readonly MenuItem[], active: string): string[] => {
  const findGroups = (entries: readonly MenuItem[]): string[] | undefined => {
    for (const item of entries) {
      if (item.kind === 'link') {
        if (item.name === active) return []
      } else {
        const ancestors = findGroups(item.children)
        if (ancestors) return [item.key, ...ancestors]
      }
    }
  }
  return active ? (findGroups(items) ?? []) : []
}

interface Breadcrumb {
  title: string
  to?: { name: string }
}

export const getBreadcrumbs = (
  matched: readonly RouteRecordNormalized[],
  home: RouteRecordNormalized,
): Breadcrumb[] => {
  const records = matched.filter((record) => record.meta.title)
  if (!records.some((record) => record.name === home.name)) records.unshift(home)

  return records.map((record, index) => ({
    title: record.meta.title ?? '首页',
    to:
      index < records.length - 1 && typeof record.name === 'string' && !record.redirect
        ? { name: record.name }
        : undefined,
  }))
}
