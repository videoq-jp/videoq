// The API service binding exists only in production (wrangler env.production.services);
// development and previews render public course pages as noindex app shells (#2178).
interface WebEnv {
  API?: Fetcher;
}
