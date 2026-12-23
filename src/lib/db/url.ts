/** Migrations need a direct connection; on Neon that is the pooled host without "-pooler". */
export function migrationDatabaseUrl(url: string): string {
  const u = new URL(url.trim());
  if (u.hostname.endsWith(".neon.tech")) u.hostname = u.hostname.replace("-pooler.", ".");
  return u.toString();
}
