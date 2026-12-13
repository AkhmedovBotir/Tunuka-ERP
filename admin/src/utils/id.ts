export function createClientRequestId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID()
  }
  return `cr_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`
}