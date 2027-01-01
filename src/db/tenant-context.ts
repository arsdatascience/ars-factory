import { AsyncLocalStorage } from "node:async_hooks";

export interface RequestDbScope {
  userId?: number | null;
  tenantId: string | null;
  systemScopes: string[];
  enforceRls?: boolean;
}

const tenantScopeStorage = new AsyncLocalStorage<RequestDbScope>();

export function runWithTenantScope<T>(scope: RequestDbScope, fn: () => T): T {
  return tenantScopeStorage.run(scope, fn);
}

export function getTenantScope(): RequestDbScope | undefined {
  return tenantScopeStorage.getStore();
}
