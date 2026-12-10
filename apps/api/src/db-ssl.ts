/**
 * TLS hacia PostgreSQL. Los servicios administrados (DigitalOcean, etc.) exigen conexión cifrada.
 *
 *   DB_SSL=true     activa TLS (por defecto está apagado: BD local o red interna sin TLS).
 *   DB_SSL_CA       (opcional) certificado de la autoridad de la base, en texto PEM. Con él se verifica
 *                   el servidor; sin él se cifra la conexión pero no se verifica el certificado.
 */
export type OpcionesSslBd = { DB_SSL?: string; DB_SSL_CA?: string };

export function sslDeBaseDeDatos(env: OpcionesSslBd): false | { ca: string } | { rejectUnauthorized: false } {
  if (env.DB_SSL !== 'true') return false;
  // Si la variable no se resolvió (llega como "${db.CA_CERT}"), no es un PEM: se ignora.
  const ca = env.DB_SSL_CA?.includes('BEGIN CERTIFICATE') ? env.DB_SSL_CA : undefined;
  return ca ? { ca } : { rejectUnauthorized: false };
}
