import { beforeEach } from "vitest";
import {
  createMemoryRateLimitBackend,
  setRateLimitBackendForTests,
} from "../src/lib/rate-limit";

/** メモリ・レート制限カウンタをテスト間で隔離する。 */
beforeEach(() => {
  setRateLimitBackendForTests(createMemoryRateLimitBackend());
});

// Fixture hosts such as moodle.example do not resolve; treat them as public in tests.
import { setDestinationResolverForTests } from "../src/shared/public-https-url";
setDestinationResolverForTests(async () => ["93.184.216.34"]);
