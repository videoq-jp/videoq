import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseAllDocuments } from "yaml";
import { describe, expect, it } from "vitest";

const helm = process.env.HELM_BIN;
const chart = fileURLToPath(new URL("../../../charts/videoq", import.meta.url));
const settings = ["--set", "publicUrl=https://videoq.example.edu", "--set", "storage.endpoint=https://s3.example.edu",
  "--set", "queue.url=http://queue:9324/000000000000/videoq-jobs",
  "--set", "queue.searchUrl=http://queue:9324/000000000000/videoq-search",
  "--set", "queue.accountUrl=http://queue:9324/000000000000/videoq-account"];
const privateIdentity = ["--set", "ai.embeddingRevision=immutable-test-weights", "--set", "ai.embeddingPreprocessing=raw-text-v1"];
const withHelm = helm ? describe : describe.skip;

withHelm("on-prem Helm distribution", () => {
  it("connects the renderer only to the release API and probes the renderer health endpoint", () => {
    const resources = render();
    const web = resources.find(row => row.kind === "Deployment" && row.metadata.name.endsWith("-web"));
    const container = web.spec.template.spec.containers[0];
    expect(container.env).toContainEqual({ name: "VIDEOQ_API_ORIGIN", value: "http://test-videoq-api:8787" });
    expect(container.readinessProbe.httpGet).toEqual({ path: "/health", port: "http" });
    expect(container.livenessProbe.httpGet).toEqual({ path: "/health", port: "http" });
  });
  it("renders the actual lifecycle lab values with dedicated TypeScript worker queues", () => {
    const script = fileURLToPath(new URL("../../../.github/scripts/onprem-lab.py", import.meta.url));
    const values = spawnSync("python3", ["-c", "import importlib.util,json,sys; s=importlib.util.spec_from_file_location('lab',sys.argv[1]); m=importlib.util.module_from_spec(s); s.loader.exec_module(m); print(json.dumps(m.lab_values()))", script], { encoding: "utf8" });
    expect(values.status, values.stderr).toBe(0);
    const rendered = spawnSync(helm!, ["template", "videoq", chart, "-f", "-"], { input: values.stdout, encoding: "utf8" });
    expect(rendered.status, rendered.stderr).toBe(0);
    const resources = parseAllDocuments(rendered.stdout).filter(doc => doc.contents).map(doc => doc.toJSON());
    expect(resources.find(row => row.metadata.name === "videoq-background-worker").spec.template.spec.containers[0].command).toEqual(["node", "dist/background-worker.mjs"]);
    const config = resources.find(row => row.kind === "ConfigMap").data;
    expect(new Set([config.SQS_QUEUE_URL, config.SQS_SEARCH_QUEUE_URL, config.SQS_ACCOUNT_QUEUE_URL]).size).toBe(3);
    expect(config.SQS_SEARCH_QUEUE_URL).toContain("/videoq-search");
    expect(config.SQS_ACCOUNT_QUEUE_URL).toContain("/videoq-account");
  });
  function render(...extra: string[]) {
    const result = spawnSync(helm!, ["template", "test", chart, ...settings, ...extra, ...(extra.some(value => value.includes("local-ai-") || value.includes("embeddingBaseUrl=")) ? privateIdentity : [])], { encoding: "utf8" });
    expect(result.status, result.stderr).toBe(0);
    return parseAllDocuments(result.stdout).filter(doc => doc.contents).map(doc => doc.toJSON());
  }
  it("renders real CPU identity from the actual inference chart lock without duplicating pins", () => {
    const locked=parseAllDocuments(readFileSync(`${chart}/../videoq-inference/values.yaml`,"utf8"))[0].toJSON();
    locked.servers.embedding.servedModel="explicit-custom-served-alias";
    const script=fileURLToPath(new URL("../../../.github/scripts/onprem-lab.py",import.meta.url));
    const values=spawnSync("python3",["-c","import importlib.util,json,sys; s=importlib.util.spec_from_file_location('lab',sys.argv[1]); m=importlib.util.module_from_spec(s); s.loader.exec_module(m); v=m.real_model_values(json.load(sys.stdin)); print(json.dumps(v))",script],{input:JSON.stringify(locked),encoding:"utf8"});
    expect(values.status,values.stderr).toBe(0);
    const result=spawnSync(helm!,["template","test",chart,"-f","-"],{input:values.stdout,encoding:"utf8"});
    expect(result.status,result.stderr).toBe(0);
    const config=parseAllDocuments(result.stdout).filter(doc=>doc.contents).map(doc=>doc.toJSON()).find(row=>row.kind==="ConfigMap").data;
    expect(config.EMBEDDING_REVISION).toBe(`${locked.servers.embedding.modelRevision}:sha256:${locked.servers.embedding.modelSha256}`);
    expect(config.EMBEDDING_MODEL).toBe("explicit-custom-served-alias");
    expect(config.EMBEDDING_PREPROCESSING).toBe("raw-text-v1");
  });
  it("rejects missing or managed private identity and forwards explicit identity to all writers", () => {
    for (const flags of [[], ["--set", "ai.embeddingRevision=provider-managed", "--set", "ai.embeddingPreprocessing=raw-text-v1"], ["--set", "ai.embeddingRevision=immutable"]]) {
      const result=spawnSync(helm!, ["template","test",chart,...settings,"--set","ai.embeddingBaseUrl=http://embedding:8000/v1",...flags],{encoding:"utf8"});
      expect(result.status).not.toBe(0);
    }
    const resources=render("--set","ai.embeddingBaseUrl=http://embedding:8000/v1");
    const config=resources.find(row=>row.kind==="ConfigMap");
    expect(config.data.EMBEDDING_REVISION).toBe("immutable-test-weights");
    expect(config.data.EMBEDDING_PREPROCESSING).toBe("raw-text-v1");
    for (const suffix of ["-api","-worker","-background-worker"]) {
      const deployment=resources.find(row=>row.kind==="Deployment" && row.metadata.name.endsWith(suffix));
      expect(deployment.spec.template.spec.containers[0].envFrom).toContainEqual({configMapRef:{name:config.metadata.name}});
    }
  });
  it("renders only app resources and references operator-managed credentials", () => {
    const resources = render();
    expect(resources.map(resource => resource.kind).sort()).toEqual([
      "ConfigMap", "CronJob", "CronJob", "Deployment", "Deployment", "Deployment", "Deployment", "Job", "Pod", "Service", "Service",
    ].sort());
    const config = resources.find(resource => resource.kind === "ConfigMap");
    expect(config.data).toMatchObject({ DEPLOYMENT_EDITION: "onprem", USE_S3_STORAGE: "true", BETTER_AUTH_URL: "https://videoq.example.edu" });
    expect(Object.values(config.data).every(value => typeof value === "string")).toBe(true);
    expect(config.data.DATABASE_URL).toBeUndefined();
    expect(config.data.SQS_SEARCH_QUEUE_URL).toContain("videoq-search");
    const background = resources.find(resource => resource.kind === "Deployment" && resource.metadata.name.endsWith("-background-worker"));
    expect(background.spec.template.spec.containers[0].command).toEqual(["node", "dist/background-worker.mjs"]);
    const api = resources.find(resource => resource.kind === "Deployment" && resource.metadata.name.endsWith("-api"));
    expect(api.spec.template.spec.containers[0].envFrom).toContainEqual({ secretRef: { name: "videoq-runtime" } });
    expect(api.spec.template.spec.containers[0].readinessProbe.httpGet.path).toBe("/ready");
    const migration = resources.find(resource => resource.kind === "Job");
    expect(migration.metadata.annotations["helm.sh/hook"]).toBe("pre-install,pre-upgrade");
    expect(migration.spec.template.spec.containers[0].envFrom).toBeUndefined();
    expect(migration.spec.template.spec.containers[0].env[0].valueFrom.secretKeyRef.key).toBe("DATABASE_URL");
  });
  it("keeps discovery and streaming routes on the API and applies site-specific settings", () => {
    const resources = render("--set", "ingress.enabled=true", "--set", "api.replicas=3", "--set", "worker.replicas=4",
      "--set", "existingSecret=customer-secret", "--set", "imagePullSecrets[0].name=registry-secret",
      "--set", "ai.embeddingModel=gte-qwen2-1.5b-q4km-124fbdad",
      "--set", "ai.embeddingBaseUrl=http://embedding:8000/v1", "--set", "migration.enabled=false");
    expect(resources.some(resource => resource.kind === "Job")).toBe(false);
    const ingress = resources.find(resource => resource.kind === "Ingress");
    expect(ingress.spec.rules[0].host).toBe("videoq.example.edu");
    for (const path of ingress.spec.rules[0].http.paths) {
      expect(path.backend.service.name).toBe(path.path === "/" ? "test-videoq-web" : "test-videoq-api");
    }
    for (const resource of resources.filter(resource => ["Deployment", "CronJob"].includes(resource.kind))) {
      const pod = resource.kind === "Deployment" ? resource.spec.template.spec : resource.spec.jobTemplate.spec.template.spec;
      expect(pod.imagePullSecrets).toEqual([{ name: "registry-secret" }]);
      if (!resource.metadata.name.endsWith("-web")) {
        expect(pod.containers[0].envFrom).toContainEqual({ secretRef: { name: "customer-secret" } });
      }
    }
    expect(resources.find(resource => resource.metadata.name === "test-videoq-api" && resource.kind === "Deployment").spec.replicas).toBe(3);
    expect(resources.find(resource => resource.metadata.name === "test-videoq-worker").spec.replicas).toBe(4);
  });
  it("routes LLM overrides independently of shared inference services", () => {
    const resources = render("--set", "ai.llmBaseUrl=https://inference.example/v1", "--set", "ai.llmModel=vendor/model");
    const config = resources.find(resource => resource.kind === "ConfigMap").data;
    expect(config.LLM_BASE_URL).toBe("https://inference.example/v1");
    expect(config.LLM_MODEL).toBe("vendor/model");
    expect(config.OPENAI_BASE_URL).toBe("https://api.openai.com/v1");
    expect(config.LLM_API_KEY).toBeUndefined();
    expect(config.OPENAI_API_KEY).toBeUndefined();
    expect(config.WHISPER_BACKEND).toBe("openai");
    expect(config.EMBEDDING_MODEL).toBe("text-embedding-3-small");
  });
  it("rejects incomplete configuration and invalid proxy/pool settings", () => {
    const missing = spawnSync(helm!, ["template", "test", chart], { encoding: "utf8" });
    expect(missing.status).not.toBe(0);
    for (const setting of ["backgroundWorker.enabled=false", "queue.searchUrl=", "queue.accountUrl=", "ai.unknownSetting=true", "api.trustedProxyHops=-1", "api.databasePoolMax=1", "existingSecret=", "publicUrl=https://example.edu/prefix"]) {
      expect(spawnSync(helm!, ["template", "test", chart, ...settings, "--set", setting], { encoding: "utf8" }).status).not.toBe(0);
    }
  });
  it("routes local AI inside the site and restricts application egress", () => {
    const resources = render("-f", `${chart}/examples/local-ai-llamacpp.yaml`);
    const config = resources.find(resource => resource.kind === "ConfigMap").data;
    expect(config.WHISPER_BACKEND).toBe("local");
    expect(config.OPENAI_BASE_URL).toContain(".svc.cluster.local");
    expect(config.LLM_REASONING_EFFORT).toBe("none");
    expect(config.VIDEO_VISUAL_ENABLED).toBe("false");
    const policy = resources.find(resource => resource.kind === "NetworkPolicy");
    expect(policy.spec.policyTypes).toEqual(["Egress"]);
    expect(policy.spec.egress[0].to).toEqual([{ namespaceSelector: { matchLabels: { "kubernetes.io/metadata.name": "default" } } }]);
    expect(policy.spec.egress[1].ports.every((port: { port: number }) => port.port === 53)).toBe(true);
  });
  it("selects gpt-oss and the same EmbeddingGemma 2 contract for API and worker", () => {
    const resources = render("-f", `${chart}/examples/local-ai-gpt-oss.yaml`);
    const config = resources.find(resource => resource.kind === "ConfigMap").data;
    expect(config).toMatchObject({
      LLM_MODEL: "videoq-chat", LLM_REASONING_EFFORT: "low", LLM_PRESERVE_TOOL_REASONING: "true",
      LLM_SEPARATE_TOOL_SCHEMA: "true", EMBEDDING_PROFILE: "embeddinggemma2",
      EMBEDDING_MODEL: "embeddinggemma-2-f9972ac", WHISPER_BACKEND: "local", VIDEO_VISUAL_ENABLED: "false",
    });
    expect(config.LLM_BASE_URL).toBe(config.OPENAI_BASE_URL);
    for (const key of ["LLM_BASE_URL", "OPENAI_BASE_URL", "EMBEDDING_BASE_URL", "WHISPER_LOCAL_URL"]) {
      expect(config[key]).toContain(".svc.cluster.local");
    }
    expect(resources.some(resource => resource.kind === "NetworkPolicy")).toBe(true);
  });
  it("routes compatible chat and embedding services independently", () => {
    const resources = render("-f", `${chart}/examples/local-ai-llamacpp.yaml`);
    const config = resources.find(resource => resource.kind === "ConfigMap").data;
    expect(config.OPENAI_BASE_URL).toBe("http://videoq-inference-chat.videoq.svc.cluster.local:8000/v1");
    expect(config.EMBEDDING_BASE_URL).toBe("http://videoq-inference-embedding.videoq.svc.cluster.local:8000/v1");
    expect(config.LLM_SEPARATE_TOOL_SCHEMA).toBe("true");
    expect(config.WHISPER_BACKEND).toBe("local");
  });
  it("allows the public storage origin in the web CSP without exposing the internal endpoint", () => {
    const resources = render("--set", "storage.endpoint=https://s3.example.edu:9443/bucket",
      "--set", "storage.internalEndpoint=http://garage:3900");
    const web = resources.find(resource => resource.kind === "Deployment" && resource.metadata.name.endsWith("-web"));
    expect(web.spec.template.spec.containers[0].env).toContainEqual({
      name: "VIDEOQ_CSP_STORAGE_ORIGINS", value: "https://s3.example.edu:9443",
    });
  });
  it("pins every workload and hook to the reviewed image digests", () => {
    const digest = "sha256:" + "a".repeat(64);
    const resources = render("--set", "requireImageDigests=true",
      ...["api", "web", "worker"].flatMap(component => ["--set", `${component}.image.digest=${digest}`]));
    const images = resources.flatMap(resource => {
      const pod = resource.kind === "Pod" ? resource.spec
        : resource.kind === "CronJob" ? resource.spec.jobTemplate.spec.template.spec
        : ["Deployment", "Job"].includes(resource.kind) ? resource.spec.template.spec : undefined;
      return pod?.containers.map((container: { image: string }) => container.image) ?? [];
    });
    expect(images).toHaveLength(8);
    expect(images.every(image => image.endsWith(`@${digest}`))).toBe(true);
    for (const component of ["api", "web", "worker"]) {
      const flags = ["--set", "requireImageDigests=true",
        ...["api", "web", "worker"].flatMap(name => ["--set", `${name}.image.digest=${name === component ? "" : digest}`])];
      expect(spawnSync(helm!, ["template", "test", chart, ...settings, ...flags], { encoding: "utf8" }).status).not.toBe(0);
    }
    for (const digest of ["sha256:bad", "latest", "sha256:" + "A".repeat(64)]) {
      expect(spawnSync(helm!, ["template", "test", chart, ...settings, "--set", `api.image.digest=${digest}`], { encoding: "utf8" }).status).not.toBe(0);
    }
  });
});
