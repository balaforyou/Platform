import { branchScopes } from '../../lib/claims';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAdminApi } from '../../lib/useAdminApi';
import { useAdminAuth } from '../../auth/AdminAuthContext';
import { useAdminTenant } from '../../auth/AdminTenantContext';
import type { BranchSettingsInput } from './schema';

export interface Branch {
  id: string;
  name: string;
  status: string;
  address?: string | null;
  photos?: string[];
  workingDays?: string[];
  workingHoursStart?: string | null;
  workingHoursEnd?: string | null;
}

/** owner sees every branch; branch_manager:<id> sees only the branches its roles scope it to. */

const branchesKey = (tenantId?: string) => ['branch-settings', 'branches', tenantId] as const;

export function useBranchList() {
  const api = useAdminApi();
  const { tenant } = useAdminTenant();
  const { user } = useAdminAuth();
  const scopes = branchScopes(user?.roles || []);
  return useQuery({
    queryKey: branchesKey(tenant?.id),
    enabled: !!tenant?.id,
    queryFn: async () => {
      const branches = await api.get<Branch[]>(`/tenant/tenants/${tenant?.id}/branches?includeDraft=true`);
      const scoped = user?.roles?.includes('owner') ? branches : branches.filter((b) => scopes.includes(b.id));
      // Stable order — the endpoint has no orderBy, so data[0] (the default selection) would
      // otherwise wobble between loads.
      return [...scoped].sort((a, b) => a.name.localeCompare(b.name));
    },
  });
}

/** PATCH /tenant/branches/:id — the same mutation the discarded ConfigurationPanel used. */
export function useSaveBranchSettings(branchId: string) {
  const api = useAdminApi();
  const qc = useQueryClient();
  const { tenant } = useAdminTenant();
  return useMutation({
    mutationFn: (input: BranchSettingsInput) => api.patch<Branch>(`/tenant/branches/${branchId}`, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: branchesKey(tenant?.id) }),
  });
}

/** Demo pivot Step 1: tenant-wide payment mode and hold policy (`GET/PATCH /tenant/tenants/:id`). */
export interface TenantPaymentSettings {
  id: string;
  paymentMode?: 'OFFLINE' | 'ONLINE';
  holdPolicy?: 'MINUTES_30' | 'UNTIL_SLOT_START';
  logo?: string | null;
}

const paymentSettingsKey = (tenantId?: string) => ['branch-settings', 'payment', tenantId] as const;

export function useTenantPaymentSettings() {
  const api = useAdminApi();
  const { tenant } = useAdminTenant();
  return useQuery({
    queryKey: paymentSettingsKey(tenant?.id),
    enabled: !!tenant?.id,
    queryFn: () => api.get<TenantPaymentSettings>(`/tenant/tenants/${tenant?.id}`),
  });
}

export function useSaveHoldPolicy() {
  const api = useAdminApi();
  const qc = useQueryClient();
  const { tenant } = useAdminTenant();
  return useMutation({
    mutationFn: (holdPolicy: 'MINUTES_30' | 'UNTIL_SLOT_START') =>
      api.patch<TenantPaymentSettings>(`/tenant/tenants/${tenant?.id}`, { holdPolicy }),
    onSuccess: () => qc.invalidateQueries({ queryKey: paymentSettingsKey(tenant?.id) }),
  });
}

/** Step 3: save the tenant's logo address (`PATCH /tenant/tenants/:id`, owner-only). Empty clears it. */
export function useSaveTenantLogo() {
  const api = useAdminApi();
  const qc = useQueryClient();
  const { tenant } = useAdminTenant();
  return useMutation({
    mutationFn: (logo: string | null) => api.patch<TenantPaymentSettings>(`/tenant/tenants/${tenant?.id}`, { logo }),
    onSuccess: () => qc.invalidateQueries({ queryKey: paymentSettingsKey(tenant?.id) }),
  });
}
