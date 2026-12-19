import { useEffect, useState } from 'react';
import { Pencil } from 'lucide-react';
import { Banner, Button, Card, LoadingState, TextField } from '../../components';
import { errorMessage } from '../../lib/errorMessage';
import { usePools, useRenameCourt } from '../guestManagement/queries';
import type { Resource, ResourcePool } from '../guestManagement/types';
import { validateCourtName } from './courtNames';

/**
 * Step 3 — "Court names" card on Branch Settings: one row per court with an inline editable
 * name and its own Save. Owners and in-scope managers can edit (the server enforces pool scope);
 * names are display-only, so a rename never changes any booking.
 */
export function CourtNames({ branchId, canEdit }: { branchId?: string; canEdit: boolean }) {
  const pools = usePools(branchId);
  if (!branchId) return null;
  const withCourts = (pools.data ?? []).filter((p) => (p.resources ?? []).length > 0);

  return (
    <Card as="section" style={{ padding: 'var(--av2-space-4)', display: 'grid', gap: 'var(--av2-space-3)' }}>
      <div style={{ display: 'flex', gap: 'var(--av2-space-3)' }}>
        <Pencil size={18} style={{ color: 'var(--av2-accent-hover)', flex: 'none', marginTop: 2 }} />
        <div>
          <h3 style={{ margin: 0, fontSize: 'var(--av2-text-base)' }}>Court names</h3>
          <p style={{ margin: 0, fontSize: 'var(--av2-text-sm)', color: 'var(--av2-muted)' }}>
            What guests and staff see for each court. Renaming never changes existing bookings.
          </p>
        </div>
      </div>
      {pools.isLoading ? <LoadingState label="Loading courts…" /> : null}
      {pools.isError ? <Banner tone="error">{errorMessage(pools.error)}</Banner> : null}
      {!pools.isLoading && !pools.isError && withCourts.length === 0 ? (
        <p style={{ margin: 0, fontSize: 'var(--av2-text-sm)', color: 'var(--av2-muted)' }}>This branch has no named courts yet.</p>
      ) : null}
      {withCourts.map((pool) => (
        <div key={pool.id} style={{ display: 'grid', gap: 'var(--av2-space-2)' }}>
          {withCourts.length > 1 ? (
            <p style={{ margin: 0, fontSize: 'var(--av2-text-xs)', fontWeight: 700, color: 'var(--av2-muted)' }}>{pool.name}</p>
          ) : null}
          {(pool.resources ?? []).map((court) => (
            <CourtRow key={court.id} pool={pool} court={court} branchId={branchId} canEdit={canEdit} />
          ))}
        </div>
      ))}
      {!canEdit ? <Banner tone="info">You can review court names here; ask an owner or branch manager to change them.</Banner> : null}
    </Card>
  );
}

function CourtRow({ pool, court, branchId, canEdit }: { pool: ResourcePool; court: Resource; branchId: string; canEdit: boolean }) {
  const rename = useRenameCourt(branchId);
  const [value, setValue] = useState(court.name);
  const [serverError, setServerError] = useState<string | null>(null);
  useEffect(() => setValue(court.name), [court.name]);

  const siblings = pool.resources ?? [];
  const localError = validateCourtName(value, court.id, siblings);
  const dirty = value.trim() !== court.name;

  const save = () => {
    setServerError(null);
    rename.mutate(
      { poolId: pool.id, resourceId: court.id, name: value.trim() },
      { onError: (e) => setServerError(errorMessage(e)) },
    );
  };

  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 'var(--av2-space-2)' }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <TextField
          label={court.name}
          value={value}
          disabled={!canEdit}
          onChange={(e) => {
            setValue(e.target.value);
            setServerError(null);
          }}
          error={(dirty && localError) || serverError || undefined}
        />
      </div>
      {canEdit ? (
        <Button size="sm" onClick={save} disabled={!dirty || !!localError || rename.isPending} loading={rename.isPending}>
          Save
        </Button>
      ) : null}
    </div>
  );
}
