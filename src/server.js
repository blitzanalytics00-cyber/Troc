import { createServer } from 'node:http';
import { createHandler } from './http/app.js';
import { createMemoryRepository } from './repositories/memory-repository.js';
import { createAuthService } from './security/auth-service.js';
import { startMaintenanceWorker } from './services/maintenance-worker.js';
import { startNotificationDeliveryWorker } from './services/notification-delivery-worker.js';
import { createHttpNotificationProvider } from './services/http-notification-provider.js';
import { createPrivatePhotoStorage } from './services/private-photo-storage.js';
import { createNeonObjectPhotoStorage } from './services/neon-object-photo-storage.js';
import { createHttpEmbeddingProvider } from './services/semantic-matching-provider.js';
import { resolvePersistenceMode } from './deployment/persistence-mode.js';

let repository;
const persistenceMode = resolvePersistenceMode(process.env);
if (persistenceMode === 'postgresql') {
  const { Pool } = await import('pg');
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 10, ssl: process.env.PGSSL === 'true' ? { rejectUnauthorized: true } : undefined });
  const core = (await import('./repositories/postgres-repository.js')).createPostgresRepository(pool);
  const auth = (await import('./repositories/postgres-auth-repository.js')).createPostgresAuthRepository(pool);
  const listings = (await import('./repositories/postgres-listing-repository.js')).createPostgresListingRepository(pool);
  const exchanges = (await import('./repositories/postgres-exchange-workflow.js')).createPostgresExchangeWorkflow(pool);
  const maintenance = (await import('./repositories/postgres-exchange-maintenance.js')).createPostgresExchangeMaintenance(pool);
  const community = (await import('./repositories/postgres-community-repository.js')).createPostgresCommunityRepository(pool);
  const messaging = (await import('./repositories/postgres-exchange-messaging.js')).createPostgresExchangeMessaging(pool);
  const notificationInbox = (await import('./repositories/postgres-notification-inbox.js')).createPostgresNotificationInbox(pool);
  const loans = (await import('./repositories/postgres-loan-workflow.js')).createPostgresLoanWorkflow(pool);
  const donations = (await import('./repositories/postgres-donation-workflow.js')).createPostgresDonationWorkflow(pool);
  const freeLoans = (await import('./repositories/postgres-free-loan-workflow.js')).createPostgresFreeLoanWorkflow(pool);
  const swapFeedback = (await import('./repositories/postgres-swap-feedback.js')).createPostgresSwapFeedbackRepository(pool);
  const favorites = (await import('./repositories/postgres-favorites-repository.js')).createPostgresFavoritesRepository(pool);
  const savedSearches = (await import('./repositories/postgres-saved-searches.js')).createPostgresSavedSearchRepository(pool);
  repository = { ...core, ...auth, ...listings, ...exchanges, ...maintenance, ...community, ...messaging, ...notificationInbox, ...loans, ...donations, ...freeLoans, ...swapFeedback, ...favorites, ...savedSearches, persistenceMode: 'postgresql', healthCheck: async () => { await pool.query('SELECT 1'); } };
  process.stdout.write('TROC persistence: PostgreSQL adapter enabled (migrations are not run automatically)\\n');
} else {
  repository = createMemoryRepository();
  repository.persistenceMode = 'memory-ephemeral';
  repository.healthCheck = async () => true;
  (await import('./repositories/memory-exchange-workflow.js')).attachMemoryExchangeWorkflow(repository);
  (await import('./repositories/memory-exchange-messaging.js')).attachMemoryExchangeMessaging(repository);
  (await import('./repositories/memory-loan-workflow.js')).attachMemoryLoanWorkflow(repository);
  (await import('./repositories/memory-free-loan-workflow.js')).attachMemoryFreeLoanWorkflow(repository);
  (await import('./repositories/memory-donation-workflow.js')).attachMemoryDonationWorkflow(repository);
  process.stdout.write('TROC persistence: development memory adapter (not for production)\\n');
}
const stopMaintenance = startMaintenanceWorker({ repository, intervalMs: Number(process.env.MAINTENANCE_INTERVAL_MS ?? 60_000), onError: () => process.stderr.write('TROC maintenance worker error\n') });
let stopNotificationDelivery = () => {};
if (process.env.NOTIFICATION_DELIVERY_URL) {
  if (!process.env.DATABASE_URL) throw new Error('NOTIFICATION_DELIVERY_REQUIRES_POSTGRESQL');
  const provider = createHttpNotificationProvider({ endpoint: process.env.NOTIFICATION_DELIVERY_URL, bearerToken: process.env.NOTIFICATION_DELIVERY_TOKEN });
  stopNotificationDelivery = startNotificationDeliveryWorker({ repository, provider, intervalMs: Number(process.env.NOTIFICATION_DELIVERY_INTERVAL_MS ?? 15_000), onError: () => process.stderr.write('TROC notification delivery worker error\n') });
} else {
  process.stdout.write('TROC notification delivery: disabled (configure NOTIFICATION_DELIVERY_URL to enable)\n');
}
process.on('SIGTERM', () => { stopNotificationDelivery(); stopMaintenance(); server.close(() => process.exit(0)); });
process.on('SIGINT', () => { stopNotificationDelivery(); stopMaintenance(); server.close(() => process.exit(0)); });
const authService = createAuthService({ repository });
const photoStorageDriver = process.env.PHOTO_STORAGE_DRIVER ?? 'local';
let photoStorage;
if (photoStorageDriver === 'neon-s3') {
  photoStorage = createNeonObjectPhotoStorage({
    // Neon injects AWS-standard S3 variables for each branch. Keep the
    // NEON_STORAGE_* aliases for explicit host configuration/backward compatibility.
    endpoint: process.env.AWS_ENDPOINT_URL_S3 ?? process.env.NEON_STORAGE_ENDPOINT,
    region: process.env.AWS_REGION ?? process.env.NEON_STORAGE_REGION,
    bucket: process.env.NEON_STORAGE_BUCKET ?? process.env.TROC_PHOTO_BUCKET ?? 'troc-photos',
    accessKeyId: process.env.AWS_ACCESS_KEY_ID ?? process.env.NEON_STORAGE_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY ?? process.env.NEON_STORAGE_SECRET_ACCESS_KEY
  });
  process.stdout.write('TROC photo storage: private Neon object storage enabled\\n');
} else if (photoStorageDriver === 'local') {
  if (persistenceMode === 'postgresql' && process.env.NODE_ENV === 'production') {
    throw new Error('PRODUCTION_REQUIRES_PERSISTENT_PHOTO_STORAGE');
  }
  photoStorage = createPrivatePhotoStorage({ rootDirectory: process.env.PHOTO_STORAGE_ROOT ?? './var/private-photos' });
  process.stdout.write('TROC photo storage: local filesystem (development only)\\n');
} else {
  throw new Error('UNSUPPORTED_PHOTO_STORAGE_DRIVER');
}
const semanticEmbedder = createHttpEmbeddingProvider({ endpoint: process.env.TROC_EMBEDDINGS_URL, apiKey: process.env.TROC_EMBEDDINGS_API_KEY, model: process.env.TROC_EMBEDDINGS_MODEL ?? 'text-embedding-3-small' });
const handler = createHandler({ repository, authService, photoStorage, semanticEmbedder });
process.stdout.write(`TROC semantic matching: ${semanticEmbedder ? 'embedding provider configured' : 'disabled (configure TROC_EMBEDDINGS_URL and TROC_EMBEDDINGS_API_KEY)'}\n`);
const server = createServer((req, res) => {
  Promise.resolve(handler(req, res)).catch(() => {
    if (!res.headersSent) { res.writeHead(500, { 'content-type': 'application/json' }); res.end('{"error":"INTERNAL_ERROR"}'); }
  });
});
const port = Number(process.env.PORT ?? 3000);
server.listen(port, '0.0.0.0', () => process.stdout.write(`TROC core listening on ${port}\\n`));
