import { workspaceConfig } from '../../eslint.shared.mjs'

const featureFolders = [
  'account', 'admin', 'billing', 'chat', 'classroom', 'course-history', 'course-memberships', 'course-reports',
  'courses', 'evidence', 'health', 'lms', 'lti', 'maintenance', 'material-management', 'mcp', 'media',
  'membership', 'qa', 'tags', 'tasks', 'teaching', 'videos', 'worker-internal',
]
const featureDependencies = {
  classroom: ['lti', 'media'],
  lms: ['lti'],
  lti: ['chat', 'course-reports', 'maintenance', 'material-management'],
  maintenance: ['tasks'],
}

const databaseImports = [
  'drizzle-orm', 'drizzle-orm/**', '@better-auth/drizzle-adapter', '@better-auth/drizzle-adapter/**', 'pg', 'pg/**', '@neondatabase/**',
  '@videoq-jp/langchainjs-cloudflare', '@videoq-jp/langchainjs-cloudflare/**', '@cloudflare/**',
  '@videoq-jp/langchainjs-postgres', '@videoq-jp/langchainjs-postgres/**', 'pgvector', 'pgvector/**',
  '**/db/**', '**/persistence/d1/**', '**/persistence/postgres/**',
]
// The pure shared upload module has no router, schema or platform dependencies.
const pureImports = [
  '../../domain/*/*', '../../../../domain/*/*', '../../../../application/*', './contracts', './batches',
  '../../persistence/contracts/*', '../../application/*',
  '../media/learning-playback-service', './resource-service', './authorization-service', './playback-context', './transcript', './launch-service', './generation-ports', './management-ports', './materials-sync-ports',
  './catalog', './ports', './core', './policy', './errors', './upload-reconcile-service', '../tasks/service', './native-learning', './lms-authority', './lti-registration', './external-task-repository', './creation-idempotency', './video-read-repository', './lti-subject',
  '../../features/billing/catalog', '../persistence/contracts/chat-repository', '../persistence/contracts/scene-search',
  '@videoq/domain/*',
]
const pureImportRestriction = `^(?!(?:${pureImports.map(path => path.split('*').map(part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[^/]+')).join('|')})$)`

const databaseImportMessage = 'Shared business code must use persistence contracts and factories; database SDKs, schemas and adapters belong to persistence implementations.'

export default [
  ...workspaceConfig({ react: false, tsconfigRootDir: import.meta.dirname }),
  {
    files: ['src/tools/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [{
          group: ['langchain', 'langchain/**', '@langchain/*', '@langchain/**', '@videoq-jp/langchainjs-cloudflare', '@videoq-jp/langchainjs-cloudflare/**', '**/rag', '**/rag-*', '**/chat/conversation', '**/chat/conversation-*'],
          message: 'Tool definitions must remain independent of agent frameworks and answer state. Adapt them on the consumer side.',
        }],
      }],
    },
  },
  {
    files: [
      'src/domain/**/*.ts', 'src/features/**/*.ts', 'src/repositories/**/*.ts', 'src/persistence/contracts/**/*.ts',
      'src/lib/**/*.ts', 'src/middleware/**/*.ts', 'src/shared/**/*.ts', 'src/trpc/**/*.ts',
    ],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [{ group: databaseImports, message: databaseImportMessage }],
      }],
      'no-restricted-syntax': ['error', {
        selector: 'ImportExpression[source.value=/^(drizzle-orm($|\\/)|@better-auth\\/drizzle-adapter($|\\/)|pg($|\\/)|@neondatabase\\/|@videoq-jp\\/langchainjs-cloudflare($|\\/)|@videoq-jp\\/langchainjs-postgres($|\\/)|pgvector($|\\/)|@cloudflare\\/)|\\/(db|persistence\\/(d1|postgres))\\//]',
        message: databaseImportMessage,
      }],
    },
  },
  {
    // Only model adapters may use model exports from the combined integration.
    // Its D1/Vectorize exports remain behind the persistence boundary.
    files: ['src/lib/{cloudflare-chat-model,chat-model,embeddings,visual-inspection}.ts'],
    rules: {
      'no-restricted-imports': ['error', {
        paths: [{ name: '@videoq-jp/langchainjs-cloudflare', allowImportNames: [
          'ChatCloudflareWorkersAI', 'ChatCloudflareWorkersAICallOptions', 'ChatCloudflareWorkersAIParams',
          'CloudflareAPIError', 'CloudflareWorkersAIEmbeddings',
        ], message: databaseImportMessage }],
        patterns: [{ group: databaseImports.filter(name => name !== '@videoq-jp/langchainjs-cloudflare'), message: databaseImportMessage }],
      }],
    },
  },
  {
    files: [
      'src/application/**/*.ts', 'src/features/*/use-cases/**/*.ts', 'src/features/account/service.ts', 'src/application/answer-cost-ledger-state.ts', 'src/features/chat/evidence-registry.ts', 'src/features/material-management/service.ts', 'src/features/course-reports/service.ts', 'src/features/lti/operation-policy.ts',
      'src/features/worker-internal/{transcription,reindex}-service.ts',
      'src/features/course-memberships/{core,ports}.ts', 'src/persistence/contracts/invitation-{create,read,write}-repository.ts', 'src/features/course-memberships/delivery-service.ts', 'src/persistence/contracts/invitation-delivery-repository.ts', 'src/features/evidence/*-service.ts', 'src/features/classroom/{authorization,workflow}-service.ts', 'src/features/lti/session-service.ts', 'src/features/chat/execution-service.ts', 'src/features/lms/privacy-authorization-service.ts', 'src/features/lms/materials-sync-{service,ports}.ts', 'src/application/native-session-policy.ts', 'src/application/course-report-policy.ts', 'src/features/course-history/service.ts', 'src/application/course-history-policy.ts', 'src/application/course-tags-policy.ts', 'src/application/material-management-policy.ts', 'src/features/maintenance/{service,policy,ports,upload-reconcile-service,audit-retention-service,idempotency-retention-service,visual-object-service,scene-index-service,youtube-description-refresh-service}.ts', 'src/features/tasks/{service,ports}.ts', 'src/persistence/contracts/external-task-repository.ts', 'src/features/lti/registration-service.ts', 'src/persistence/contracts/lti-registration-repository.ts', 'src/features/lti/course-access-service.ts', 'src/persistence/contracts/linked-learning-repository.ts', 'src/features/lti/launch-service.ts', 'src/features/lti/learning-service.ts', 'src/features/lti/credential-service.ts', 'src/persistence/contracts/credential-repository.ts', 'src/features/media/core.ts', 'src/features/tags/core.ts', 'src/features/admin/core.ts', 'src/features/lms/native-learning-service.ts', 'src/persistence/contracts/native-session-repository.ts',
      'src/features/media/learning-playback-service.ts', 'src/features/lms/materials-snapshot-policy.ts', 'src/features/lms/installation-service.ts', 'src/features/lms/native-teacher-service.ts', 'src/features/lms/resource-service.ts', 'src/features/lms/pairing-service.ts', 'src/persistence/contracts/moodle-pairing-repository.ts',
      'src/features/qa/core.ts', 'src/features/teaching/core.ts', 'src/features/lms/upload-service.ts',
      'src/features/chat/{citation-policy,answer-content-service}.ts', 'src/features/chat/generation-{service,ports}.ts',
      'src/features/videos/management-{service,ports}.ts',
      'src/features/membership/core.ts', 'src/features/billing/account-deletion-service.ts',
      'src/features/videos/upload-service.ts', 'src/features/courses/service.ts',
      'src/features/chat/service.ts', 'src/features/chat/conversation-service.ts',
      'src/features/billing/service.ts', 'src/features/billing/ports.ts', 'src/features/billing/catalog.ts',
      'src/persistence/contracts/{media-repository,tag-repository,ai-quota,membership-repository,qa-repository,billing-repository,course-repository,conversation-read,chat-repository,lti-subject,creation-idempotency,video-read-repository,video-upload-repository,video-mutation-repository,multipart-upload-repository}.ts',
      'src/lib/srt.ts', 'src/lib/transcript-quality.ts', 'src/features/lti/transcript.ts', 'src/features/lti/playback-context.ts',
      'src/lib/share-slug.ts',
    ],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [{ regex: pureImportRestriction,
          message: 'Application workflows and their contracts may depend only on pure contracts, policies and helpers; compose runtime adapters in integrations.' }],
      }],
      'no-restricted-syntax': ['error',
        { selector: 'NewExpression[callee.name="Date"][arguments.length=0]', message: 'Supply operation time or inject a clock from the runtime adapter.' },
        { selector: 'CallExpression[callee.object.name="Date"][callee.property.name="now"]', message: 'Inject a clock from the runtime adapter.' },
        { selector: 'ImportExpression', message: 'Inject capabilities instead of loading implementations in a use case.' },
        { selector: 'TSImportType', message: 'Use explicit contract imports so the dependency boundary is checked.' },
        { selector: 'TSImportEqualsDeclaration', message: 'Use explicit contract imports so the dependency boundary is checked.' },
        { selector: 'CallExpression[callee.name="require"]', message: 'Inject implementations instead of requiring them in application code.' },
      ],
    },
  },
  {
    files: ['src/features/qa/service.ts', 'src/persistence/contracts/qa-repository.ts'],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [{ regex: '^(?!(?:\\./core|\\.\\./\\.\\./persistence/contracts/qa-repository|\\.\\./\\.\\./application/lti-session-proof)$)',
          message: 'Q&A contracts and use cases must not depend on transport, runtime configuration or persistence implementations.' }],
      }],
      'no-restricted-syntax': ['error',
        { selector: 'ImportExpression', message: 'Inject implementations outside Q&A contracts and use cases.' },
        { selector: 'TSImportType', message: 'Use explicit contract imports so the dependency boundary is checked.' },
      ],
    },
  },
  {
    files: ['src/application/**/*.ts', 'src/persistence/contracts/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [{
        regex: '^(?!(?:\\./[^/]+|\\.\\./\\.\\./application/[^/]+|(?:\\.\\./){1,2}domain/[^/]+/[^/]+|@videoq/domain/[^/]+)$)',
        message: 'Application models and persistence ports must depend only on application models, other ports and shared domain policies.',
      }] }],
      'no-restricted-syntax': ['error',
        { selector: 'NewExpression[callee.name="Date"][arguments.length=0]', message: 'Supply operation time or inject a clock from the runtime adapter.' },
        { selector: 'CallExpression[callee.object.name="Date"][callee.property.name="now"]', message: 'Inject a clock from the runtime adapter.' },
        { selector: 'ImportExpression', message: 'Application models and ports cannot load runtime implementations.' },
        { selector: 'TSImportType', message: 'Use explicit application contract imports.' },
        { selector: 'TSImportEqualsDeclaration', message: 'Use explicit application contract imports.' },
        { selector: 'CallExpression[callee.name="require"]', message: 'Application models and ports cannot load runtime implementations.' },
      ],
    },
  },

  {
    files: ['src/domain/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [{
        regex: '^(?!(?:\\./[^/]+|\\.\\./[^/]+/[^/]+|@videoq/domain/[^/]+)$)',
        message: 'Domain rules depend only on their own context, explicitly published domain policies and the shared kernel.',
      }] }],
      'no-restricted-syntax': ['error',
        { selector: 'NewExpression[callee.name="Date"][arguments.length=0]', message: 'Domain decisions require explicit operation time.' },
        { selector: 'CallExpression[callee.object.name="Date"][callee.property.name="now"]', message: 'Domain decisions require explicit operation time.' },
        { selector: 'ImportExpression', message: 'Domain rules cannot load adapters.' },
        { selector: 'TSImportType', message: 'Use explicit domain imports.' },
        { selector: 'CallExpression[callee.name="require"]', message: 'Domain rules cannot load adapters.' },
      ],
    },
  },

  {
    // Persistence implementations, shared code and lib sit below features: features depend on them,
    // never the reverse. The typescript-eslint copy of the rule is used so these options do not
    // replace the no-restricted-imports blocks above for the same files.
    files: ['src/persistence/**/*.ts', 'src/shared/**/*.ts', 'src/lib/**/*.ts'],
    rules: {
      '@typescript-eslint/no-restricted-imports': ['error', {
        patterns: [{
          group: ['**/features', '**/features/**'],
          message: 'Persistence, shared and lib must not depend on features. Move the shared helper, schema or policy to shared, lib or application, and let integrations compose features.',
        }],
      }],
    },
  },

  {
    // Repository facades and integrations sit above persistence, so persistence must not import them.
    // This block replaces the options above for persistence files, so it repeats the features ban.
    files: ['src/persistence/**/*.ts'],
    rules: {
      '@typescript-eslint/no-restricted-imports': ['error', {
        patterns: [{
          group: ['**/features', '**/features/**'],
          message: 'Persistence, shared and lib must not depend on features. Move the shared helper, schema or policy to shared, lib or application, and let integrations compose features.',
        }, {
          group: ['**/repositories', '**/repositories/**'],
          message: 'Persistence must not import repository facades; they pass through to persistence. Put the shared helper in persistence (as persistence/video-mapping.ts does) and let the facade re-export it.',
        }, {
          group: ['**/integrations', '**/integrations/**'],
          message: 'Persistence must not import integrations; they sit above persistence. Put the storage helper in lib (as lib/media.ts does) and let integrations re-export it.',
        }],
      }],
    },
  },

  {
    // Repository facades, bindings types, middleware and runtime hosts do not import feature code.
    // They reach features through integrations. tRPC handlers and agent tools may call feature
    // services as interface adapters, and app.ts and integrations compose them.
    files: [
      'src/repositories/**/*.ts', 'src/types/**/*.ts', 'src/middleware/**/*.ts',
      'src/runtime/**/*.ts', 'src/durable-objects/**/*.ts', 'src/workflows/**/*.ts',
    ],
    rules: {
      '@typescript-eslint/no-restricted-imports': ['error', {
        patterns: [{
          group: ['**/features', '**/features/**'],
          message: 'Repository facades, bindings types, middleware and runtime hosts must not import feature code. Compose the feature in integrations and call it from there, or move the shared type or constant to application, lib or shared.',
        }],
      }],
    },
  },

  // Feature folders are separate components. A feature may import another feature only where the
  // edge is listed here; the same graph is declared in .ael/api.k (features_depend_one_way).
  ...featureFolders.map(feature => ({
    files: [`src/features/${feature}/**/*.ts`],
    rules: {
      '@typescript-eslint/no-restricted-imports': ['error', {
        patterns: [{
          regex: `^(?:(?:\\.\\./)+|(?:\\.\\./)*features/)(?:${featureFolders.filter(other => other !== feature && !(featureDependencies[feature] ?? []).includes(other)).join('|')})(?:/|$)`,
          message: `features/${feature} must not import this feature. Allowed feature dependencies: ${(featureDependencies[feature] ?? []).join(', ') || 'none'}. Move shared code to shared, lib or application, or compose the features in integrations.`,
        }],
      }],
    },
  })),
]
