type StorageKind = 'local' | 'session'

export const readStorage = (kind: StorageKind, key: string): string | null => {
  try {
    return window[`${kind}Storage`].getItem(key)
  } catch {
    return null
  }
}

export const writeStorage = (kind: StorageKind, key: string, value: string | null) => {
  try {
    const storage = window[`${kind}Storage`]
    if (value === null) storage.removeItem(key)
    else storage.setItem(key, value)
  } catch {
    // 浏览器禁用存储时，当前页面仍可使用内存中的登录状态。
  }
}
