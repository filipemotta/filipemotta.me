// Secure GitHub Actions workflow generator: least-privilege permissions, OIDC to AWS/GCP
// (no static cloud keys), actions pinned by full commit SHA, PR-safe triggers, protected
// deploy environments, digest-pinned images, Trivy, SBOM and cosign keyless signing.
// Pure, deterministic string builders. No React, no I/O.

/** Verified action pins. Never add a SHA here without checking it against the action's release tag. */
export const PINS = {
  checkout: { uses: "actions/checkout", sha: "11bd71901bbe5b1630ceea73d27597364c9af683", version: "v4.2.2" },
  setupNode: { uses: "actions/setup-node", sha: "49933ea5288caeca8642d1e84afbd3f7d6820020", version: "v4.4.0" },
  setupPython: { uses: "actions/setup-python", sha: "a26af69be951a213d495a4c3e4e4022e16d87065", version: "v5.6.0" },
  setupGo: { uses: "actions/setup-go", sha: "d35c59abb061a4a6fb18e82ac0862c26744d6ab5", version: "v5.5.0" },
  setupJava: { uses: "actions/setup-java", sha: "c5195efecf7bdfc987ee8bae7a71cb8b11521c00", version: "v4.7.1" },
  cache: { uses: "actions/cache", sha: "5a3ec84eff668545956fd18022155c47e93e2684", version: "v4.2.3" },
  awsCreds: { uses: "aws-actions/configure-aws-credentials", sha: "b47578312673ae6fa5b5096b330d9fbac3d116df", version: "v4.2.1" },
  ecrLogin: { uses: "aws-actions/amazon-ecr-login", sha: "062b18b96a7aff071d4dc91bc00c4c1a7945b076", version: "v2.0.1" },
  gcpAuth: { uses: "google-github-actions/auth", sha: "ba79af03959ebeac9769e648f473a284504d9193", version: "v2.1.10" },
  setupGcloud: { uses: "google-github-actions/setup-gcloud", sha: "77e7a554d41e2ee56fc945c52dfd3f33d12def9a", version: "v2.1.4" },
  gkeCreds: { uses: "google-github-actions/get-gke-credentials", sha: "d0cee45012069b163a631894b98904a9e6723729", version: "v2.3.3" },
  buildx: { uses: "docker/setup-buildx-action", sha: "b5ca514318bd6ebac0fb2aedd5d36ec1b5c232a2", version: "v3.10.0" },
  dockerLogin: { uses: "docker/login-action", sha: "74a5d142397b4f367a81961eba4e8cd7edddf772", version: "v3.4.0" },
  buildPush: { uses: "docker/build-push-action", sha: "263435318d21b8e681c14492fe198d362a7d2c83", version: "v6.18.0" },
  metadata: { uses: "docker/metadata-action", sha: "902fa8ec7d6ecbf8d84d538b9b233a880e428804", version: "v5.7.0" },
  trivy: { uses: "aquasecurity/trivy-action", sha: "57a97c7e7821a5776cebc9bb87c984fa69cba8f1", version: "0.35.0" },
  sbom: { uses: "anchore/sbom-action", sha: "e11c554f704a0b820cbf8c51673f6945e0731532", version: "v0.20.0" },
  cosign: { uses: "sigstore/cosign-installer", sha: "3454372f43399081ed03b604cb2d021dabca52bb", version: "v3.8.2" },
  harden: { uses: "step-security/harden-runner", sha: "0634a2670c59f64b4a01f0f96f84700a4088b9f0", version: "v2.12.0" },
  setupHelm: { uses: "azure/setup-helm", sha: "b9e51907a09c216f16ebe8536097933489208112", version: "v4.3.0" },
  setupKubectl: { uses: "azure/setup-kubectl", sha: "3e0aec4d80787158d308d7b364cb1b702e7feb7f", version: "v4.0.0" },
};

export const ARGOCD_VERSION = "v3.6.3";
export const LANGUAGES = ["node", "python", "go", "java", "docker"];
export const REGISTRIES = ["none", "ecr", "gar"];
export const DEPLOY_TARGETS = ["none", "eks", "gke"];
export const DEPLOY_METHODS = ["kubectl", "helm", "argocd"];
export const ENVIRONMENTS = ["staging", "production"];

export const DEFAULT_CONFIG = {
  repo: "filipemotta/my-app",
  language: "node",
  lintTest: true,
  buildImage: true,
  trivy: true,
  sbomSign: true,
  registry: "ecr",
  deployTarget: "eks",
  deployMethod: "helm",
  triggers: { push: true, pullRequest: true, tags: false },
  environments: { staging: true, production: true },
  hardenRunner: true,
  imageName: "my-app",
  clusterName: "my-cluster",
  aws: { region: "us-east-1", accountId: "123456789012", roleName: "github-actions-my-app" },
  gcp: {
    projectId: "my-gcp-project",
    projectNumber: "123456789012",
    region: "us-central1",
    pool: "github",
    provider: "github-actions",
    serviceAccount: "gha-deployer@my-gcp-project.iam.gserviceaccount.com",
    repository: "containers",
  },
};

const RX = {
  repo: /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/,
  imageName: /^[a-z0-9]+(?:[._-][a-z0-9]+)*$/,
  clusterName: /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/,
  awsRegion: /^[a-z]{2}(?:-gov)?-[a-z]+-\d$/,
  accountId: /^\d{12}$/,
  roleName: /^[\w+=,.@-]{1,64}$/,
  projectId: /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/,
  projectNumber: /^\d{6,20}$/,
  gcpRegion: /^[a-z]+-[a-z]+\d+$/,
  wifId: /^[a-z0-9-]{4,32}$/,
  serviceAccount: /^[a-z][a-z0-9-]{4,28}[a-z0-9]@[a-z][a-z0-9-]{4,28}[a-z0-9]\.iam\.gserviceaccount\.com$/,
  arRepo: /^[a-z][a-z0-9-]{0,62}$/,
};

const pick = (v, list, fallback) => (list.includes(v) ? v : fallback);
const bool = (v, fallback) => (typeof v === "boolean" ? v : fallback);

/** Validates and normalizes raw form input. Invalid fields fall back to defaults and are listed in `invalid`. */
export function normalizeConfig(input = {}) {
  const d = DEFAULT_CONFIG;
  const invalid = [];
  const warnings = [];
  const text = (field, value, re, fallback) => {
    const v = String(value ?? "").trim();
    if (re.test(v)) return v;
    invalid.push(field);
    return fallback;
  };
  const aws = { ...d.aws, ...(input.aws || {}) };
  const gcp = { ...d.gcp, ...(input.gcp || {}) };
  const triggers = { ...d.triggers, ...(input.triggers || {}) };
  const envs = { ...d.environments, ...(input.environments || {}) };

  const cfg = {
    repo: text("repo", input.repo ?? d.repo, RX.repo, d.repo),
    language: pick(input.language, LANGUAGES, d.language),
    lintTest: bool(input.lintTest, d.lintTest),
    buildImage: bool(input.buildImage, d.buildImage),
    trivy: bool(input.trivy, d.trivy),
    sbomSign: bool(input.sbomSign, d.sbomSign),
    registry: pick(input.registry, REGISTRIES, d.registry),
    deployTarget: pick(input.deployTarget, DEPLOY_TARGETS, d.deployTarget),
    deployMethod: pick(input.deployMethod, DEPLOY_METHODS, d.deployMethod),
    triggers: { push: bool(triggers.push, true), pullRequest: bool(triggers.pullRequest, true), tags: bool(triggers.tags, false) },
    environments: { staging: bool(envs.staging, true), production: bool(envs.production, true) },
    hardenRunner: bool(input.hardenRunner, d.hardenRunner),
    imageName: text("imageName", input.imageName ?? d.imageName, RX.imageName, d.imageName),
    clusterName: text("clusterName", input.clusterName ?? d.clusterName, RX.clusterName, d.clusterName),
    aws: {
      region: text("aws.region", aws.region, RX.awsRegion, d.aws.region),
      accountId: text("aws.accountId", aws.accountId, RX.accountId, d.aws.accountId),
      roleName: text("aws.roleName", aws.roleName, RX.roleName, d.aws.roleName),
    },
    gcp: {
      projectId: text("gcp.projectId", gcp.projectId, RX.projectId, d.gcp.projectId),
      projectNumber: text("gcp.projectNumber", gcp.projectNumber, RX.projectNumber, d.gcp.projectNumber),
      region: text("gcp.region", gcp.region, RX.gcpRegion, d.gcp.region),
      pool: text("gcp.pool", gcp.pool, RX.wifId, d.gcp.pool),
      provider: text("gcp.provider", gcp.provider, RX.wifId, d.gcp.provider),
      serviceAccount: text("gcp.serviceAccount", gcp.serviceAccount, RX.serviceAccount, d.gcp.serviceAccount),
      repository: text("gcp.repository", gcp.repository, RX.arRepo, d.gcp.repository),
    },
  };

  // Image-related steps only make sense when an image is built.
  if (!cfg.buildImage) {
    cfg.trivy = false;
    cfg.sbomSign = false;
    cfg.registry = "none";
  }
  // Cloud jobs only run on push/tag events; without one of them they would never run.
  if (!cfg.triggers.push && !cfg.triggers.tags) {
    cfg.triggers.push = true;
    warnings.push("pushForced");
  }
  // A workflow needs at least one job.
  if (!cfg.lintTest && !cfg.buildImage && cfg.deployTarget === "none") {
    cfg.lintTest = true;
    warnings.push("lintForced");
  }
  if (cfg.registry === "none" && cfg.deployTarget !== "none") warnings.push("deployWithoutImage");
  if ((cfg.registry === "ecr" && cfg.deployTarget === "gke") || (cfg.registry === "gar" && cfg.deployTarget === "eks")) {
    warnings.push("crossCloudPull");
  }
  if (cfg.sbomSign && cfg.registry === "none") warnings.push("signNeedsRegistry");
  return { cfg, invalid, warnings };
}

/* ------------------------------------------------------------------ helpers */

const x = (expr) => "${{ " + expr + " }}";
const pin = (key) => `${PINS[key].uses}@${PINS[key].sha} # ${PINS[key].version}`;
const ind = (n, lines) => lines.map((l) => (l ? " ".repeat(n) + l : l));

/**
 * One workflow step (rendered at 6 spaces under `steps:`).
 * with: [[key, scalar] | [key, [lines]]]  (array value = block scalar `|`)
 */
function step({ comment, name, id, cond, uses, env, with: w, run }) {
  const out = [];
  for (const c of [].concat(comment || [])) out.push(`# ${c}`);
  out.push(`- name: ${name}`);
  if (id) out.push(`  id: ${id}`);
  if (cond) out.push(`  if: ${cond}`);
  if (uses) out.push(`  uses: ${pin(uses)}`);
  if (env && env.length) {
    out.push("  env:");
    for (const [k, v] of env) out.push(`    ${k}: ${v}`);
  }
  if (w && w.length) {
    out.push("  with:");
    for (const [k, v] of w) {
      if (Array.isArray(v)) {
        out.push(`    ${k}: |`);
        for (const l of v) out.push(`      ${l}`);
      } else out.push(`    ${k}: ${v}`);
    }
  }
  if (run) {
    const lines = [].concat(run);
    if (lines.length === 1) out.push(`  run: ${lines[0]}`);
    else {
      out.push("  run: |");
      for (const l of lines) out.push(l ? `    ${l}` : "");
    }
  }
  return ind(6, out);
}

const hardenStep = () =>
  step({
    comment: [
      "Harden-Runner first: monitors outbound network calls of every later step.",
      "Start in audit, review the allowed endpoints in the job summary, then switch to egress-policy: block.",
    ],
    name: "Harden the runner",
    uses: "harden",
    with: [["egress-policy", "audit"]],
  });

const checkoutStep = () =>
  step({
    comment: "persist-credentials: false keeps the GITHUB_TOKEN out of .git/config, so later steps cannot reuse it.",
    name: "Checkout",
    uses: "checkout",
    with: [["persist-credentials", "false"]],
  });

const awsAuthStep = () =>
  step({
    comment: [
      "OIDC: exchanges the job's short-lived GitHub token for temporary AWS credentials.",
      "No long-lived access keys stored in GitHub. The role's trust policy only accepts this repo (see the IAM tab).",
    ],
    name: "Configure AWS credentials (OIDC)",
    uses: "awsCreds",
    with: [
      ["role-to-assume", x("env.AWS_ROLE_ARN")],
      ["role-session-name", "gha-" + x("github.run_id")],
      ["aws-region", x("env.AWS_REGION")],
    ],
  });

const gcpAuthStep = (accessToken) =>
  step({
    comment: [
      "Workload Identity Federation: no service account JSON key stored anywhere.",
      "The provider's attribute_condition only accepts tokens from this repo (see the GCP tab).",
    ],
    name: "Authenticate to Google Cloud (WIF)",
    id: "auth",
    uses: "gcpAuth",
    with: [
      ["workload_identity_provider", x("env.GCP_WIF_PROVIDER")],
      ["service_account", x("env.GCP_SERVICE_ACCOUNT")],
      ...(accessToken ? [["token_format", "access_token"]] : []),
    ],
  });

/** Language-specific setup (with dependency cache) + lint/test commands. */
function langSteps(lang) {
  const cacheNote = "Dependency cache keyed on the lockfile: faster runs, no extra action needed.";
  switch (lang) {
    case "python":
      return [
        ...step({
          comment: cacheNote,
          name: "Set up Python",
          uses: "setupPython",
          with: [["python-version", '"3.12"'], ["cache", "pip"]],
        }),
        ...step({ name: "Install dependencies", run: "python -m pip install -r requirements.txt -r requirements-dev.txt" }),
        ...step({ name: "Lint", run: "ruff check ." }),
        ...step({ name: "Test", run: "pytest -q" }),
      ];
    case "go":
      return [
        ...step({
          comment: cacheNote,
          name: "Set up Go",
          uses: "setupGo",
          with: [["go-version-file", "go.mod"], ["cache", "true"]],
        }),
        ...step({ name: "Vet", run: "go vet ./..." }),
        ...step({ name: "Test", run: "go test -race ./..." }),
      ];
    case "java":
      return [
        ...step({
          comment: cacheNote,
          name: "Set up Java",
          uses: "setupJava",
          with: [["distribution", "temurin"], ["java-version", '"21"'], ["cache", "maven"]],
        }),
        ...step({ name: "Build, lint and test", run: "./mvnw -B -ntp verify" }),
      ];
    case "docker":
      return [
        ...step({
          comment: "Pin the hadolint image by digest (ghcr.io/hadolint/hadolint@sha256:...) once you adopt it.",
          name: "Lint Dockerfile",
          run: "docker run --rm -i ghcr.io/hadolint/hadolint:v2.12.0 < Dockerfile",
        }),
        ...step({ name: "Set up Docker Buildx", uses: "buildx" }),
        ...step({
          comment: "Runs the Dockerfile's `test` stage. The GitHub Actions cache (type=gha) stores layers between runs.",
          name: "Test (Dockerfile test stage)",
          uses: "buildPush",
          with: [
            ["context", "."],
            ["target", "test"],
            ["push", "false"],
            ["cache-from", "type=gha"],
            ["cache-to", "type=gha,mode=max"],
          ],
        }),
      ];
    case "node":
    default:
      return [
        ...step({
          comment: cacheNote,
          name: "Set up Node.js",
          uses: "setupNode",
          with: [["node-version", '"22"'], ["cache", "npm"]],
        }),
        ...step({ name: "Install dependencies", run: "npm ci" }),
        ...step({ name: "Lint", run: "npm run lint --if-present" }),
        ...step({ name: "Test", run: "npm test" }),
      ];
  }
}

const LANG_LABEL = { node: "Node.js", python: "Python", go: "Go", java: "Java", docker: "Docker" };
const REGISTRY_LABEL = { ecr: "Amazon ECR", gar: "Artifact Registry" };
const TARGET_LABEL = { eks: "EKS", gke: "GKE" };
const METHOD_LABEL = { kubectl: "kubectl", helm: "Helm", argocd: "Argo CD" };

/** Which refs may reach the cloud, derived from the triggers. */
function cloudRefs(cfg) {
  const refs = [];
  if (cfg.triggers.push) refs.push("refs/heads/main");
  if (cfg.triggers.tags) refs.push("refs/tags/v*");
  return refs;
}

const envList = (cfg) => (cfg.deployTarget === "none" ? [] : ENVIRONMENTS.filter((e) => cfg.environments[e]));

/** Describes every job so the workflow, IAM and checklist stay consistent. */
function planJobs(cfg) {
  const jobs = [];
  if (cfg.lintTest) jobs.push({ id: "lint-test", cloud: null });
  if (cfg.buildImage) jobs.push({ id: "build", cloud: null });
  if (cfg.registry !== "none") jobs.push({ id: "publish", cloud: cfg.registry === "ecr" ? "aws" : "gcp" });
  if (cfg.deployTarget !== "none") {
    const cloud = cfg.deployTarget === "eks" ? "aws" : "gcp";
    const envs = envList(cfg);
    if (envs.length === 0) jobs.push({ id: "deploy", cloud, env: null });
    for (const env of envs) jobs.push({ id: `deploy-${env}`, cloud, env });
  }
  return jobs;
}

/** OIDC `sub` claims the cloud must accept, for jobs that authenticate to `cloud`. */
function subjectsFor(cfg, cloud) {
  const subs = [];
  const add = (s) => !subs.includes(s) && subs.push(s);
  for (const job of planJobs(cfg)) {
    if (job.cloud !== cloud) continue;
    // A job with `environment:` gets sub = repo:OWNER/REPO:environment:NAME (not the ref).
    if (job.env) add(`repo:${cfg.repo}:environment:${job.env}`);
    else for (const ref of cloudRefs(cfg)) add(`repo:${cfg.repo}:ref:${ref}`);
  }
  return subs;
}

/* ------------------------------------------------------------------ workflow */

function workflowYaml(cfg) {
  const jobs = planJobs(cfg);
  const usesAws = jobs.some((j) => j.cloud === "aws");
  const usesGcp = jobs.some((j) => j.cloud === "gcp");
  const has = (id) => jobs.some((j) => j.id === id);
  const image =
    cfg.registry === "ecr"
      ? `${cfg.aws.accountId}.dkr.ecr.${cfg.aws.region}.amazonaws.com/${cfg.imageName}`
      : cfg.registry === "gar"
        ? `${cfg.gcp.region}-docker.pkg.dev/${cfg.gcp.projectId}/${cfg.gcp.repository}/${cfg.imageName}`
        : null;
  const notPr = "github.event_name != 'pull_request'";
  const L = [];

  L.push("# Generated by filipemotta.me/tools/gha-secure. Review before committing.");
  L.push("# Every third-party action is pinned to a full commit SHA (tags can be moved); the comment shows the version.");
  L.push("# Let Dependabot or Renovate bump the SHAs (package-ecosystem: github-actions).");
  L.push("name: CI/CD");
  L.push("");
  L.push("on:");
  if (cfg.triggers.push || cfg.triggers.tags) {
    L.push("  push:");
    if (cfg.triggers.push) L.push("    branches: [main]");
    if (cfg.triggers.tags) L.push('    tags: ["v*"]');
  }
  if (cfg.triggers.pullRequest) {
    L.push("  # Plain pull_request (never the _target variant): fork PR code runs with a read-only token and no secrets.");
    L.push("  pull_request:");
    L.push("    branches: [main]");
  }
  L.push("");
  L.push("# Default-deny: the GITHUB_TOKEN gets no scopes unless a job asks for them below.");
  L.push("permissions: {}");
  L.push("");
  L.push("# One run per PR / branch. New pushes to a PR cancel the outdated run; main and tags are never cancelled.");
  L.push("concurrency:");
  L.push("  group: " + x("github.workflow") + "-" + x("github.event.pull_request.number || github.ref"));
  L.push("  cancel-in-progress: " + x("github.event_name == 'pull_request'"));
  L.push("");
  L.push("# Non-secret identifiers only. Role ARNs, WIF provider names and service account emails are not credentials.");
  L.push("env:");
  L.push(`  IMAGE_NAME: ${cfg.imageName}`);
  if (image) L.push(`  IMAGE: ${image}`);
  if (usesAws) {
    L.push(`  AWS_REGION: ${cfg.aws.region}`);
    L.push(`  AWS_ROLE_ARN: arn:aws:iam::${cfg.aws.accountId}:role/${cfg.aws.roleName}`);
  }
  if (usesGcp) {
    L.push(`  GCP_PROJECT_ID: ${cfg.gcp.projectId}`);
    L.push(`  GCP_REGION: ${cfg.gcp.region}`);
    L.push(
      `  GCP_WIF_PROVIDER: projects/${cfg.gcp.projectNumber}/locations/global/workloadIdentityPools/${cfg.gcp.pool}/providers/${cfg.gcp.provider}`
    );
    L.push(`  GCP_SERVICE_ACCOUNT: ${cfg.gcp.serviceAccount}`);
  }
  if (cfg.deployTarget !== "none") L.push(`  CLUSTER_NAME: ${cfg.clusterName}`);
  L.push("");
  L.push("jobs:");

  const header = ({ id, name, needs, cond, perms, permsComment, timeout, extra = [] }) => {
    const h = [`${id}:`, `  name: ${name}`];
    if (needs && needs.length) h.push(`  needs: [${needs.join(", ")}]`);
    if (cond) h.push(`  if: ${cond}`);
    h.push("  runs-on: ubuntu-latest");
    h.push(...extra);
    for (const c of [].concat(permsComment)) h.push(`  # ${c}`);
    h.push("  permissions:");
    for (const p of perms) h.push(`    ${p}`);
    h.push("  # A hung job cannot burn runner minutes for 6 hours (the default).");
    h.push(`  timeout-minutes: ${timeout}`);
    h.push("  steps:");
    return ind(2, h);
  };
  const blocks = [];

  /* lint-test */
  if (has("lint-test")) {
    blocks.push([
      ...header({
        id: "lint-test",
        name: `Lint & test (${LANG_LABEL[cfg.language]})`,
        perms: ["contents: read"],
        permsComment: "Read-only: this job only clones the code.",
        timeout: 15,
      }),
      ...(cfg.hardenRunner ? hardenStep() : []),
      ...checkoutStep(),
      ...langSteps(cfg.language),
    ]);
  }

  /* build (+ scan) — runs on PRs too, never pushes, never touches the cloud */
  const localTag = x("env.IMAGE_NAME") + ":" + x("github.sha");
  if (has("build")) {
    const s = [
      ...header({
        id: "build",
        name: "Build & scan image",
        needs: has("lint-test") ? ["lint-test"] : [],
        perms: ["contents: read"],
        permsComment: [
          "Builds and scans locally: no registry push, no cloud credentials, so it is safe on pull requests.",
        ],
        timeout: 30,
      }),
      ...(cfg.hardenRunner ? hardenStep() : []),
      ...checkoutStep(),
      ...step({ name: "Set up Docker Buildx", uses: "buildx" }),
      ...step({
        comment: "Layer cache in the GitHub Actions cache (type=gha), shared with the publish job.",
        name: "Build image (local only)",
        uses: "buildPush",
        with: [
          ["context", "."],
          ["load", "true"],
          ["push", "false"],
          ["provenance", "false"],
          ["tags", localTag],
          ["cache-from", "type=gha"],
          ["cache-to", "type=gha,mode=max"],
        ],
      }),
    ];
    if (cfg.trivy) {
      s.push(
        ...step({
          comment: "Fails the pipeline on CRITICAL or HIGH vulnerabilities that already have a fix.",
          name: "Scan image with Trivy",
          uses: "trivy",
          with: [
            ["image-ref", localTag],
            ["format", "table"],
            ["exit-code", '"1"'],
            ["ignore-unfixed", "true"],
            ["severity", "CRITICAL,HIGH"],
          ],
        })
      );
    }
    if (cfg.sbomSign && cfg.registry === "none") {
      s.push(
        ...step({
          comment: [
            "SBOM (SPDX) uploaded as a workflow artifact.",
            "Signing needs a registry: pick ECR or Artifact Registry to enable cosign keyless signing.",
          ],
          name: "Generate SBOM (Syft)",
          uses: "sbom",
          with: [
            ["image", localTag],
            ["format", "spdx-json"],
            ["output-file", "sbom.spdx.json"],
          ],
        })
      );
    }
    blocks.push(s);
  }

  /* publish — cloud auth, push, sign */
  if (has("publish")) {
    const aws = cfg.registry === "ecr";
    const perms = ["contents: read", "# OIDC token: cloud login" + (cfg.sbomSign ? " + cosign keyless signing." : "."), "id-token: write"];
    const s = [
      ...header({
        id: "publish",
        name: `Push image (${REGISTRY_LABEL[cfg.registry]})`,
        needs: ["build"],
        cond: notPr,
        perms,
        permsComment: [
          "Never on pull requests: PR code must not reach cloud credentials or the registry.",
          "id-token: write is granted only to jobs that authenticate to a cloud.",
        ],
        timeout: 30,
        extra: [
          "  outputs:",
          "    # The digest (sha256:...) is immutable, unlike tags. Deploy jobs reference the image by digest.",
          "    digest: " + x("steps.push.outputs.digest"),
        ],
      }),
      ...(cfg.hardenRunner ? hardenStep() : []),
      ...checkoutStep(),
    ];
    if (aws) {
      s.push(...awsAuthStep());
      s.push(...step({ name: "Log in to Amazon ECR", uses: "ecrLogin" }));
    } else {
      s.push(...gcpAuthStep(true));
      s.push(
        ...step({
          comment: "Short-lived access token from the WIF step (about 1 hour), never a stored key.",
          name: "Log in to Artifact Registry",
          uses: "dockerLogin",
          with: [
            ["registry", `${cfg.gcp.region}-docker.pkg.dev`],
            ["username", "oauth2accesstoken"],
            ["password", x("steps.auth.outputs.access_token")],
          ],
        })
      );
    }
    const tagRules = ["type=sha,format=long", "type=ref,event=branch"];
    if (cfg.triggers.tags) tagRules.push("type=semver,pattern={{version}}");
    s.push(
      ...step({ name: "Set up Docker Buildx", uses: "buildx" }),
      ...step({
        name: "Image metadata (tags, OCI labels)",
        id: "meta",
        uses: "metadata",
        with: [
          ["images", x("env.IMAGE")],
          ["tags", tagRules],
        ],
      }),
      ...step({
        comment: "Rebuild is a cache hit from the build job. provenance: mode=max adds a SLSA provenance attestation.",
        name: "Build and push",
        id: "push",
        uses: "buildPush",
        with: [
          ["context", "."],
          ["push", "true"],
          ["tags", x("steps.meta.outputs.tags")],
          ["labels", x("steps.meta.outputs.labels")],
          ["cache-from", "type=gha"],
          ["provenance", "mode=max"],
        ],
      })
    );
    if (cfg.sbomSign) {
      const ref = x("env.IMAGE") + "@" + x("steps.push.outputs.digest");
      s.push(
        ...step({
          comment: "SBOM of the exact pushed digest, also uploaded as a workflow artifact.",
          name: "Generate SBOM (Syft)",
          uses: "sbom",
          with: [
            ["image", ref],
            ["format", "spdx-json"],
            ["output-file", "sbom.spdx.json"],
          ],
        }),
        ...step({ name: "Install cosign", uses: "cosign" }),
        ...step({
          comment: [
            "Keyless signing: cosign uses this job's OIDC identity (Fulcio + Rekor). No signing key to store or leak.",
            "Sign and attest the digest, never a tag.",
          ],
          name: "Sign image and attest SBOM",
          env: [["IMAGE_REF", ref]],
          run: [
            'cosign sign --yes "$IMAGE_REF"',
            'cosign attest --yes --type spdxjson --predicate sbom.spdx.json "$IMAGE_REF"',
          ],
        })
      );
    }
    blocks.push(s);
  }

  /* deploy jobs */
  const deployJobs = jobs.filter((j) => j.id.startsWith("deploy"));
  for (const job of deployJobs) {
    const aws = job.cloud === "aws";
    const ns = job.env || cfg.imageName;
    const isProd = job.env === "production";
    const needs = [];
    if (has("publish")) needs.push("publish");
    else if (has("build")) needs.push("build");
    else if (has("lint-test")) needs.push("lint-test");
    if (isProd && has("deploy-staging")) needs.push("deploy-staging");
    let refCond;
    if (isProd && cfg.triggers.tags) refCond = "startsWith(github.ref, 'refs/tags/v')";
    else if (isProd || !cfg.triggers.tags) refCond = cfg.triggers.push ? "github.ref == 'refs/heads/main'" : "startsWith(github.ref, 'refs/tags/v')";
    else refCond = cfg.triggers.push ? "(github.ref == 'refs/heads/main' || startsWith(github.ref, 'refs/tags/v'))" : "startsWith(github.ref, 'refs/tags/v')";
    const extra = [];
    if (job.env) {
      extra.push(
        `  # GitHub environment: protection rules (required reviewers, wait timer, allowed branches) gate this job.`,
        `  # Configure them in Settings > Environments > ${job.env}. The OIDC sub becomes repo:${cfg.repo}:environment:${job.env}.`,
        "  environment:",
        `    name: ${job.env}`
      );
    } else {
      extra.push("  # No GitHub environment selected: nobody approves this deploy. Enable staging/production for protection rules.");
    }
    extra.push("  # Deploys queue instead of cancelling each other mid-rollout.");
    extra.push("  concurrency:");
    extra.push(`    group: deploy-${job.env || "default"}`);
    extra.push("    cancel-in-progress: false");
    const s = [
      ...header({
        id: job.id,
        name: `Deploy${job.env ? ` to ${job.env}` : ""} (${TARGET_LABEL[cfg.deployTarget]} · ${METHOD_LABEL[cfg.deployMethod]})`,
        needs,
        cond: `${notPr} && ${refCond}`,
        perms: ["contents: read", "# OIDC token for the cloud login below (cluster access).", "id-token: write"],
        permsComment: "Never on pull requests. Only this deploy job and publish can request an OIDC token.",
        timeout: 20,
        extra,
      }),
      ...(cfg.hardenRunner ? hardenStep() : []),
      ...checkoutStep(),
    ];
    if (aws) {
      s.push(...awsAuthStep());
      s.push(
        ...step({
          comment: "EKS access entry for the role (see the IAM tab) maps it to Kubernetes RBAC. No kubeconfig secret.",
          name: "Get EKS credentials",
          run: 'aws eks update-kubeconfig --name "$CLUSTER_NAME" --region "$AWS_REGION"',
        })
      );
    } else {
      s.push(...gcpAuthStep(false));
      s.push(
        ...step({
          comment: "Short-lived kubeconfig from the WIF identity. No kubeconfig secret.",
          name: "Get GKE credentials",
          uses: "gkeCreds",
          with: [
            ["cluster_name", x("env.CLUSTER_NAME")],
            ["location", x("env.GCP_REGION")],
            ["project_id", x("env.GCP_PROJECT_ID")],
          ],
        })
      );
    }
    const withImage = has("publish");
    const imgEnv = withImage
      ? [
          ["DIGEST", x("needs.publish.outputs.digest")],
          ["IMAGE_REF", x("env.IMAGE") + "@" + x("needs.publish.outputs.digest")],
        ]
      : [];
    const digestNote = withImage
      ? "Deploys the immutable digest produced by publish (IMAGE@sha256:...), never a mutable tag."
      : "No registry selected: applies the manifests as they are in the repo.";
    if (cfg.deployMethod === "kubectl") {
      s.push(
        ...step({
          comment: "Pin kubectl to your cluster's minor version.",
          name: "Set up kubectl",
          uses: "setupKubectl",
          with: [["version", "v1.33.0"]],
        }),
        ...step({
          comment: digestNote,
          name: "Deploy with kubectl",
          env: [["NAMESPACE", ns], ["APP", cfg.imageName], ...imgEnv],
          run: [
            'kubectl apply -n "$NAMESPACE" -f k8s/',
            ...(withImage ? ['kubectl set image -n "$NAMESPACE" "deployment/$APP" "$APP=$IMAGE_REF"'] : []),
            'kubectl rollout status -n "$NAMESPACE" "deployment/$APP" --timeout=5m',
          ],
        })
      );
    } else if (cfg.deployMethod === "helm") {
      s.push(
        ...step({ name: "Set up Helm", uses: "setupHelm", with: [["version", "v3.18.0"]] }),
        ...step({
          comment: [digestNote, "--atomic rolls back automatically if the release does not become healthy."],
          name: "Deploy with Helm",
          env: [["NAMESPACE", ns], ["APP", cfg.imageName], ...imgEnv],
          run: [
            'helm upgrade --install "$APP" ./chart \\',
            '  --namespace "$NAMESPACE" --create-namespace \\',
            ...(withImage ? ['  --set image.repository="$IMAGE" \\', '  --set image.digest="$DIGEST" \\'] : []),
            "  --atomic --wait --timeout 10m",
          ],
        })
      );
    } else {
      s.push(
        ...step({
          comment: [
            `Pinned Argo CD CLI release (${ARGOCD_VERSION}), verified against the release's cli_checksums.txt.`,
            "For stronger supply-chain guarantees, hard-code the expected sha256 from that file here.",
          ],
          name: "Install Argo CD CLI",
          env: [["ARGOCD_VERSION", ARGOCD_VERSION]],
          run: [
            'BASE="https://github.com/argoproj/argo-cd/releases/download/${ARGOCD_VERSION}"',
            'curl -sSfL -o argocd-linux-amd64 "$BASE/argocd-linux-amd64"',
            'curl -sSfL -o cli_checksums.txt "$BASE/cli_checksums.txt"',
            "grep ' argocd-linux-amd64$' cli_checksums.txt | sha256sum -c -",
            "sudo install -m 0755 argocd-linux-amd64 /usr/local/bin/argocd",
            "rm -f argocd-linux-amd64 cli_checksums.txt",
          ],
        }),
        ...step({
          comment: [
            "--core talks to the Kubernetes API with the job's short-lived cloud credentials: no Argo CD token stored in GitHub.",
            digestNote,
          ],
          name: "Sync with Argo CD",
          env: [["ARGO_APP", `${cfg.imageName}-${ns}`], ...imgEnv],
          run: [
            "kubectl config set-context --current --namespace=argocd",
            ...(withImage ? ['argocd app set "$ARGO_APP" --core -p image.repository="$IMAGE" -p image.digest="$DIGEST"'] : []),
            'argocd app sync "$ARGO_APP" --core',
            'argocd app wait "$ARGO_APP" --core --health --timeout 600',
          ],
        })
      );
    }
    blocks.push(s);
  }

  blocks.forEach((b, i) => {
    if (i > 0) L.push("");
    L.push(...b);
  });
  return L.join("\n") + "\n";
}

/* ------------------------------------------------------------------ AWS */

function awsTrustPolicy(cfg) {
  const subs = subjectsFor(cfg, "aws");
  const op = subs.some((s) => s.includes("*")) ? "StringLike" : "StringEquals";
  const policy = {
    Version: "2012-10-17",
    Statement: [
      {
        Sid: "GitHubActionsOIDC",
        Effect: "Allow",
        Principal: { Federated: `arn:aws:iam::${cfg.aws.accountId}:oidc-provider/token.actions.githubusercontent.com` },
        Action: "sts:AssumeRoleWithWebIdentity",
        Condition: {
          StringEquals: { "token.actions.githubusercontent.com:aud": "sts.amazonaws.com" },
          [op]: { "token.actions.githubusercontent.com:sub": subs },
        },
      },
    ],
  };
  if (op === "StringEquals") {
    policy.Statement[0].Condition = {
      StringEquals: {
        "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
        "token.actions.githubusercontent.com:sub": subs,
      },
    };
  }
  return JSON.stringify(policy, null, 2) + "\n";
}

function awsTerraform(cfg) {
  const subs = subjectsFor(cfg, "aws");
  const op = subs.some((s) => s.includes("*")) ? "StringLike" : "StringEquals";
  const ecr = cfg.registry === "ecr";
  const eks = cfg.deployTarget === "eks";
  const t = [];
  t.push("# Minimal IAM for GitHub Actions OIDC. Generated by filipemotta.me/tools/gha-secure.");
  t.push("# One OIDC provider per AWS account. If it already exists, import it or use a data source instead.");
  t.push('resource "aws_iam_openid_connect_provider" "github" {');
  t.push('  url            = "https://token.actions.githubusercontent.com"');
  t.push('  client_id_list = ["sts.amazonaws.com"]');
  t.push("  # AWS validates GitHub's OIDC certificate against its own trusted CAs; older providers still require this field.");
  t.push('  thumbprint_list = ["6938fd4d98bab03faadb97b34396831e3780aea1", "1c58a3a8518e8759bf075b76b750d4f2df264fcd"]');
  t.push("}");
  t.push("");
  t.push('data "aws_iam_policy_document" "github_trust" {');
  t.push("  statement {");
  t.push('    actions = ["sts:AssumeRoleWithWebIdentity"]');
  t.push("    principals {");
  t.push('      type        = "Federated"');
  t.push("      identifiers = [aws_iam_openid_connect_provider.github.arn]");
  t.push("    }");
  t.push("    condition {");
  t.push('      test     = "StringEquals"');
  t.push('      variable = "token.actions.githubusercontent.com:aud"');
  t.push('      values   = ["sts.amazonaws.com"]');
  t.push("    }");
  t.push("    # Only this repo, and only the refs/environments that deploy. PRs and forks can never assume the role.");
  t.push("    condition {");
  t.push(`      test     = "${op}"`);
  t.push('      variable = "token.actions.githubusercontent.com:sub"');
  t.push("      values = [");
  for (const s of subs) t.push(`        "${s}",`);
  t.push("      ]");
  t.push("    }");
  t.push("  }");
  t.push("}");
  t.push("");
  t.push('resource "aws_iam_role" "github_actions" {');
  t.push(`  name                 = "${cfg.aws.roleName}"`);
  t.push("  assume_role_policy   = data.aws_iam_policy_document.github_trust.json");
  t.push("  max_session_duration = 3600");
  t.push("}");
  if (ecr || eks) {
    t.push("");
    t.push("# Least privilege: only what this pipeline does.");
    t.push('data "aws_iam_policy_document" "github_actions" {');
    if (ecr) {
      t.push("  statement {");
      t.push('    sid       = "EcrAuth"');
      t.push('    actions   = ["ecr:GetAuthorizationToken"]');
      t.push('    resources = ["*"]');
      t.push("  }");
      t.push("  statement {");
      t.push('    sid = "EcrPushThisRepo"');
      t.push("    actions = [");
      for (const a of [
        "ecr:BatchCheckLayerAvailability",
        "ecr:BatchGetImage",
        "ecr:CompleteLayerUpload",
        "ecr:DescribeImages",
        "ecr:GetDownloadUrlForLayer",
        "ecr:InitiateLayerUpload",
        "ecr:PutImage",
        "ecr:UploadLayerPart",
      ])
        t.push(`      "${a}",`);
      t.push("    ]");
      t.push(`    resources = ["arn:aws:ecr:${cfg.aws.region}:${cfg.aws.accountId}:repository/${cfg.imageName}"]`);
      t.push("  }");
    }
    if (eks) {
      t.push("  statement {");
      t.push('    sid       = "EksDescribe"');
      t.push('    actions   = ["eks:DescribeCluster"]');
      t.push(`    resources = ["arn:aws:eks:${cfg.aws.region}:${cfg.aws.accountId}:cluster/${cfg.clusterName}"]`);
      t.push("  }");
    }
    t.push("}");
    t.push("");
    t.push('resource "aws_iam_role_policy" "github_actions" {');
    t.push('  name   = "github-actions-least-privilege"');
    t.push("  role   = aws_iam_role.github_actions.id");
    t.push("  policy = data.aws_iam_policy_document.github_actions.json");
    t.push("}");
  }
  if (eks) {
    const namespaces = envList(cfg).length ? envList(cfg) : [cfg.imageName];
    if (cfg.deployMethod === "argocd" && !namespaces.includes("argocd")) namespaces.push("argocd");
    t.push("");
    t.push("# EKS access entry: Kubernetes RBAC for the role, scoped to the deploy namespaces (no aws-auth ConfigMap edits).");
    t.push('resource "aws_eks_access_entry" "github_actions" {');
    t.push(`  cluster_name  = "${cfg.clusterName}"`);
    t.push("  principal_arn = aws_iam_role.github_actions.arn");
    t.push("}");
    t.push("");
    t.push('resource "aws_eks_access_policy_association" "github_actions" {');
    t.push(`  cluster_name  = "${cfg.clusterName}"`);
    t.push("  principal_arn = aws_iam_role.github_actions.arn");
    t.push('  policy_arn    = "arn:aws:eks::aws:cluster-access-policy/AmazonEKSEditPolicy"');
    t.push("  access_scope {");
    t.push('    type       = "namespace"');
    t.push(`    namespaces = [${namespaces.map((n) => `"${n}"`).join(", ")}]`);
    t.push("  }");
    t.push("}");
  }
  return t.join("\n") + "\n";
}

/* ------------------------------------------------------------------ GCP */

function gcpCondition(cfg) {
  const refs = cloudRefs(cfg).map((r) => (r.endsWith("*") ? `assertion.ref.startsWith('${r.slice(0, -1)}')` : `assertion.ref == '${r}'`));
  const refExpr = refs.length > 1 ? `(${refs.join(" || ")})` : refs[0];
  return `assertion.repository == '${cfg.repo}' && ${refExpr}`;
}

function gcpGcloud(cfg) {
  const g = cfg.gcp;
  const saId = g.serviceAccount.split("@")[0];
  const principalSet = `principalSet://iam.googleapis.com/projects/${g.projectNumber}/locations/global/workloadIdentityPools/${g.pool}/attribute.repository/${cfg.repo}`;
  const l = [];
  l.push("# Workload Identity Federation for GitHub Actions. Generated by filipemotta.me/tools/gha-secure.");
  l.push("# No service account key is ever created: GitHub's OIDC token is exchanged for short-lived credentials.");
  l.push(`PROJECT_ID="${g.projectId}"`);
  l.push("");
  l.push("# 1. Workload identity pool");
  l.push(`gcloud iam workload-identity-pools create "${g.pool}" \\`);
  l.push('  --project="$PROJECT_ID" --location="global" \\');
  l.push('  --display-name="GitHub Actions"');
  l.push("");
  l.push("# 2. OIDC provider. attribute-condition rejects tokens from any other repository (and from other refs).");
  l.push(`gcloud iam workload-identity-pools providers create-oidc "${g.provider}" \\`);
  l.push(`  --project="$PROJECT_ID" --location="global" --workload-identity-pool="${g.pool}" \\`);
  l.push('  --display-name="GitHub OIDC" \\');
  l.push('  --issuer-uri="https://token.actions.githubusercontent.com" \\');
  l.push(
    '  --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.ref=assertion.ref,attribute.environment=assertion.environment" \\'
  );
  l.push(`  --attribute-condition="${gcpCondition(cfg)}"`);
  l.push("");
  l.push("# 3. Service account the workflow impersonates");
  l.push(`gcloud iam service-accounts create "${saId}" \\`);
  l.push('  --project="$PROJECT_ID" --display-name="GitHub Actions deployer"');
  l.push("");
  l.push("# 4. Only identities from this repository may impersonate it");
  l.push(`gcloud iam service-accounts add-iam-policy-binding "${g.serviceAccount}" \\`);
  l.push('  --project="$PROJECT_ID" \\');
  l.push('  --role="roles/iam.workloadIdentityUser" \\');
  l.push(`  --member="${principalSet}"`);
  if (cfg.registry === "gar") {
    l.push("");
    l.push("# 5. Push access to this Artifact Registry repository only");
    l.push(`gcloud artifacts repositories add-iam-policy-binding "${g.repository}" \\`);
    l.push(`  --project="$PROJECT_ID" --location="${g.region}" \\`);
    l.push(`  --member="serviceAccount:${g.serviceAccount}" \\`);
    l.push('  --role="roles/artifactregistry.writer"');
  }
  if (cfg.deployTarget === "gke") {
    l.push("");
    l.push("# 6. GKE deploys (narrow further with Kubernetes RBAC per namespace if needed)");
    l.push('gcloud projects add-iam-policy-binding "$PROJECT_ID" \\');
    l.push(`  --member="serviceAccount:${g.serviceAccount}" \\`);
    l.push('  --role="roles/container.developer"');
  }
  return l.join("\n") + "\n";
}

function gcpTerraform(cfg) {
  const g = cfg.gcp;
  const saId = g.serviceAccount.split("@")[0];
  const t = [];
  t.push("# Workload Identity Federation for GitHub Actions. Generated by filipemotta.me/tools/gha-secure.");
  t.push('resource "google_iam_workload_identity_pool" "github" {');
  t.push(`  project                   = "${g.projectId}"`);
  t.push(`  workload_identity_pool_id = "${g.pool}"`);
  t.push('  display_name              = "GitHub Actions"');
  t.push("}");
  t.push("");
  t.push('resource "google_iam_workload_identity_pool_provider" "github" {');
  t.push(`  project                            = "${g.projectId}"`);
  t.push("  workload_identity_pool_id          = google_iam_workload_identity_pool.github.workload_identity_pool_id");
  t.push(`  workload_identity_pool_provider_id = "${g.provider}"`);
  t.push('  display_name                       = "GitHub OIDC"');
  t.push("");
  t.push("  attribute_mapping = {");
  t.push('    "google.subject"        = "assertion.sub"');
  t.push('    "attribute.repository"  = "assertion.repository"');
  t.push('    "attribute.ref"         = "assertion.ref"');
  t.push('    "attribute.environment" = "assertion.environment"');
  t.push("  }");
  t.push("");
  t.push("  # Rejects tokens from any other repository (and from refs that never deploy).");
  t.push(`  attribute_condition = "${gcpCondition(cfg)}"`);
  t.push("");
  t.push("  oidc {");
  t.push('    issuer_uri = "https://token.actions.githubusercontent.com"');
  t.push("  }");
  t.push("}");
  t.push("");
  t.push('resource "google_service_account" "github" {');
  t.push(`  project      = "${g.projectId}"`);
  t.push(`  account_id   = "${saId}"`);
  t.push('  display_name = "GitHub Actions deployer"');
  t.push("}");
  t.push("");
  t.push("# Only identities from this repository may impersonate the service account.");
  t.push('resource "google_service_account_iam_member" "github_wif" {');
  t.push("  service_account_id = google_service_account.github.name");
  t.push('  role               = "roles/iam.workloadIdentityUser"');
  t.push(`  member             = "principalSet://iam.googleapis.com/\${google_iam_workload_identity_pool.github.name}/attribute.repository/${cfg.repo}"`);
  t.push("}");
  if (cfg.registry === "gar") {
    t.push("");
    t.push("# Push access to this Artifact Registry repository only.");
    t.push('resource "google_artifact_registry_repository_iam_member" "github_push" {');
    t.push(`  project    = "${g.projectId}"`);
    t.push(`  location   = "${g.region}"`);
    t.push(`  repository = "${g.repository}"`);
    t.push('  role       = "roles/artifactregistry.writer"');
    t.push('  member     = "serviceAccount:${google_service_account.github.email}"');
    t.push("}");
  }
  if (cfg.deployTarget === "gke") {
    t.push("");
    t.push("# GKE deploys. Narrow further with Kubernetes RBAC per namespace if needed.");
    t.push('resource "google_project_iam_member" "github_gke" {');
    t.push(`  project = "${g.projectId}"`);
    t.push('  role    = "roles/container.developer"');
    t.push('  member  = "serviceAccount:${google_service_account.github.email}"');
    t.push("}");
  }
  return t.join("\n") + "\n";
}

/* ------------------------------------------------------------------ checklist */

export const CHECKLIST_IDS = [
  "permissions",
  "oidc",
  "pinnedShas",
  "hardenRunner",
  "persistCredentials",
  "prSafe",
  "concurrency",
  "timeouts",
  "cache",
  "environments",
  "digest",
  "trivy",
  "sbom",
  "signing",
];

/** state: "on" (applied) | "off" (available but disabled) | "na" (does not apply to this pipeline). */
function checklist(cfg) {
  const jobs = planJobs(cfg);
  const cloud = jobs.some((j) => j.cloud);
  const deploying = cfg.deployTarget !== "none";
  const s = {
    permissions: "on",
    oidc: cloud ? "on" : "na",
    pinnedShas: "on",
    hardenRunner: cfg.hardenRunner ? "on" : "off",
    persistCredentials: "on",
    prSafe: "on",
    concurrency: "on",
    timeouts: "on",
    cache: cfg.lintTest || cfg.buildImage ? "on" : "na",
    environments: deploying ? (envList(cfg).length ? "on" : "off") : "na",
    digest: cfg.registry !== "none" ? "on" : "na",
    trivy: cfg.buildImage ? (cfg.trivy ? "on" : "off") : "na",
    sbom: cfg.buildImage ? (cfg.sbomSign ? "on" : "off") : "na",
    signing: cfg.buildImage ? (cfg.sbomSign && cfg.registry !== "none" ? "on" : "off") : "na",
  };
  return CHECKLIST_IDS.map((id) => ({ id, state: s[id] }));
}

/* ------------------------------------------------------------------ hand-off to /tools/iam-least-privilege */

export const IAM_TOOL_PATH = "/tools/iam-least-privilege";

/**
 * Query string that pre-fills the least-privilege IAM generator for this workflow, or null when the
 * workflow touches no cloud. Contract v=1, parsed by configFromQuery() in iamPolicy.js:
 *   v=1, from=gha      version and source marker
 *   c                  aws | gcp | both (aws if ECR or EKS, gcp if Artifact Registry or GKE)
 *   o, r               GitHub owner / repository
 *   sub                AWS OIDC subjects without "repo:OWNER/REPO:" (exactly the trust policy's sub list)
 *   ref                refs in the GCP WIF attribute condition
 *   role, acct, reg    AWS role name, account ID, region
 *   cl                 cluster name (deploy target)
 *   ecr, ns            ECR repository (image name), EKS namespaces for the access entry
 *   gp, gn, gr         GCP project ID, number, region
 *   pool, prov, gsa    WIF pool, provider, service account ID
 *   ar                 Artifact Registry repository
 *   g                  grants: ecrPush (registry ECR), eksDescribe (deploy EKS), garWriter (registry GAR), gkeDeveloper (deploy GKE)
 */
export function buildIamHandoff(input) {
  const { cfg } = normalizeConfig(input);
  const jobs = planJobs(cfg);
  const usesAws = jobs.some((j) => j.cloud === "aws");
  const usesGcp = jobs.some((j) => j.cloud === "gcp");
  if (!usesAws && !usesGcp) return null;
  const [owner, repo] = cfg.repo.split("/");
  const prefix = `repo:${cfg.repo}:`;
  const p = new URLSearchParams();
  p.set("v", "1");
  p.set("from", "gha");
  p.set("c", usesAws && usesGcp ? "both" : usesAws ? "aws" : "gcp");
  p.set("o", owner);
  p.set("r", repo);
  const grants = [];
  if (usesAws) {
    p.set("sub", subjectsFor(cfg, "aws").map((s) => s.slice(prefix.length)).join(","));
    p.set("role", cfg.aws.roleName);
    p.set("acct", cfg.aws.accountId);
    p.set("reg", cfg.aws.region);
  }
  if (usesGcp) {
    p.set("ref", cloudRefs(cfg).join(","));
    p.set("gp", cfg.gcp.projectId);
    p.set("gn", cfg.gcp.projectNumber);
    p.set("gr", cfg.gcp.region);
    p.set("pool", cfg.gcp.pool);
    p.set("prov", cfg.gcp.provider);
    p.set("gsa", cfg.gcp.serviceAccount.split("@")[0]);
  }
  if (cfg.deployTarget !== "none") p.set("cl", cfg.clusterName);
  if (cfg.registry === "ecr") {
    grants.push("ecrPush");
    p.set("ecr", cfg.imageName);
  }
  if (cfg.deployTarget === "eks") {
    grants.push("eksDescribe");
    // Same namespaces as the access entry in the AWS Terraform tab.
    const namespaces = envList(cfg).length ? envList(cfg) : [cfg.imageName];
    if (cfg.deployMethod === "argocd" && !namespaces.includes("argocd")) namespaces.push("argocd");
    p.set("ns", namespaces.join(","));
  }
  if (cfg.registry === "gar") {
    grants.push("garWriter");
    p.set("ar", cfg.gcp.repository);
  }
  if (cfg.deployTarget === "gke") grants.push("gkeDeveloper");
  p.set("g", grants.join(","));
  return p.toString();
}

/** Full /tools/iam-least-privilege link for this workflow, or null when no cloud is used. */
export function iamHandoffUrl(input) {
  const qs = buildIamHandoff(input);
  return qs ? `${IAM_TOOL_PATH}?${qs}` : null;
}

/* ------------------------------------------------------------------ entry */

export function generateGha(input) {
  const { cfg, invalid, warnings } = normalizeConfig(input);
  const jobs = planJobs(cfg);
  const usesAws = jobs.some((j) => j.cloud === "aws");
  const usesGcp = jobs.some((j) => j.cloud === "gcp");
  return {
    config: cfg,
    invalid,
    warnings,
    jobs: jobs.map((j) => j.id),
    usesAws,
    usesGcp,
    awsSubjects: usesAws ? subjectsFor(cfg, "aws") : [],
    workflow: workflowYaml(cfg),
    awsTrust: usesAws ? awsTrustPolicy(cfg) : "",
    awsTerraform: usesAws ? awsTerraform(cfg) : "",
    gcpGcloud: usesGcp ? gcpGcloud(cfg) : "",
    gcpTerraform: usesGcp ? gcpTerraform(cfg) : "",
    checklist: checklist(cfg),
  };
}
