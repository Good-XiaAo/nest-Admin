<script setup lang="ts">
import { House, Setting, User } from '@element-plus/icons-vue'
import type { MenuItem } from '@/router/navigation'

const icons = { home: House, system: Setting, user: User }

defineProps<{ items: MenuItem[]; active: string }>()
</script>

<template>
  <template v-for="item in items" :key="item.key">
    <el-sub-menu v-if="item.kind === 'group'" :index="item.key" :aria-label="item.title">
      <template #title>
        <el-icon><component :is="icons[item.icon]" /></el-icon>
        <span class="admin-menu-label">{{ item.title }}</span>
      </template>
      <AdminMenuItems :items="item.children" :active="active" />
    </el-sub-menu>
    <el-menu-item
      v-else
      :index="item.name"
      :route="{ name: item.name }"
      :aria-label="item.title"
      :aria-current="item.name === active ? 'page' : undefined"
    >
      <el-icon><component :is="icons[item.icon]" /></el-icon>
      <template #title
        ><span class="admin-menu-label">{{ item.title }}</span></template
      >
    </el-menu-item>
  </template>
</template>
