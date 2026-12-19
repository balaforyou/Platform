import { useEffect, useState } from 'react';
import { Image as ImageIcon } from 'lucide-react';
import { Banner, Button, Card, TextField } from '../../components';
import { errorMessage } from '../../lib/errorMessage';
import { useAdminTenant } from '../../auth/AdminTenantContext';
import { useSaveTenantLogo, useTenantPaymentSettings } from './queries';
import { logoInputError } from './logoUrl';

/**
 * Step 3 — owner-only "Logo" card. An https address or a site path (e.g. /tenants/csc/logo-1.png);
 * the guest app header, the install manifest icon and the push icon all read it. Live preview
 * with a broken-image fallback; Save goes through the existing tenant PATCH.
 */
export function TenantLogoCard() {
  const { tenant } = useAdminTenant();
  const settings = useTenantPaymentSettings();
  const save = useSaveTenantLogo();
  const saved = settings.data?.logo ?? tenant?.logo ?? '';
  const [value, setValue] = useState(saved ?? '');
  const [broken, setBroken] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  useEffect(() => setValue(saved ?? ''), [saved]);
  useEffect(() => setBroken(false), [value]);

  const local = logoInputError(value);
  const trimmed = value.trim();
  const dirty = trimmed !== (saved ?? '');

  return (
    <Card as="section" style={{ padding: 'var(--av2-space-4)', display: 'grid', gap: 'var(--av2-space-3)' }}>
      <div style={{ display: 'flex', gap: 'var(--av2-space-3)' }}>
        <ImageIcon size={18} style={{ color: 'var(--av2-accent-hover)', flex: 'none', marginTop: 2 }} />
        <div>
          <h3 style={{ margin: 0, fontSize: 'var(--av2-text-base)' }}>Logo</h3>
          <p style={{ margin: 0, fontSize: 'var(--av2-text-sm)', color: 'var(--av2-muted)' }}>
            Shown in the guest app header and used as the app and notification icon. Applies to every branch.
          </p>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 'var(--av2-space-3)', alignItems: 'flex-start' }}>
        <div
          aria-label="Logo preview"
          style={{
            flex: 'none', width: 64, height: 64, borderRadius: 'var(--av2-radius-sm)', border: '1px solid var(--av2-border)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--av2-surface-alt)', overflow: 'hidden',
          }}
        >
          {trimmed && !local && !broken ? (
            <img src={trimmed} alt="Logo preview" style={{ width: '100%', height: '100%', objectFit: 'contain' }} onError={() => setBroken(true)} />
          ) : (
            <ImageIcon size={22} style={{ color: 'var(--av2-muted)' }} />
          )}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <TextField
            label="Logo address"
            hint="An https:// address or a site path such as /tenants/csc/logo-1.png. Leave empty for no logo."
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              setError(null);
              setDone(false);
            }}
            error={(dirty && local) || undefined}
          />
        </div>
      </div>
      {broken && !local && trimmed.startsWith('https://') ? (
        <Banner tone="info">This address did not load as an image. Check it before saving.</Banner>
      ) : null}
      {broken && !local && trimmed.startsWith('/') ? (
        <Banner tone="info">Site paths are served by the guest app, so the preview can be blank here. Check the guest app after saving.</Banner>
      ) : null}
      {error ? <Banner tone="error">{error}</Banner> : null}
      {done && !dirty ? <Banner tone="success">Logo saved. Reload the guest app to see it.</Banner> : null}
      <div>
        <Button
          disabled={!dirty || !!local || save.isPending}
          loading={save.isPending}
          onClick={() =>
            save.mutate(trimmed === '' ? null : trimmed, {
              onSuccess: () => setDone(true),
              onError: (e) => setError(errorMessage(e)),
            })
          }
        >
          Save logo
        </Button>
      </div>
    </Card>
  );
}
