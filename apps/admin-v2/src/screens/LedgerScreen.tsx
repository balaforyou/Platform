import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Lock } from 'lucide-react';
import { Badge, Banner, Button, LoadingState, Modal, Select, Table, Tabs, TextField, type BadgeTone, type Column } from '../components';
import { friendlyError } from '../lib/errorMessage';
import { useGuestLedger, usePools, useRecordPayment } from './guestManagement/queries';
import { newIdempotencyKey } from './guestManagement/reservationHelpers';
import { useBranchDate } from './shell/BranchDateContext';
import { safeTimeZone } from './guestManagement/reservationHelpers';
import type { GuestLedgerRow, LedgerMethod } from './guestManagement/types';

const TABS = [
  { key: 'guest', label: 'Guest' },
  { key: 'members', label: 'Members' },
  { key: 'students', label: 'Students' },
];

const TEASERS: Record<string, { title: string; description: string }> = {
  members: {
    title: 'Member Ledger — launching with the Membership module',
    description: 'Dues by member and period, once term-based membership billing ships.',
  },
  students: {
    title: 'Student Ledger — coming with the Students module',
    description: 'Course fees and attendance-linked billing, once that module is scoped.',
  },
};

const METHOD_LABEL: Record<LedgerMethod, string> = { cash: 'Cash', upi: 'UPI', link: 'Link', other: 'Other' };
// Cash green / Link blue matches the mockup; UPI gets the third, distinct-but-neutral slot
// (Bala's call, 10 Sep 2026 — "a reasonable third style is your call").
const METHOD_TONE: Record<LedgerMethod, BadgeTone> = { cash: 'success', upi: 'neutral', link: 'info', other: 'neutral' };

export function statusBadge(status: string, releaseReason?: string | null): { tone: BadgeTone; label: string } {
  // Display only: an unpaid hold the expiry job released reads "Hold expired"; the stored status
  // stays RELEASED_NO_SHOW (no enum change).
  if (status === 'RELEASED_NO_SHOW' && releaseReason === 'HOLD_EXPIRED') {
    return { tone: 'neutral', label: 'Hold expired' };
  }
  switch (status) {
    case 'CONFIRMED':
      return { tone: 'success', label: 'Confirmed' };
    case 'CHECKED_IN':
      return { tone: 'success', label: 'Checked in' };
    case 'HELD':
      return { tone: 'warning', label: 'Pending' };
    case 'CANCELLED':
      return { tone: 'danger', label: 'Cancelled' };
    case 'RELEASED_NO_SHOW':
      return { tone: 'neutral', label: 'Released' };
    default:
      return { tone: 'neutral', label: status.charAt(0) + status.slice(1).toLowerCase().replace(/_/g, ' ') };
  }
}

function formatDateTime(iso: string, timezone: string | undefined): string {
  // "27 Sep, 6:00 PM" — day-first, matching the approved mockup's own copy.
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: safeTimeZone(timezone),
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const month = get('month').replace(/\.$/, '').slice(0, 3);
  return `${get('day')} ${month}, ${get('hour')}:${get('minute')} ${get('dayPeriod').toUpperCase()}`;
}

/** "12 min left" / "Overdue" for a HELD booking's pay-at-venue deadline (Step 2). */
export function deadlineLabel(heldUntil: string | null | undefined, now: number = Date.now()): { label: string; overdue: boolean } {
  if (!heldUntil) return { label: '—', overdue: false };
  const ms = new Date(heldUntil).getTime() - now;
  if (Number.isNaN(ms)) return { label: '—', overdue: false };
  if (ms <= 0) return { label: 'Overdue', overdue: true };
  const mins = Math.ceil(ms / 60000);
  if (mins < 60) return { label: `${mins} min left`, overdue: false };
  const hours = Math.floor(mins / 60);
  return { label: hours < 24 ? `${hours} h ${mins % 60} min left` : `${Math.floor(hours / 24)} d left`, overdue: false };
}

function RecordPaymentDialog({ row, poolId, onClose }: { row: GuestLedgerRow | null; poolId: string; onClose: () => void }) {
  const record = useRecordPayment(poolId);
  const [method, setMethod] = useState<'cash' | 'upi_qr'>('cash');
  const [txn, setTxn] = useState('');
  const [key, setKey] = useState(() => newIdempotencyKey());
  useEffect(() => {
    // A fresh attempt per opened row (and per method change) gets a fresh key.
    setMethod('cash');
    setTxn('');
    setKey(newIdempotencyKey());
    record.reset();
  }, [row?.bookingId]);

  const amount = row?.price != null ? Number(row.price) : null;
  const needsTxn = method === 'upi_qr' && txn.trim().length === 0;
  return (
    <Modal
      open={!!row}
      onOpenChange={(o) => !o && onClose()}
      title="Record payment"
      footer={
        <div style={{ display: 'flex', gap: 'var(--av2-space-2)', justifyContent: 'flex-end' }}>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button
            loading={record.isPending}
            disabled={!row || needsTxn}
            onClick={() =>
              row &&
              record.mutate(
                { bookingId: row.bookingId, paymentMethod: method, upiTransactionId: method === 'upi_qr' ? txn.trim() : undefined, idempotencyKey: key },
                { onSuccess: onClose },
              )
            }
          >
            {amount != null ? `Record ₹${amount.toLocaleString('en-IN')} and confirm` : 'Record and confirm'}
          </Button>
        </div>
      }
    >
      <div style={{ display: 'grid', gap: 'var(--av2-space-3)' }}>
        <p style={{ margin: 0, fontSize: 'var(--av2-text-sm)', color: 'var(--av2-muted)' }}>
          {row?.guest?.name || row?.guest?.phone || 'Guest'} — the full amount, received at the venue. The booking is confirmed once it is recorded.
        </p>
        <Select label="Method" value={method} onChange={(e) => setMethod(e.target.value as 'cash' | 'upi_qr')}>
          <option value="cash">Cash</option>
          <option value="upi_qr">UPI</option>
        </Select>
        {method === 'upi_qr' && (
          <TextField label="UPI transaction ID" value={txn} onChange={(e) => setTxn(e.target.value)} hint="Each transaction ID can be used once." />
        )}
        {record.error ? <Banner tone="error">{friendlyError(record.error, "Couldn’t record the payment.")}</Banner> : null}
      </div>
    </Modal>
  );
}

/**
 * F-229 Step 6 — `/ledger`, rebuilt from the "Subscription Ledger" stub to the approved
 * `Ledger_v2.dc.html`: a `Tabs` screen whose **Guest** tab is real (backed by
 * `GET /resource-pools/:id/guest-ledger`, Step 4) and whose **Members** / **Students** tabs are
 * honest greyed placeholders — never fake data (Bala's demo-value call, 10 Sep 2026).
 */
export function LedgerScreen() {
  const navigate = useNavigate();
  // S1: the branch comes from the shell's global context (the switcher in the context bar).
  const { branchId, branch, error: branchesError } = useBranchDate();
  const [tab, setTab] = useState('guest');
  const tz = branch?.timezone;

  const pools = usePools(branchId);
  const branchPools = pools.data ?? [];
  const [poolId, setPoolId] = useState('');
  useEffect(() => {
    if (branchPools.length && !branchPools.some((p) => p.id === poolId)) setPoolId(branchPools[0].id);
  }, [branchPools, poolId]);

  const ledger = useGuestLedger(tab === 'guest' ? poolId : undefined);
  const [awaitingOnly, setAwaitingOnly] = useState(false);
  const [payRow, setPayRow] = useState<GuestLedgerRow | null>(null);
  const allRows = ledger.data ?? [];
  const awaitingRows = allRows
    .filter((r) => r.status === 'HELD')
    .sort((a, b) => new Date(a.heldUntil ?? 0).getTime() - new Date(b.heldUntil ?? 0).getTime());
  const rows = awaitingOnly ? awaitingRows : allRows;

  const columns: Column<GuestLedgerRow>[] = [
    { key: 'date', header: 'Date', render: (r) => <span style={{ whiteSpace: 'nowrap' }}>{formatDateTime(r.date, tz)}</span> },
    { key: 'guest', header: 'Guest', render: (r) => r.guest?.name || r.guest?.phone || '—' },
    { key: 'court', header: 'Court', render: (r) => r.court || '—' },
    {
      key: 'amount',
      header: 'Amount',
      align: 'right',
      render: (r) => {
        const rupees = r.payment ? r.payment.amountPaise / 100 : r.price != null ? Number(r.price) : null;
        return rupees != null ? `₹${rupees.toLocaleString('en-IN')}` : '—';
      },
    },
    {
      key: 'method',
      header: 'Method',
      render: (r) => {
        const m = r.payment?.method;
        if (!m) return <Badge tone="neutral">Unpaid</Badge>;
        return <Badge tone={METHOD_TONE[m] ?? 'neutral'}>{METHOD_LABEL[m] ?? String(m)}</Badge>;
      },
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => {
        const s = statusBadge(r.status, r.releaseReason);
        return <Badge tone={s.tone}>{s.label}</Badge>;
      },
    },
    ...(awaitingOnly
      ? ([
          {
            key: 'deadline',
            header: 'Pay by',
            render: (r) => {
              const d = deadlineLabel(r.heldUntil);
              return (
                <span style={{ whiteSpace: 'nowrap' }}>
                  <Badge tone={d.overdue ? 'danger' : 'warning'}>{d.label}</Badge>
                  {r.heldUntil ? <span style={{ marginLeft: 6, color: 'var(--av2-muted)', fontSize: 'var(--av2-text-sm)' }}>{formatDateTime(r.heldUntil, tz)}</span> : null}
                </span>
              );
            },
          },
          {
            key: 'action',
            header: '',
            render: (r) => (
              <Button variant="secondary" onClick={() => setPayRow(r)}>
                Record payment
              </Button>
            ),
          },
        ] as Column<GuestLedgerRow>[])
      : []),
  ];

  return (
    <div style={{ display: 'grid', gap: 'var(--av2-space-6)', maxWidth: 880, minWidth: 0 }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 'var(--av2-space-2)' }}>
        <button
          type="button"
          aria-label="Back to Apps"
          onClick={() => navigate('/apps')}
          style={{ flex: 'none', marginTop: 2, display: 'inline-flex', border: 'none', background: 'none', cursor: 'pointer', color: 'var(--av2-muted)' }}
        >
          <ArrowLeft size={20} />
        </button>
        <div>
          <h2 style={{ margin: '0 0 var(--av2-space-1)', fontSize: 'var(--av2-text-lg)' }}>Ledger</h2>
          <p style={{ margin: 0, fontSize: 'var(--av2-text-sm)', color: 'var(--av2-muted)' }}>
            Payments collected, by who they’re for.
          </p>
        </div>
      </div>

      <div style={{ display: 'grid', gap: 'var(--av2-space-3)', maxWidth: 320, minWidth: 0 }}>
        {branchPools.length > 1 && (
          <Select label="Court pool" value={poolId} onChange={(e) => setPoolId(e.target.value)}>
            {branchPools.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        )}
        {branchesError ? <Banner tone="error">{friendlyError(branchesError, "Couldn’t load branches.")}</Banner> : null}
      </div>

      <div style={{ display: 'grid', gap: 'var(--av2-space-4)', minWidth: 0 }}>
        <Tabs items={TABS} activeKey={tab} onChange={setTab} />
        {tab === 'guest' && poolId ? (
          <div role="group" aria-label="Ledger view" style={{ display: 'flex', gap: 'var(--av2-space-2)' }}>
            <Button variant={awaitingOnly ? 'secondary' : 'primary'} aria-pressed={!awaitingOnly} onClick={() => setAwaitingOnly(false)}>
              All
            </Button>
            <Button variant={awaitingOnly ? 'primary' : 'secondary'} aria-pressed={awaitingOnly} onClick={() => setAwaitingOnly(true)}>
              {`Awaiting payment${awaitingRows.length ? ` (${awaitingRows.length})` : ''}`}
            </Button>
          </div>
        ) : null}

        {tab === 'guest' ? (
          branchId && !pools.isLoading && branchPools.length === 0 ? (
            <Banner tone="info">This branch has no court pool configured yet.</Banner>
          ) : !poolId || pools.isLoading || ledger.isLoading || ledger.isPending ? (
            <LoadingState label="Loading ledger…" />
          ) : ledger.error ? (
            <Banner tone="error">{friendlyError(ledger.error, "Couldn’t load the ledger.")}</Banner>
          ) : (
            <div
              style={{
                background: 'var(--av2-surface)',
                border: '1px solid var(--av2-border)',
                borderRadius: 'var(--av2-radius)',
                boxShadow: 'var(--av2-shadow)',
                overflow: 'hidden',
              }}
            >
              <Table
                columns={columns}
                rows={rows}
                rowKey={(r) => r.bookingId}
                emptyState={
                  <div style={{ padding: 'var(--av2-space-8)', textAlign: 'center', color: 'var(--av2-muted)', fontSize: 'var(--av2-text-sm)' }}>
                    {awaitingOnly ? 'No bookings are waiting for payment.' : 'No guest payments recorded for this pool yet.'}
                  </div>
                }
              />
            </div>
          )
        ) : (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              textAlign: 'center',
              gap: 'var(--av2-space-2)',
              padding: 'var(--av2-space-10) var(--av2-space-6)',
              border: '1px dashed var(--av2-border)',
              borderRadius: 'var(--av2-radius)',
              background: 'var(--av2-surface-alt)',
              color: 'var(--av2-muted)',
            }}
          >
            <Lock size={20} />
            <span style={{ fontSize: 'var(--av2-text-base)', fontWeight: 600, color: 'var(--av2-text)' }}>
              {TEASERS[tab]?.title}
            </span>
            <span style={{ fontSize: 'var(--av2-text-sm)', maxWidth: 320, lineHeight: 'var(--av2-leading-normal)' }}>
              {TEASERS[tab]?.description}
            </span>
          </div>
        )}
      </div>
      <RecordPaymentDialog row={payRow} poolId={poolId} onClose={() => setPayRow(null)} />
    </div>
  );
}
