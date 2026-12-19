import { useEffect, useState, type ReactNode } from 'react';

/**
 * Step 3: the tenant's own logo, with a graceful fallback. Renders `src` as a small image; when
 * the URL is unset or the image fails to load (broken link, offline) it renders `fallback`
 * (the existing wordmark/icon) instead, so a bad logo can never leave a hole in the header.
 */
export default function TenantLogo({
  src,
  name,
  size,
  fallback = null,
  className,
}: {
  src?: string | null;
  name?: string | null;
  size: number;
  fallback?: ReactNode;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  // A new URL (e.g. the owner switched logos) gets a fresh chance to load.
  useEffect(() => setFailed(false), [src]);
  if (!src || failed) return <>{fallback}</>;
  return (
    <img
      src={src}
      alt={name ? `${name} logo` : 'Logo'}
      width={size}
      height={size}
      className={className}
      style={{ width: size, height: size, objectFit: 'contain', borderRadius: 6, flex: 'none' }}
      onError={() => setFailed(true)}
      data-testid="tenant-logo"
    />
  );
}
