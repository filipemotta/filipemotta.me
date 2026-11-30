// Least-privilege IAM policy generator for workloads on AWS and/or GCP.
// AWS: identity-based policy (one Sid per statement, minimal actions, resource-scoped ARNs,
// optional TLS / region / VPC endpoint conditions), trust policy for IRSA, EKS Pod Identity,
// GitHub Actions OIDC, EC2 or Lambda, Terraform and the Kubernetes ServiceAccount.
// GCP: predefined roles bound at the narrowest resource level, IAM Conditions where useful,
// Workload Identity Federation for GKE or GitHub Actions. Never long-lived keys.
// Pure, deterministic string builders. No React, no I/O.

export const CLOUDS = ["aws", "gcp", "both"];
export const AWS_IDENTITIES = ["irsa", "podIdentity", "githubOidc", "ec2", "lambda"];
export const GCP_IDENTITIES = ["gkeWif", "githubWif"];
export const GITHUB_SUBJECTS = ["branch", "environment"];
/** Extra subject mode: an explicit list of OIDC subjects (set by the GitHub Actions generator hand-off). */
export const GITHUB_SUBJECT_WORKFLOW = "workflow";

/**
 * Every IAM action the generator can emit, per service and access level.
 * Only real, documented action names. Anything not listed here can never appear in a policy.
 */
export const AWS_ACTIONS = {
  s3: {
    list: ["s3:ListBucket"],
    read: ["s3:GetObject"],
    write: ["s3:AbortMultipartUpload", "s3:PutObject"],
  },
  dynamodb: {
    read: ["dynamodb:BatchGetItem", "dynamodb:ConditionCheckItem", "dynamodb:DescribeTable", "dynamodb:GetItem", "dynamodb:Query", "dynamodb:Scan"],
    write: ["dynamodb:BatchWriteItem", "dynamodb:DeleteItem", "dynamodb:PutItem", "dynamodb:UpdateItem"],
    index: ["dynamodb:Query", "dynamodb:Scan"],
  },
  sqs: {
    send: ["sqs:GetQueueAttributes", "sqs:GetQueueUrl", "sqs:SendMessage"],
    consume: ["sqs:ChangeMessageVisibility", "sqs:DeleteMessage", "sqs:GetQueueAttributes", "sqs:GetQueueUrl", "sqs:ReceiveMessage"],
  },
  sns: { publish: ["sns:Publish"] },
  secretsmanager: { read: ["secretsmanager:DescribeSecret", "secretsmanager:GetSecretValue"] },
  ssm: { read: ["ssm:GetParameter", "ssm:GetParameters", "ssm:GetParametersByPath"] },
  kms: {
    decrypt: ["kms:Decrypt", "kms:DescribeKey"],
    encrypt: ["kms:DescribeKey", "kms:Encrypt", "kms:GenerateDataKey"],
  },
  ecr: {
    auth: ["ecr:GetAuthorizationToken"],
    pull: ["ecr:BatchCheckLayerAvailability", "ecr:BatchGetImage", "ecr:GetDownloadUrlForLayer"],
    push: ["ecr:BatchCheckLayerAvailability", "ecr:BatchGetImage", "ecr:CompleteLayerUpload", "ecr:InitiateLayerUpload", "ecr:PutImage", "ecr:UploadLayerPart"],
  },
  logs: { write: ["logs:CreateLogStream", "logs:PutLogEvents"] },
  // Only what `aws eks update-kubeconfig` needs. Kubernetes permissions come from an EKS access entry or RBAC, not IAM.
  eks: { describe: ["eks:DescribeCluster"] },
};

export const ACTION_ALLOWLIST = new Set(Object.values(AWS_ACTIONS).flatMap((levels) => Object.values(levels).flat()));

/** Actions that AWS only authorizes on Resource "*" (no resource-level permissions). */
export const RESOURCE_STAR_ACTIONS = new Set(["ecr:GetAuthorizationToken"]);

/** Real GCP predefined roles, per service and access level. */
export const GCP_ROLES = {
  gcs: { objectViewer: "roles/storage.objectViewer", objectCreator: "roles/storage.objectCreator", objectAdmin: "roles/storage.objectAdmin" },
  pubsub: { publisher: "roles/pubsub.publisher", subscriber: "roles/pubsub.subscriber" },
  secretmanager: { secretAccessor: "roles/secretmanager.secretAccessor" },
  artifactregistry: { reader: "roles/artifactregistry.reader", writer: "roles/artifactregistry.writer" },
  cloudsql: { client: "roles/cloudsql.client" },
  bigquery: { dataViewer: "roles/bigquery.dataViewer", dataEditor: "roles/bigquery.dataEditor" },
  gke: { developer: "roles/container.developer" },
};
export const GCP_ROLE_ALLOWLIST = new Set([...Object.values(GCP_ROLES).flatMap((r) => Object.values(r)), "roles/iam.workloadIdentityUser"]);

/**
 * The only GCP grants bound on the project instead of a resource, and why:
 * - cloudsql: Cloud SQL has no instance-level IAM policy; narrowed to one instance by an IAM Condition.
 * - gke: GKE IAM roles can only be granted on the project (there is no per-cluster IAM resource), and no
 *   IAM Condition narrows them to one cluster. Narrow further with Kubernetes RBAC inside the cluster.
 */
export const GCP_PROJECT_LEVEL_EXCEPTIONS = { cloudsql: "roles/cloudsql.client", gke: "roles/container.developer" };

/** Service catalog: cloud, access levels, default resource, and the extra field (if any) each grant supports. */
export const SERVICES = {
  s3: { cloud: "aws", levels: ["read", "write", "readwrite"], resource: "my-app-data", extra: "prefix" },
  dynamodb: { cloud: "aws", levels: ["read", "write", "readwrite"], resource: "orders", extra: "indexes" },
  sqs: { cloud: "aws", levels: ["send", "consume"], resource: "orders-events" },
  sns: { cloud: "aws", levels: ["publish"], resource: "order-created" },
  secretsmanager: { cloud: "aws", levels: ["read"], resource: "my-app/prod/" },
  ssm: { cloud: "aws", levels: ["read"], resource: "/my-app/prod" },
  kms: { cloud: "aws", levels: ["decrypt", "encrypt"], resource: "1234abcd-12ab-34cd-56ef-1234567890ab" },
  ecr: { cloud: "aws", levels: ["pull", "push"], resource: "my-app" },
  logs: { cloud: "aws", levels: ["write"], resource: "/my-app/app" },
  eks: { cloud: "aws", levels: ["describe"], resource: "my-cluster", extra: "namespaces" },
  gcs: { cloud: "gcp", levels: ["objectViewer", "objectCreator", "objectAdmin"], resource: "my-app-assets", extra: "prefix" },
  pubsub: { cloud: "gcp", levels: ["publisher", "subscriber"], resource: "orders" },
  secretmanager: { cloud: "gcp", levels: ["secretAccessor"], resource: "db-password" },
  artifactregistry: { cloud: "gcp", levels: ["reader", "writer"], resource: "containers" },
  cloudsql: { cloud: "gcp", levels: ["client"], resource: "orders-db" },
  bigquery: { cloud: "gcp", levels: ["dataViewer", "dataEditor"], resource: "analytics" },
  gke: { cloud: "gcp", levels: ["developer"], resource: "my-gke-cluster" },
};
export const AWS_SERVICES = Object.keys(SERVICES).filter((s) => SERVICES[s].cloud === "aws");
export const GCP_SERVICES = Object.keys(SERVICES).filter((s) => SERVICES[s].cloud === "gcp");

const RESOURCE_RX = {
  s3: /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/,
  dynamodb: /^[A-Za-z0-9_.-]{3,255}$/,
  sqs: /^[A-Za-z0-9_-]{1,75}(?:\.fifo)?$/,
  sns: /^[A-Za-z0-9_-]{1,251}(?:\.fifo)?$/,
  secretsmanager: /^[A-Za-z0-9/_+=.@-]{1,512}$/,
  ssm: /^\/[A-Za-z0-9_.\-/]{1,1000}$/,
  kms: /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|mrk-[0-9a-f]{32})$/,
  ecr: /^[a-z0-9]+(?:[._/-][a-z0-9]+)*$/,
  logs: /^[A-Za-z0-9_\-/.#]{1,512}$/,
  gcs: /^[a-z0-9][a-z0-9._-]{1,61}[a-z0-9]$/,
  pubsub: /^[A-Za-z][A-Za-z0-9._~%+-]{2,254}$/,
  secretmanager: /^[A-Za-z0-9_-]{1,255}$/,
  artifactregistry: /^[a-z][a-z0-9-]{0,62}$/,
  cloudsql: /^[a-z][a-z0-9-]{0,97}$/,
  bigquery: /^[A-Za-z0-9_]{1,1024}$/,
  eks: /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/,
  gke: /^[a-z](?:[-a-z0-9]{0,38}[a-z0-9])?$/,
};
const PREFIX_RX = /^[A-Za-z0-9!_.'()/-]{0,512}$/;

export const DEFAULT_GRANTS = [
  { id: 1, service: "s3", access: "read", resource: "my-app-data", prefix: "uploads/" },
  { id: 2, service: "dynamodb", access: "readwrite", resource: "orders", indexes: true },
  { id: 3, service: "sqs", access: "consume", resource: "orders-events" },
  { id: 4, service: "secretsmanager", access: "read", resource: "my-app/prod/" },
  { id: 5, service: "kms", access: "decrypt", resource: "1234abcd-12ab-34cd-56ef-1234567890ab" },
  { id: 6, service: "ecr", access: "pull", resource: "my-app" },
  { id: 7, service: "logs", access: "write", resource: "/my-app/app" },
  { id: 8, service: "gcs", access: "objectViewer", resource: "my-app-assets", prefix: "public/" },
  { id: 9, service: "pubsub", access: "subscriber", resource: "orders-sub" },
  { id: 10, service: "secretmanager", access: "secretAccessor", resource: "db-password" },
  { id: 11, service: "artifactregistry", access: "reader", resource: "containers" },
];

export const DEFAULT_CONFIG = {
  cloud: "aws",
  awsIdentity: "irsa",
  gcpIdentity: "gkeWif",
  roleName: "my-app",
  aws: { accountId: "123456789012", region: "us-east-1", clusterName: "my-cluster", oidcId: "A1B2C3D4E5F60718293A4B5C6D7E8F90" },
  k8s: { namespace: "my-app", serviceAccount: "my-app" },
  github: { owner: "filipemotta", repo: "my-app", subjectType: "branch", branch: "main", environment: "production" },
  gcp: {
    projectId: "my-gcp-project",
    projectNumber: "123456789012",
    region: "us-central1",
    clusterName: "my-gke-cluster",
    useGsa: false,
    gsaName: "my-app",
    pool: "github",
    provider: "github-actions",
  },
  options: { secureTransport: true, regionLock: true, vpceId: "", permissionsBoundary: false, boundaryName: "workload-boundary" },
  grants: DEFAULT_GRANTS,
};

const RX = {
  roleName: /^[\w+=,.@-]{1,64}$/,
  accountId: /^\d{12}$/,
  awsRegion: /^[a-z]{2}(?:-gov)?-[a-z]+-\d$/,
  clusterName: /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/,
  oidcId: /^[A-F0-9]{32}$/,
  namespace: /^[a-z0-9](?:[-a-z0-9]{0,61}[a-z0-9])?$/,
  serviceAccount: /^[a-z0-9](?:[-a-z0-9.]{0,251}[a-z0-9])?$/,
  ghOwner: /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/,
  ghRepo: /^[A-Za-z0-9_.-]{1,100}$/,
  ghBranch: /^[A-Za-z0-9._/-]{1,255}$/,
  ghEnv: /^[A-Za-z0-9_.-]{1,255}$/,
  projectId: /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/,
  projectNumber: /^\d{6,20}$/,
  gcpRegion: /^[a-z]+-[a-z]+\d+$/,
  gkeCluster: /^[a-z](?:[-a-z0-9]{0,38}[a-z0-9])?$/,
  gsaName: /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/,
  wifId: /^[a-z0-9-]{4,32}$/,
  vpceId: /^vpce-[0-9a-f]{8,17}$/,
  boundaryName: /^[\w+=,.@-]{1,128}$/,
};

// OIDC subjects (without the repo:OWNER/REPO: prefix) and refs accepted in "workflow" mode. Wildcards only as a trailing * on tags.
const SUBJECT_RX = /^(?:ref:refs\/heads\/[A-Za-z0-9._/-]{1,255}|ref:refs\/tags\/[A-Za-z0-9._/-]{1,254}\*?|environment:[A-Za-z0-9_.-]{1,255})$/;
const REF_RX = /^refs\/(?:heads\/[A-Za-z0-9._/-]{1,255}|tags\/[A-Za-z0-9._/-]{1,254}\*?)$/;
const MAX_LIST = 10;

const pick = (v, list, fallback) => (list.includes(v) ? v : fallback);
const bool = (v, fallback) => (typeof v === "boolean" ? v : fallback);
/** Array or comma-separated string -> trimmed, de-duplicated list. `bad` is true if any entry failed `re`. */
function listOf(value, re) {
  const raw = Array.isArray(value) ? value : String(value ?? "").split(",");
  const items = [...new Set(raw.map((x) => String(x ?? "").trim()).filter(Boolean))];
  const ok = items.filter((x) => re.test(x));
  return { list: ok.slice(0, MAX_LIST), bad: ok.length !== items.length };
}

/** A fresh grant for the "Add grant" button. */
export function newGrant(service, id) {
  const svc = SERVICES[service] || SERVICES.s3;
  const g = { id, service: SERVICES[service] ? service : "s3", access: svc.levels[0], resource: svc.resource };
  if (svc.extra === "prefix") g.prefix = "";
  if (svc.extra === "indexes") g.indexes = false;
  if (svc.extra === "namespaces") g.namespaces = "";
  return g;
}

/** Validates and normalizes raw form input. Invalid fields fall back to defaults and are listed in `invalid`. */
export function normalizeConfig(input = {}) {
  const d = DEFAULT_CONFIG;
  const invalid = [];
  const text = (field, value, re, fallback, transform = (x) => x) => {
    const v = transform(String(value ?? "").trim());
    if (re.test(v)) return v;
    invalid.push(field);
    return fallback;
  };
  const aws = { ...d.aws, ...(input.aws || {}) };
  const k8s = { ...d.k8s, ...(input.k8s || {}) };
  const gh = { ...d.github, ...(input.github || {}) };
  const gcp = { ...d.gcp, ...(input.gcp || {}) };
  const opt = { ...d.options, ...(input.options || {}) };
  const vpceRaw = String(opt.vpceId ?? "").trim();
  const awsSubs = listOf(gh.awsSubjects, SUBJECT_RX);
  const gcpRefs = listOf(gh.gcpRefs, REF_RX);
  if (awsSubs.bad || gcpRefs.bad) invalid.push("github.subjects");
  let subjectType = pick(gh.subjectType, [...GITHUB_SUBJECTS, GITHUB_SUBJECT_WORKFLOW], d.github.subjectType);
  if (subjectType === GITHUB_SUBJECT_WORKFLOW && !awsSubs.list.length && !gcpRefs.list.length) subjectType = d.github.subjectType;

  const cfg = {
    cloud: pick(input.cloud, CLOUDS, d.cloud),
    awsIdentity: pick(input.awsIdentity, AWS_IDENTITIES, d.awsIdentity),
    gcpIdentity: pick(input.gcpIdentity, GCP_IDENTITIES, d.gcpIdentity),
    roleName: text("roleName", input.roleName ?? d.roleName, RX.roleName, d.roleName),
    aws: {
      accountId: text("aws.accountId", aws.accountId, RX.accountId, d.aws.accountId),
      region: text("aws.region", aws.region, RX.awsRegion, d.aws.region),
      clusterName: text("aws.clusterName", aws.clusterName, RX.clusterName, d.aws.clusterName),
      oidcId: text("aws.oidcId", aws.oidcId, RX.oidcId, d.aws.oidcId, (x) => x.toUpperCase()),
    },
    k8s: {
      namespace: text("k8s.namespace", k8s.namespace, RX.namespace, d.k8s.namespace),
      serviceAccount: text("k8s.serviceAccount", k8s.serviceAccount, RX.serviceAccount, d.k8s.serviceAccount),
    },
    github: {
      owner: text("github.owner", gh.owner, RX.ghOwner, d.github.owner),
      repo: text("github.repo", gh.repo, RX.ghRepo, d.github.repo),
      subjectType,
      branch: text("github.branch", gh.branch, RX.ghBranch, d.github.branch, (x) => x.replace(/^refs\/heads\//, "")),
      environment: text("github.environment", gh.environment, RX.ghEnv, d.github.environment),
      awsSubjects: awsSubs.list,
      gcpRefs: gcpRefs.list,
    },
    gcp: {
      projectId: text("gcp.projectId", gcp.projectId, RX.projectId, d.gcp.projectId),
      projectNumber: text("gcp.projectNumber", gcp.projectNumber, RX.projectNumber, d.gcp.projectNumber),
      region: text("gcp.region", gcp.region, RX.gcpRegion, d.gcp.region),
      clusterName: text("gcp.clusterName", gcp.clusterName, RX.gkeCluster, d.gcp.clusterName),
      useGsa: bool(gcp.useGsa, d.gcp.useGsa),
      gsaName: text("gcp.gsaName", gcp.gsaName, RX.gsaName, d.gcp.gsaName),
      pool: text("gcp.pool", gcp.pool, RX.wifId, d.gcp.pool),
      provider: text("gcp.provider", gcp.provider, RX.wifId, d.gcp.provider),
    },
    options: {
      secureTransport: bool(opt.secureTransport, d.options.secureTransport),
      regionLock: bool(opt.regionLock, d.options.regionLock),
      vpceId: vpceRaw === "" ? "" : RX.vpceId.test(vpceRaw) ? vpceRaw : (invalid.push("options.vpceId"), ""),
      permissionsBoundary: bool(opt.permissionsBoundary, d.options.permissionsBoundary),
      boundaryName: text("options.boundaryName", opt.boundaryName, RX.boundaryName, d.options.boundaryName),
    },
    grants: [],
  };

  const rawGrants = Array.isArray(input.grants) ? input.grants : d.grants;
  rawGrants.forEach((raw, i) => {
    if (!raw || !SERVICES[raw.service]) return;
    const svc = SERVICES[raw.service];
    const id = raw.id ?? i + 1;
    let resource = String(raw.resource ?? "").trim();
    if (raw.service === "kms") {
      // Accept a key id or a full key ARN; keep only the key id.
      const m = resource.match(/^arn:aws[a-z-]*:kms:[a-z0-9-]+:\d{12}:key\/(.+)$/);
      if (m) resource = m[1];
      resource = resource.toLowerCase();
    }
    if (raw.service === "ssm" && resource.length > 1) resource = resource.replace(/\/+$/, "");
    if (!RESOURCE_RX[raw.service].test(resource)) {
      invalid.push(`grant.${id}.resource`);
      resource = svc.resource;
    }
    const g = { id, service: raw.service, access: pick(raw.access, svc.levels, svc.levels[0]), resource };
    if (svc.extra === "prefix") {
      const p = String(raw.prefix ?? "").trim().replace(/^\/+/, "");
      if (PREFIX_RX.test(p)) g.prefix = p && !p.endsWith("/") ? `${p}/` : p;
      else {
        invalid.push(`grant.${id}.prefix`);
        g.prefix = "";
      }
    }
    if (svc.extra === "indexes") g.indexes = bool(raw.indexes, false);
    if (svc.extra === "namespaces") {
      const ns = listOf(raw.namespaces, RX.namespace);
      if (ns.bad) invalid.push(`grant.${id}.namespaces`);
      g.namespaces = ns.list;
    }
    cfg.grants.push(g);
  });

  return { cfg, invalid };
}

/* ------------------------------------------------------------------ helpers */

const usesCloud = (cfg, c) => cfg.cloud === c || cfg.cloud === "both";
const pascal = (s) =>
  String(s)
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join("")
    .slice(0, 40);
const tfName = (s) =>
  String(s)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/^(\d)/, "_$1")
    .slice(0, 48) || "r";
const q = (s) => JSON.stringify(String(s));
const arr = (v) => (Array.isArray(v) ? v : [v]);
const uniq = (list) => [...new Set(list)];

const awsArns = (cfg) => {
  const { accountId: a, region: r } = cfg.aws;
  return {
    role: `arn:aws:iam::${a}:role/${cfg.roleName}`,
    boundary: `arn:aws:iam::${a}:policy/${cfg.options.boundaryName}`,
    eksIssuer: `oidc.eks.${r}.amazonaws.com/id/${cfg.aws.oidcId}`,
    eksProvider: `arn:aws:iam::${a}:oidc-provider/oidc.eks.${r}.amazonaws.com/id/${cfg.aws.oidcId}`,
    ghProvider: `arn:aws:iam::${a}:oidc-provider/token.actions.githubusercontent.com`,
    cluster: `arn:aws:eks:${r}:${a}:cluster/${cfg.aws.clusterName}`,
  };
};

export const githubSubject = (cfg) =>
  cfg.github.subjectType === "environment"
    ? `repo:${cfg.github.owner}/${cfg.github.repo}:environment:${cfg.github.environment}`
    : `repo:${cfg.github.owner}/${cfg.github.repo}:ref:refs/heads/${cfg.github.branch}`;

const isWorkflow = (cfg) => cfg.github.subjectType === GITHUB_SUBJECT_WORKFLOW;
/** Workflow mode: AWS subjects (fallback: the GCP refs). */
const workflowAwsSubjects = (cfg) => (cfg.github.awsSubjects.length ? cfg.github.awsSubjects : cfg.github.gcpRefs.map((r) => `ref:${r}`));
/** Workflow mode: GCP refs (fallback: the ref subjects of the AWS list). */
const workflowGcpRefs = (cfg) =>
  cfg.github.gcpRefs.length ? cfg.github.gcpRefs : cfg.github.awsSubjects.filter((s) => s.startsWith("ref:")).map((s) => s.slice(4));

/** Every `sub` claim the AWS trust policy accepts. */
export const githubSubjects = (cfg) =>
  isWorkflow(cfg) ? workflowAwsSubjects(cfg).map((s) => `repo:${cfg.github.owner}/${cfg.github.repo}:${s}`) : [githubSubject(cfg)];

/* ------------------------------------------------------------------ AWS identity policy */

/** One or more statements per grant. Each statement: { Sid, Effect, Action[], Resource[], Condition? } plus grant metadata. */
function grantStatements(cfg, g) {
  const { accountId: a, region: r } = cfg.aws;
  const A = AWS_ACTIONS;
  const name = pascal(g.resource) || "Resource";
  const out = [];
  const add = (sid, actions, resources, condition) => out.push({ sid, actions: uniq(actions), resources: arr(resources), condition, grantId: g.id });
  switch (g.service) {
    case "s3": {
      const bucket = `arn:aws:s3:::${g.resource}`;
      const objects = `${bucket}/${g.prefix || ""}*`;
      const reads = g.access === "read" || g.access === "readwrite";
      const writes = g.access === "write" || g.access === "readwrite";
      if (reads) add(`S3List${name}`, A.s3.list, bucket, g.prefix ? { StringLike: { "s3:prefix": [g.prefix, `${g.prefix}*`] } } : undefined);
      add(`S3${reads && writes ? "ReadWrite" : reads ? "Read" : "Write"}${name}`, [...(reads ? A.s3.read : []), ...(writes ? A.s3.write : [])], objects);
      break;
    }
    case "dynamodb": {
      const table = `arn:aws:dynamodb:${r}:${a}:table/${g.resource}`;
      const reads = g.access !== "write";
      const writes = g.access !== "read";
      add(`DynamoDb${reads && writes ? "ReadWrite" : reads ? "Read" : "Write"}${name}`, [...(reads ? A.dynamodb.read : []), ...(writes ? A.dynamodb.write : [])], table);
      if (g.indexes && reads) add(`DynamoDbIndexes${name}`, A.dynamodb.index, `${table}/index/*`);
      break;
    }
    case "sqs":
      add(`Sqs${g.access === "send" ? "Send" : "Consume"}${name}`, A.sqs[g.access], `arn:aws:sqs:${r}:${a}:${g.resource}`);
      break;
    case "sns":
      add(`SnsPublish${name}`, A.sns.publish, `arn:aws:sns:${r}:${a}:${g.resource}`);
      break;
    case "secretsmanager":
      // Secret ARNs end with a random 6-character suffix, so a name prefix needs a trailing *.
      add(`SecretsRead${name}`, A.secretsmanager.read, `arn:aws:secretsmanager:${r}:${a}:secret:${g.resource}*`);
      break;
    case "ssm": {
      const base = `arn:aws:ssm:${r}:${a}:parameter${g.resource}`;
      add(`SsmRead${name}`, A.ssm.read, g.resource === "/" ? `${base}*` : [base, `${base}/*`]);
      break;
    }
    case "kms":
      add(`Kms${g.access === "decrypt" ? "Decrypt" : "Encrypt"}${name}`, A.kms[g.access], `arn:aws:kms:${r}:${a}:key/${g.resource}`);
      break;
    case "ecr":
      add(`Ecr${g.access === "pull" ? "Pull" : "Push"}${name}`, A.ecr[g.access], `arn:aws:ecr:${r}:${a}:repository/${g.resource}`);
      break;
    case "logs":
      add(`LogsWrite${name}`, A.logs.write, `arn:aws:logs:${r}:${a}:log-group:${g.resource}:*`);
      break;
    case "eks":
      add(`EksDescribe${name}`, A.eks.describe, `arn:aws:eks:${r}:${a}:cluster/${g.resource}`);
      break;
    default:
  }
  return out;
}

/** Builds the identity-based policy as a list of normalized statements (used for JSON and Terraform). */
export function awsStatements(cfg) {
  const opt = cfg.options;
  const grants = cfg.grants.filter((g) => SERVICES[g.service].cloud === "aws");
  let raw = grants.flatMap((g) => grantStatements(cfg, g));
  if (grants.some((g) => g.service === "ecr")) {
    raw.unshift({ sid: "EcrGetAuthorizationToken", actions: AWS_ACTIONS.ecr.auth, resources: ["*"], grantId: null, star: true });
  }
  // Unique Sids (alphanumeric only, as IAM requires).
  const seen = new Map();
  raw = raw.map((st) => {
    const base = st.sid.replace(/[^A-Za-z0-9]/g, "");
    const n = (seen.get(base) || 0) + 1;
    seen.set(base, n);
    return { ...st, sid: n > 1 ? `${base}${n}` : base };
  });

  const statements = raw.map((st) => {
    const cond = {};
    const merge = (op, key, value) => {
      cond[op] = { ...(cond[op] || {}), [key]: value };
    };
    for (const [op, kv] of Object.entries(st.condition || {})) for (const [k, v] of Object.entries(kv)) merge(op, k, v);
    if (opt.regionLock) merge("StringEquals", "aws:RequestedRegion", cfg.aws.region);
    if (opt.vpceId && st.actions.some((x) => x.startsWith("s3:"))) merge("StringEquals", "aws:SourceVpce", opt.vpceId);
    return { Sid: st.sid, Effect: "Allow", Action: st.actions, Resource: st.resources, ...(Object.keys(cond).length ? { Condition: cond } : {}), _grantId: st.grantId };
  });

  if (opt.secureTransport && statements.length) {
    const scoped = statements.filter((s) => !s.Resource.includes("*"));
    if (scoped.length) {
      statements.push({
        Sid: "DenyInsecureTransport",
        Effect: "Deny",
        Action: uniq(scoped.flatMap((s) => s.Action)).sort(),
        Resource: uniq(scoped.flatMap((s) => s.Resource)),
        Condition: { Bool: { "aws:SecureTransport": "false" } },
        _grantId: null,
      });
    }
  }
  return statements;
}

const stripMeta = (statements) => statements.map(({ _grantId, ...s }) => ({ ...s, Action: s.Action.length === 1 ? s.Action[0] : s.Action, Resource: s.Resource.length === 1 ? s.Resource[0] : s.Resource }));

/* ------------------------------------------------------------------ AWS trust policy */

export function awsTrustDoc(cfg) {
  const arns = awsArns(cfg);
  const acct = cfg.aws.accountId;
  let st;
  switch (cfg.awsIdentity) {
    case "irsa":
      st = {
        Sid: "EksIrsaAssumeRoleWithWebIdentity",
        Effect: "Allow",
        Principal: { Federated: arns.eksProvider },
        Action: "sts:AssumeRoleWithWebIdentity",
        Condition: {
          StringEquals: {
            [`${arns.eksIssuer}:aud`]: "sts.amazonaws.com",
            [`${arns.eksIssuer}:sub`]: `system:serviceaccount:${cfg.k8s.namespace}:${cfg.k8s.serviceAccount}`,
          },
        },
      };
      break;
    case "podIdentity":
      st = {
        Sid: "EksPodIdentityAssumeRole",
        Effect: "Allow",
        Principal: { Service: "pods.eks.amazonaws.com" },
        Action: ["sts:AssumeRole", "sts:TagSession"],
        // EKS adds these session tags to every Pod Identity session (docs: pod-id-role, pod-id-abac),
        // so the role is only usable from this cluster, namespace and ServiceAccount.
        Condition: {
          StringEquals: {
            "aws:RequestTag/eks-cluster-arn": arns.cluster,
            "aws:RequestTag/kubernetes-namespace": cfg.k8s.namespace,
            "aws:RequestTag/kubernetes-service-account": cfg.k8s.serviceAccount,
          },
        },
      };
      break;
    case "githubOidc": {
      const subs = githubSubjects(cfg);
      const aud = { "token.actions.githubusercontent.com:aud": "sts.amazonaws.com" };
      // Workflow mode keeps the list form (same as the GitHub Actions generator); wildcards (tags v*) need StringLike.
      const subValue = isWorkflow(cfg) ? subs : subs[0];
      const wildcard = subs.some((x) => x.includes("*"));
      st = {
        Sid: "GitHubActionsAssumeRoleWithWebIdentity",
        Effect: "Allow",
        Principal: { Federated: arns.ghProvider },
        Action: "sts:AssumeRoleWithWebIdentity",
        Condition: wildcard
          ? { StringEquals: aud, StringLike: { "token.actions.githubusercontent.com:sub": subValue } }
          : { StringEquals: { ...aud, "token.actions.githubusercontent.com:sub": subValue } },
      };
      break;
    }
    case "ec2":
    case "lambda":
      st = {
        Sid: cfg.awsIdentity === "ec2" ? "Ec2AssumeRole" : "LambdaAssumeRole",
        Effect: "Allow",
        Principal: { Service: cfg.awsIdentity === "ec2" ? "ec2.amazonaws.com" : "lambda.amazonaws.com" },
        Action: "sts:AssumeRole",
        Condition: { StringEquals: { "aws:SourceAccount": acct } },
      };
      break;
    default:
  }
  return { Version: "2012-10-17", Statement: [st] };
}

/* ------------------------------------------------------------------ AWS Terraform */

function tfStatement(st, indent = "  ") {
  const i2 = indent + "  ";
  const l = [`${indent}statement {`, `${i2}sid    = ${q(st.Sid)}`, `${i2}effect = ${q(st.Effect)}`];
  l.push(`${i2}actions = [${arr(st.Action).map(q).join(", ")}]`);
  if (st.Principal) {
    for (const [type, ids] of Object.entries(st.Principal)) {
      l.push(`${i2}principals {`, `${i2}  type        = ${q(type)}`, `${i2}  identifiers = [${arr(ids).map(q).join(", ")}]`, `${i2}}`);
    }
  }
  if (st.Resource) {
    const res = arr(st.Resource);
    if (res.length === 1) l.push(`${i2}resources = [${q(res[0])}]`);
    else l.push(`${i2}resources = [`, ...res.map((r) => `${i2}  ${q(r)},`), `${i2}]`);
  }
  for (const [test, kv] of Object.entries(st.Condition || {})) {
    for (const [variable, values] of Object.entries(kv)) {
      l.push(`${i2}condition {`, `${i2}  test     = ${q(test)}`, `${i2}  variable = ${q(variable)}`, `${i2}  values   = [${arr(values).map(q).join(", ")}]`, `${i2}}`);
    }
  }
  l.push(`${indent}}`);
  return l.join("\n");
}

function awsTerraform(cfg, statements, trust) {
  const arns = awsArns(cfg);
  const id = cfg.awsIdentity;
  const t = [];
  t.push(`# Least-privilege role for ${cfg.roleName} (${id}). Generated by filipemotta.me/tools/iam-least-privilege`);
  t.push("# No access keys: credentials are short-lived and come from the role's trust policy.");
  if (id === "irsa") t.push(`# Requires the cluster's IAM OIDC provider: ${arns.eksProvider}`);
  if (id === "githubOidc") t.push(`# Requires the GitHub OIDC provider in the account: ${arns.ghProvider}`);
  t.push("");
  t.push('data "aws_iam_policy_document" "trust" {');
  t.push(tfStatement(trust.Statement[0]));
  t.push("}", "");
  if (statements.length) {
    t.push('data "aws_iam_policy_document" "permissions" {');
    t.push(statements.map((s) => tfStatement(s)).join("\n\n"));
    t.push("}", "");
  }
  t.push('resource "aws_iam_role" "workload" {');
  t.push(`  name                 = ${q(cfg.roleName)}`);
  t.push("  assume_role_policy   = data.aws_iam_policy_document.trust.json");
  t.push("  max_session_duration = 3600");
  if (cfg.options.permissionsBoundary) {
    t.push("  # Caps the maximum permissions of this role, whatever policies get attached later.");
    t.push(`  permissions_boundary = ${q(arns.boundary)}`);
  }
  t.push("}", "");
  if (statements.length) {
    t.push('resource "aws_iam_policy" "workload" {');
    t.push(`  name        = ${q(`${cfg.roleName}-least-privilege`)}`);
    t.push(`  description = ${q(`Least-privilege access for ${cfg.roleName}`)}`);
    t.push("  policy      = data.aws_iam_policy_document.permissions.json");
    t.push("}", "");
    t.push('resource "aws_iam_role_policy_attachment" "workload" {');
    t.push("  role       = aws_iam_role.workload.name");
    t.push("  policy_arn = aws_iam_policy.workload.arn");
    t.push("}");
  }
  if (id === "podIdentity") {
    t.push("", "# Binds the role to the ServiceAccount. Needs the eks-pod-identity-agent add-on on the cluster.");
    t.push("# The trust policy only accepts sessions EKS tags with this cluster ARN, namespace and ServiceAccount.");
    t.push('resource "aws_eks_pod_identity_association" "workload" {');
    t.push(`  cluster_name    = ${q(cfg.aws.clusterName)}`);
    t.push(`  namespace       = ${q(cfg.k8s.namespace)}`);
    t.push(`  service_account = ${q(cfg.k8s.serviceAccount)}`);
    t.push("  role_arn        = aws_iam_role.workload.arn");
    t.push("}");
  }
  cfg.grants
    .filter((g) => g.service === "eks")
    .forEach((g) => {
      const n = tfName(g.resource);
      t.push("", `# Kubernetes permissions on ${g.resource} do not come from IAM: eks:DescribeCluster only fetches the endpoint.`);
      t.push("# Use an EKS access entry + access policy (or Kubernetes RBAC). The aws-auth ConfigMap is legacy.");
      if (!g.namespaces.length) {
        t.push("# Add namespaces to the EKS grant to generate an access entry scoped to them.");
        return;
      }
      t.push(`resource "aws_eks_access_entry" ${q(n)} {`);
      t.push(`  cluster_name  = ${q(g.resource)}`);
      t.push("  principal_arn = aws_iam_role.workload.arn");
      t.push("}", "");
      t.push("# Edit rights only in these namespaces. Use AmazonEKSViewPolicy if the workload only reads.");
      t.push(`resource "aws_eks_access_policy_association" ${q(n)} {`);
      t.push(`  cluster_name  = ${q(g.resource)}`);
      t.push("  principal_arn = aws_iam_role.workload.arn");
      t.push('  policy_arn    = "arn:aws:eks::aws:cluster-access-policy/AmazonEKSEditPolicy"');
      t.push("  access_scope {");
      t.push('    type       = "namespace"');
      t.push(`    namespaces = [${g.namespaces.map(q).join(", ")}]`);
      t.push("  }");
      t.push(`  depends_on = [aws_eks_access_entry.${n}]`);
      t.push("}");
    });
  if (id === "ec2") {
    t.push("", 'resource "aws_iam_instance_profile" "workload" {');
    t.push(`  name = ${q(cfg.roleName)}`);
    t.push("  role = aws_iam_role.workload.name");
    t.push("}");
  }
  if (id === "lambda") {
    t.push("", "# Use aws_iam_role.workload.arn as the function's role (aws_lambda_function.role).");
  }
  return t.join("\n") + "\n";
}

function awsK8sYaml(cfg) {
  const arns = awsArns(cfg);
  const y = [];
  if (cfg.awsIdentity === "irsa") {
    y.push("# IRSA: the annotation tells the EKS pod identity webhook which role to assume.");
  } else {
    y.push("# EKS Pod Identity: no annotation needed, the aws_eks_pod_identity_association binds the role.");
  }
  y.push("apiVersion: v1", "kind: ServiceAccount", "metadata:", `  name: ${cfg.k8s.serviceAccount}`, `  namespace: ${cfg.k8s.namespace}`);
  if (cfg.awsIdentity === "irsa") y.push("  annotations:", `    eks.amazonaws.com/role-arn: ${arns.role}`);
  y.push("# Pods only need: spec.serviceAccountName: " + cfg.k8s.serviceAccount);
  return y.join("\n") + "\n";
}

/* ------------------------------------------------------------------ GCP */

export function gcpMember(cfg) {
  const g = cfg.gcp;
  if (g.useGsa) return `serviceAccount:${g.gsaName}@${g.projectId}.iam.gserviceaccount.com`;
  if (cfg.gcpIdentity === "gkeWif") {
    return `principal://iam.googleapis.com/projects/${g.projectNumber}/locations/global/workloadIdentityPools/${g.projectId}.svc.id.goog/subject/ns/${cfg.k8s.namespace}/sa/${cfg.k8s.serviceAccount}`;
  }
  return `principalSet://iam.googleapis.com/projects/${g.projectNumber}/locations/global/workloadIdentityPools/${g.pool}/attribute.repository/${cfg.github.owner}/${cfg.github.repo}`;
}

/** Who may impersonate the GSA (only when useGsa is on). */
function gsaImpersonator(cfg) {
  const g = cfg.gcp;
  if (cfg.gcpIdentity === "gkeWif") return `serviceAccount:${g.projectId}.svc.id.goog[${cfg.k8s.namespace}/${cfg.k8s.serviceAccount}]`;
  return `principalSet://iam.googleapis.com/projects/${g.projectNumber}/locations/global/workloadIdentityPools/${g.pool}/attribute.repository/${cfg.github.owner}/${cfg.github.repo}`;
}

/** Resource-level bindings. level: the narrowest resource that carries the binding. */
export function gcpBindings(cfg) {
  const g = cfg.gcp;
  const member = gcpMember(cfg);
  return cfg.grants
    .filter((gr) => SERVICES[gr.service].cloud === "gcp")
    .map((gr) => {
      const role = GCP_ROLES[gr.service][gr.access];
      const b = { grantId: gr.id, service: gr.service, role, member, resource: gr.resource, condition: null };
      switch (gr.service) {
        case "gcs":
          b.level = "bucket";
          if (gr.prefix) {
            b.condition = {
              title: `prefix-${tfName(gr.prefix).replace(/_/g, "-")}`.slice(0, 100),
              description: `Only objects under ${gr.prefix}`,
              expression: `resource.name.startsWith("projects/_/buckets/${gr.resource}/objects/${gr.prefix}")`,
            };
          }
          break;
        case "pubsub":
          b.level = gr.access === "publisher" ? "topic" : "subscription";
          break;
        case "secretmanager":
          b.level = "secret";
          break;
        case "artifactregistry":
          b.level = "repository";
          b.location = g.region;
          break;
        case "bigquery":
          b.level = "dataset";
          break;
        case "gke":
          // Documented exception: GKE roles exist only at project level (no per-cluster IAM, no IAM Condition for it).
          b.level = "project";
          break;
        case "cloudsql":
          // Cloud SQL has no instance-level IAM policy: bind on the project, narrowed to one instance by an IAM Condition.
          b.level = "project";
          b.condition = {
            title: `only-${gr.resource}`.slice(0, 100),
            description: `Only the Cloud SQL instance ${gr.resource}`,
            expression: `resource.type == "sqladmin.googleapis.com/Instance" && resource.name == "projects/${g.projectId}/instances/${gr.resource}"`,
          };
          break;
        default:
      }
      return b;
    });
}

const shq = (s) => `'${String(s).replace(/'/g, "'\\''")}'`;

function gcloudCondition(c) {
  return `--condition=${shq(`expression=${c.expression},title=${c.title},description=${c.description}`)}`;
}

function gcpGcloud(cfg, bindings) {
  const g = cfg.gcp;
  const P = g.projectId;
  const s = ["#!/usr/bin/env bash", "set -euo pipefail", `# Least-privilege bindings for ${cfg.roleName} on ${P}. No service account keys are created.`, ""];
  if (cfg.gcpIdentity === "gkeWif") {
    s.push("# 1) Workload Identity Federation for GKE must be enabled on the cluster (and its node pools: --workload-metadata=GKE_METADATA).");
    s.push(`gcloud container clusters update ${g.clusterName} --location=${g.region} --workload-pool=${P}.svc.id.goog --project=${P}`, "");
  } else {
    const cond = githubAttrCondition(cfg);
    s.push("# 1) Workload Identity pool + GitHub OIDC provider, restricted to one repository.");
    s.push(`gcloud iam workload-identity-pools create ${g.pool} --project=${P} --location=global --display-name="GitHub Actions"`);
    s.push(`gcloud iam workload-identity-pools providers create-oidc ${g.provider} \\`);
    s.push(`  --project=${P} --location=global --workload-identity-pool=${g.pool} \\`);
    s.push('  --issuer-uri="https://token.actions.githubusercontent.com" \\');
    s.push('  --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.ref=assertion.ref,attribute.environment=assertion.environment" \\');
    // Values are validated (no quotes, $ or backslashes), so double quotes are safe here.
    s.push(`  --attribute-condition="${cond}"`, "");
  }
  if (g.useGsa) {
    const gsa = `${g.gsaName}@${P}.iam.gserviceaccount.com`;
    s.push("# 2) Dedicated service account, impersonated through federation only (no keys).");
    s.push(`gcloud iam service-accounts create ${g.gsaName} --project=${P} --display-name=${shq(`${cfg.roleName} workload`)}`);
    s.push(`gcloud iam service-accounts add-iam-policy-binding ${gsa} --project=${P} \\`);
    s.push(`  --role=roles/iam.workloadIdentityUser --member=${shq(gsaImpersonator(cfg))}`, "");
  } else {
    s.push("# 2) Roles are granted directly to the federated principal: no Google service account, no keys.", "");
  }
  s.push("# 3) Resource-level bindings (narrowest scope available for each service).");
  if (!bindings.length) s.push("# No GCP grants added yet.");
  bindings.forEach((b) => {
    const m = `--member=${shq(b.member)} --role=${b.role}`;
    const c = b.condition ? ` \\\n  ${gcloudCondition(b.condition)}` : "";
    switch (b.level) {
      case "bucket":
        s.push(`gcloud storage buckets add-iam-policy-binding gs://${b.resource} \\\n  ${m}${c}`);
        break;
      case "topic":
        s.push(`gcloud pubsub topics add-iam-policy-binding ${b.resource} --project=${P} \\\n  ${m}`);
        break;
      case "subscription":
        s.push(`gcloud pubsub subscriptions add-iam-policy-binding ${b.resource} --project=${P} \\\n  ${m}`);
        break;
      case "secret":
        s.push(`gcloud secrets add-iam-policy-binding ${b.resource} --project=${P} \\\n  ${m}`);
        break;
      case "repository":
        s.push(`gcloud artifacts repositories add-iam-policy-binding ${b.resource} --location=${b.location} --project=${P} \\\n  ${m}`);
        break;
      case "dataset":
        // The bq IAM-binding command is documented for tables/views only; datasets use SQL DCL (GRANT ... ON SCHEMA).
        if (b.member.startsWith("serviceAccount:")) {
          s.push(`# BigQuery dataset ${b.resource}: SQL DCL grant (the bq IAM-binding command only covers tables and views).`);
          s.push(`bq query --use_legacy_sql=false \\\n  'GRANT \`${b.role}\` ON SCHEMA \`${P}\`.${b.resource} TO "${b.member}"'`);
        } else {
          s.push(`# BigQuery dataset ${b.resource}: grant ${b.role} to the federated principal with the`);
          s.push("# google_bigquery_dataset_iam_member resource in the Terraform tab (no verified CLI form for principal:// members).");
        }
        break;
      case "project":
        if (b.service === "gke") {
          s.push("# GKE roles only exist at project level (no per-cluster IAM). Narrow further with Kubernetes RBAC.");
          s.push(`gcloud projects add-iam-policy-binding ${P} \\\n  ${m}`);
        } else {
          s.push("# Cloud SQL has no instance-level IAM: project binding narrowed to one instance by an IAM Condition.");
          s.push(`gcloud projects add-iam-policy-binding ${P} \\\n  ${m}${c}`);
        }
        break;
      default:
    }
  });
  if (bindings.some((b) => b.level === "bucket" && b.condition)) {
    s.push("", "# IAM Conditions on buckets require uniform bucket-level access:");
    uniq(bindings.filter((b) => b.level === "bucket" && b.condition).map((b) => b.resource)).forEach((bk) => s.push(`# gcloud storage buckets update gs://${bk} --uniform-bucket-level-access`));
  }
  return s.join("\n") + "\n";
}

function githubAttrCondition(cfg) {
  const repo = `${cfg.github.owner}/${cfg.github.repo}`;
  if (isWorkflow(cfg)) {
    // Same shape as the GitHub Actions generator: repository + the refs that reach the cloud.
    const refs = workflowGcpRefs(cfg).map((r) => (r.endsWith("*") ? `assertion.ref.startsWith('${r.slice(0, -1)}')` : `assertion.ref == '${r}'`));
    const envs = cfg.github.awsSubjects.filter((s) => s.startsWith("environment:")).map((s) => `assertion.environment == '${s.slice(12)}'`);
    const parts = refs.length ? refs : envs;
    return `assertion.repository == '${repo}' && ${parts.length > 1 ? `(${parts.join(" || ")})` : parts[0]}`;
  }
  return cfg.github.subjectType === "environment"
    ? `assertion.repository == '${repo}' && assertion.environment == '${cfg.github.environment}'`
    : `assertion.repository == '${repo}' && assertion.ref == 'refs/heads/${cfg.github.branch}'`;
}

function tfCondition(c, indent = "  ") {
  return [`${indent}condition {`, `${indent}  title       = ${q(c.title)}`, `${indent}  description = ${q(c.description)}`, `${indent}  expression  = ${q(c.expression)}`, `${indent}}`].join("\n");
}

function gcpTerraform(cfg, bindings) {
  const g = cfg.gcp;
  const P = g.projectId;
  const t = [`# Least-privilege bindings for ${cfg.roleName} on ${P}. No service account keys are created.`, ""];
  t.push("locals {", `  project_id = ${q(P)}`);
  if (g.useGsa) t.push("  member     = \"serviceAccount:${google_service_account.workload.email}\"");
  else t.push(`  member     = ${q(gcpMember(cfg))}`);
  t.push("}", "");
  if (cfg.gcpIdentity === "githubWif") {
    t.push('resource "google_iam_workload_identity_pool" "github" {');
    t.push("  project                   = local.project_id");
    t.push(`  workload_identity_pool_id = ${q(g.pool)}`);
    t.push('  display_name              = "GitHub Actions"');
    t.push("}", "");
    t.push('resource "google_iam_workload_identity_pool_provider" "github" {');
    t.push("  project                            = local.project_id");
    t.push("  workload_identity_pool_id          = google_iam_workload_identity_pool.github.workload_identity_pool_id");
    t.push(`  workload_identity_pool_provider_id = ${q(g.provider)}`);
    t.push("  attribute_mapping = {");
    t.push('    "google.subject"        = "assertion.sub"');
    t.push('    "attribute.repository"  = "assertion.repository"');
    t.push('    "attribute.ref"         = "assertion.ref"');
    t.push('    "attribute.environment" = "assertion.environment"');
    t.push("  }");
    t.push(`  attribute_condition = ${q(githubAttrCondition(cfg))}`);
    t.push("  oidc {", '    issuer_uri = "https://token.actions.githubusercontent.com"', "  }");
    t.push("}", "");
  } else {
    t.push(`# Workload Identity Federation for GKE: cluster ${g.clusterName} needs workload_identity_config { workload_pool = "${P}.svc.id.goog" }.`, "");
  }
  if (g.useGsa) {
    t.push('resource "google_service_account" "workload" {');
    t.push("  project      = local.project_id");
    t.push(`  account_id   = ${q(g.gsaName)}`);
    t.push(`  display_name = ${q(`${cfg.roleName} workload`)}`);
    t.push("}", "");
    t.push('resource "google_service_account_iam_member" "workload_identity_user" {');
    t.push("  service_account_id = google_service_account.workload.name");
    t.push('  role               = "roles/iam.workloadIdentityUser"');
    t.push(`  member             = ${q(gsaImpersonator(cfg))}`);
    t.push("}", "");
  }
  const names = new Map();
  const rname = (b) => {
    const base = `${tfName(b.service)}_${tfName(b.resource)}_${tfName(b.role.split(".").pop())}`;
    const n = (names.get(base) || 0) + 1;
    names.set(base, n);
    return n > 1 ? `${base}_${n}` : base;
  };
  const block = (type, name, pairs, condition) => {
    const w = Math.max(...pairs.map(([key]) => key.length));
    t.push(`resource "${type}" "${name}" {`, ...pairs.map(([key, v]) => `  ${key.padEnd(w)} = ${v}`));
    if (condition) t.push(tfCondition(condition));
    t.push("}", "");
  };
  const PROJECT = ["project", "local.project_id"];
  bindings.forEach((b) => {
    const n = rname(b);
    const tail = [
      ["role", q(b.role)],
      ["member", "local.member"],
    ];
    switch (b.level) {
      case "bucket":
        block("google_storage_bucket_iam_member", n, [["bucket", q(b.resource)], ...tail], b.condition);
        break;
      case "topic":
        block("google_pubsub_topic_iam_member", n, [PROJECT, ["topic", q(b.resource)], ...tail]);
        break;
      case "subscription":
        block("google_pubsub_subscription_iam_member", n, [PROJECT, ["subscription", q(b.resource)], ...tail]);
        break;
      case "secret":
        block("google_secret_manager_secret_iam_member", n, [PROJECT, ["secret_id", q(b.resource)], ...tail]);
        break;
      case "repository":
        block("google_artifact_registry_repository_iam_member", n, [PROJECT, ["location", q(b.location)], ["repository", q(b.resource)], ...tail]);
        break;
      case "dataset":
        block("google_bigquery_dataset_iam_member", n, [PROJECT, ["dataset_id", q(b.resource)], ...tail]);
        break;
      case "project":
        if (b.service === "gke") {
          t.push(`# GKE roles only exist at project level (no per-cluster IAM resource). Cluster: ${b.resource}. Narrow with Kubernetes RBAC.`);
          block("google_project_iam_member", n, [PROJECT, ...tail]);
        } else {
          t.push("# Cloud SQL has no instance-level IAM: project binding narrowed to one instance by an IAM Condition.");
          block("google_project_iam_member", n, [PROJECT, ...tail], b.condition);
        }
        break;
      default:
    }
  });
  if (!bindings.length) t.push("# No GCP grants added yet.");
  return t.join("\n").replace(/\n+$/, "") + "\n";
}

function gcpK8sYaml(cfg) {
  const g = cfg.gcp;
  const y = [];
  y.push(g.useGsa ? "# The annotation lets this KSA impersonate the Google service account." : "# Direct federation: IAM grants target this KSA by namespace/name, no annotation needed.");
  y.push("apiVersion: v1", "kind: ServiceAccount", "metadata:", `  name: ${cfg.k8s.serviceAccount}`, `  namespace: ${cfg.k8s.namespace}`);
  if (g.useGsa) y.push("  annotations:", `    iam.gke.io/gcp-service-account: ${g.gsaName}@${g.projectId}.iam.gserviceaccount.com`);
  y.push("# Pods only need: spec.serviceAccountName: " + cfg.k8s.serviceAccount);
  return y.join("\n") + "\n";
}

/* ------------------------------------------------------------------ checklist & warnings */

export const CHECKLIST_IDS = ["noWildcardActions", "resourceScoped", "trustConditions", "tls", "regionLock", "vpce", "boundary", "noKeys", "gcpResourceLevel", "gcpConditions"];

function checklist(cfg, statements, bindings) {
  const aws = usesCloud(cfg, "aws");
  const gcp = usesCloud(cfg, "gcp");
  const hasS3 = cfg.grants.some((g) => g.service === "s3");
  const awsGrants = statements.length > 0;
  const s = {
    noWildcardActions: "on",
    resourceScoped: "on",
    trustConditions: aws || gcp ? "on" : "na",
    tls: aws && awsGrants ? (cfg.options.secureTransport ? "on" : "off") : "na",
    regionLock: aws && awsGrants ? (cfg.options.regionLock ? "on" : "off") : "na",
    vpce: aws && hasS3 ? (cfg.options.vpceId ? "on" : "off") : "na",
    boundary: aws ? (cfg.options.permissionsBoundary ? "on" : "off") : "na",
    noKeys: "on",
    gcpResourceLevel: gcp && bindings.length ? "on" : "na",
    gcpConditions: gcp && bindings.some((b) => b.condition) ? "on" : gcp && bindings.some((b) => b.service === "gcs") ? "off" : "na",
  };
  return CHECKLIST_IDS.map((id) => ({ id, state: s[id] }));
}

function warnings(cfg, statements, bindings) {
  const w = [];
  const aws = usesCloud(cfg, "aws");
  const gcp = usesCloud(cfg, "gcp");
  const awsGrants = aws ? cfg.grants.filter((g) => SERVICES[g.service].cloud === "aws") : [];
  if (aws && !awsGrants.length) w.push("noAwsGrants");
  if (gcp && !bindings.length) w.push("noGcpGrants");
  if (statements.some((s) => s.Resource.includes("*"))) w.push("resourceStarEcr");
  const decryptKeys = new Set(awsGrants.filter((g) => g.service === "kms" && g.access === "decrypt").map((g) => g.resource));
  if (awsGrants.some((g) => g.service === "kms" && g.access === "encrypt" && !decryptKeys.has(g.resource))) w.push("kmsEncryptOnly");
  if (awsGrants.some((g) => g.service === "secretsmanager") && !decryptKeys.size) w.push("secretsCmk");
  if (aws && cfg.options.vpceId && !awsGrants.some((g) => g.service === "s3")) w.push("vpceNoS3");
  if (aws && cfg.options.vpceId && cfg.awsIdentity === "githubOidc" && awsGrants.some((g) => g.service === "s3")) w.push("vpceGithub");
  if (bindings.some((b) => b.level === "bucket" && b.condition && b.role !== "roles/storage.objectCreator")) w.push("gcsPrefixList");
  if (bindings.some((b) => b.service === "cloudsql")) w.push("cloudsqlProject");
  if (bindings.some((b) => b.service === "gke")) w.push("gkeProject");
  if (awsGrants.some((g) => g.service === "eks")) w.push("eksRbac");
  if (gcp && !cfg.gcp.useGsa && bindings.length) w.push("gcpDirectPrincipal");
  return w;
}

/* ------------------------------------------------------------------ hand-off from /tools/gha-secure */

/**
 * Query-string contract, version 1. Written by buildIamHandoff() in ghaSecure.js, read by configFromQuery().
 *   v=1          contract version (anything else: the whole query is ignored)
 *   from=gha     source marker (required)
 *   c            cloud: aws | gcp | both
 *   o, r         GitHub owner and repository
 *   sub          AWS OIDC subjects without the "repo:OWNER/REPO:" prefix, comma-separated
 *                (ref:refs/heads/main, ref:refs/tags/v*, environment:staging, environment:production)
 *   ref          GitHub refs for the GCP WIF attribute condition, comma-separated (refs/heads/main, refs/tags/v*)
 *   role         AWS IAM role name       acct   AWS account ID        reg   AWS region
 *   cl           cluster name (EKS or GKE, follows the deploy target)
 *   ecr          ECR repository          ns     EKS namespaces for the access entry, comma-separated
 *   gp, gn, gr   GCP project ID, project number, region
 *   pool, prov   Workload identity pool and provider IDs
 *   gsa          Google service account ID (the part before @)
 *   ar           Artifact Registry repository
 *   g            grants, comma-separated: ecrPush, eksDescribe, garWriter, gkeDeveloper
 * Every value is validated; anything unknown or invalid is dropped (defaults apply) and nothing throws.
 */
export const HANDOFF_VERSION = "1";
export const HANDOFF_GRANTS = ["ecrPush", "eksDescribe", "garWriter", "gkeDeveloper"];
const HANDOFF_GRANT_RX = new RegExp(`^(?:${HANDOFF_GRANTS.join("|")})$`);

/** Parses a /tools/iam-least-privilege query string into a partial config. Empty object when absent or invalid. */
export function configFromQuery(search) {
  let p;
  try {
    p = search instanceof URLSearchParams ? search : new URLSearchParams(typeof search === "string" ? search : "");
  } catch {
    return {};
  }
  if (p.get("v") !== HANDOFF_VERSION || p.get("from") !== "gha") return {};
  const get = (key, re) => {
    const v = String(p.get(key) ?? "").trim();
    return v && v.length <= 1024 && re.test(v) ? v : undefined;
  };
  const out = { awsIdentity: "githubOidc", gcpIdentity: "githubWif" };
  const put = (group, key, value) => {
    if (value === undefined) return;
    if (group) out[group] = { ...(out[group] || {}), [key]: value };
    else out[key] = value;
  };
  const cloud = p.get("c");
  if (CLOUDS.includes(cloud)) out.cloud = cloud;
  put(null, "roleName", get("role", RX.roleName));
  put("aws", "accountId", get("acct", RX.accountId));
  put("aws", "region", get("reg", RX.awsRegion));
  put("aws", "clusterName", get("cl", RX.clusterName));
  put("github", "owner", get("o", RX.ghOwner));
  put("github", "repo", get("r", RX.ghRepo));
  const subs = listOf(p.get("sub"), SUBJECT_RX).list;
  const refs = listOf(p.get("ref"), REF_RX).list;
  if (subs.length || refs.length) {
    put("github", "subjectType", GITHUB_SUBJECT_WORKFLOW);
    put("github", "awsSubjects", subs);
    put("github", "gcpRefs", refs);
    const branch = [...refs, ...subs.map((s) => s.replace(/^ref:/, ""))].find((r) => r.startsWith("refs/heads/"));
    if (branch) put("github", "branch", branch.slice("refs/heads/".length));
  }
  put("gcp", "projectId", get("gp", RX.projectId));
  put("gcp", "projectNumber", get("gn", RX.projectNumber));
  put("gcp", "region", get("gr", RX.gcpRegion));
  put("gcp", "pool", get("pool", RX.wifId));
  put("gcp", "provider", get("prov", RX.wifId));
  put("gcp", "clusterName", get("cl", RX.gkeCluster));
  const gsa = get("gsa", RX.gsaName);
  if (gsa) {
    put("gcp", "useGsa", true);
    put("gcp", "gsaName", gsa);
  }
  if (p.has("g")) {
    const grants = [];
    const add = (g) => grants.push({ id: grants.length + 1, ...g });
    for (const name of listOf(p.get("g"), HANDOFF_GRANT_RX).list) {
      if (name === "ecrPush") add({ service: "ecr", access: "push", resource: get("ecr", RESOURCE_RX.ecr) ?? SERVICES.ecr.resource });
      if (name === "eksDescribe")
        add({ service: "eks", access: "describe", resource: get("cl", RESOURCE_RX.eks) ?? SERVICES.eks.resource, namespaces: listOf(p.get("ns"), RX.namespace).list.join(", ") });
      if (name === "garWriter") add({ service: "artifactregistry", access: "writer", resource: get("ar", RESOURCE_RX.artifactregistry) ?? SERVICES.artifactregistry.resource });
      if (name === "gkeDeveloper") add({ service: "gke", access: "developer", resource: get("cl", RESOURCE_RX.gke) ?? SERVICES.gke.resource });
    }
    out.grants = grants;
  }
  return out;
}

/** Shallow-merges a partial config (e.g. from configFromQuery) over a full one, group by group. */
export function mergeConfig(base, partial = {}) {
  const out = { ...base, ...partial };
  for (const key of ["aws", "k8s", "github", "gcp", "options"]) out[key] = { ...base[key], ...(partial[key] || {}) };
  return out;
}

/* ------------------------------------------------------------------ entry */

export function generateIam(input) {
  const { cfg, invalid } = normalizeConfig(input);
  const usesAws = usesCloud(cfg, "aws");
  const usesGcp = usesCloud(cfg, "gcp");
  const statements = usesAws ? awsStatements(cfg) : [];
  const trust = usesAws ? awsTrustDoc(cfg) : null;
  const bindings = usesGcp ? gcpBindings(cfg) : [];
  const policyDoc = { Version: "2012-10-17", Statement: stripMeta(statements) };
  const k8sAws = usesAws && (cfg.awsIdentity === "irsa" || cfg.awsIdentity === "podIdentity");
  const k8sGcp = usesGcp && cfg.gcpIdentity === "gkeWif";
  return {
    config: cfg,
    invalid,
    warnings: warnings(cfg, statements, bindings),
    usesAws,
    usesGcp,
    statements,
    bindings,
    awsPolicy: usesAws ? JSON.stringify(policyDoc, null, 2) + "\n" : "",
    awsTrust: usesAws ? JSON.stringify(trust, null, 2) + "\n" : "",
    awsTerraform: usesAws ? awsTerraform(cfg, stripMeta(statements), trust) : "",
    awsK8s: k8sAws ? awsK8sYaml(cfg) : "",
    gcpGcloud: usesGcp ? gcpGcloud(cfg, bindings) : "",
    gcpTerraform: usesGcp ? gcpTerraform(cfg, bindings) : "",
    gcpK8s: k8sGcp ? gcpK8sYaml(cfg) : "",
    checklist: checklist(cfg, statements, bindings),
    stats: {
      statements: statements.length,
      actions: uniq(statements.filter((s) => s.Effect === "Allow").flatMap((s) => s.Action)).length,
      bindings: bindings.length,
    },
  };
}
