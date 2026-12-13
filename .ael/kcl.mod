[package]
name = "videoq"
edition = "v0.13.3"
version = "0.1.0"

[dependencies]
ael = { path = ".gen/ael" }
packs = { path = ".gen/packs" }

[ael]
ignore = ["apps/api/eslint.config.mjs", "apps/api/src/integrations/generated/**", "apps/api/vitest.config.ts", "apps/api/worker-configuration.d.ts", "apps/demo-video/eslint.config.mjs", "apps/web/.storybook/fixtures/**", "apps/web/.storybook/vite.config.ts", "apps/web/eslint.config.js", "apps/web/src/env.d.ts", "apps/web/vite.config.ts", "apps/web/vitest.config.ts", "apps/web/worker/env.d.ts", "packages/domain/eslint.config.mjs", "packages/trpc/eslint.config.mjs"]
