/**
 * The settings every end-to-end test runs with. Jest loads this before each test file
 * (`setupFiles`) and global-setup imports it too, so the app never reads a developer's own .env.
 * The test database is the one from docker-compose.yml (host port 5434).
 */
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL ??=
  'postgres://fotompel:fotompel@localhost:5434/fotompel_test';
// Tests send far more requests per minute than a person would. The rate limit has its own test.
process.env.THROTTLE_LIMIT ??= '100000';
// Uploaded files go to a folder of their own under the system's temp directory, never to the
// `backend/storage` a developer's own run uses. Tests empty it (`resetStorage`).
process.env.STORAGE_DIR ??= join(tmpdir(), 'fotompel-test-storage');
// Not a secret: it only signs tokens that live and die inside one test run.
process.env.JWT_SECRET ??=
  'e2e-only-secret-0123456789-abcdefghijklmnopqrstuvwxyz';

export {};
