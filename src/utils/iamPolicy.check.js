// Sanity checks for src/utils/iamPolicy.js. Run: node src/utils/iamPolicy.check.js
import {
  ACTION_ALLOWLIST,
  AWS_IDENTITIES,
  CLOUDS,
  DEFAULT_CONFIG,
  GCP_IDENTITIES,
  GCP_ROLE_ALLOWLIST,
  GITHUB_SUBJECTS,
  SERVICES,
  generateIam,
  normalizeConfig,
} from "./iamPolicy.js";

let failed = 0;
let passed = 0;
const failures = new Map();
function check(name, ok, detail = "") {
  if (ok) {
    passed++;
    return;
  }
  failed++;
  // Many combinations: print each distinct failure once (with the first detail) to keep the output readable.
  if (!failures.has(name)) {
    failures.set(name, 1);
    console.log(`FAIL  ${name}${detail ? ` (${detail})` : ""}`);
  } else failures.set(name, failures.get(name) + 1);
}

// Independent copy of the real IAM actions the generator may emit. Nothing else is allowed.
const ALLOWED_ACTIONS = new Set([
  "s3:ListBucket", "s3:GetObject", "s3:PutObject", "s3:AbortMultipartUpload",
  "dynamodb:BatchGetItem", "dynamodb:ConditionCheckItem", "dynamodb:DescribeTable", "dynamodb:GetItem", "dynamodb:Query", "dynamodb:Scan",
  "dynamodb:BatchWriteItem", "dynamodb:DeleteItem", "dynamodb:PutItem", "dynamodb:UpdateItem",
  "sqs:GetQueueAttributes", "sqs:GetQueueUrl", "sqs:SendMessage", "sqs:ChangeMessageVisibility", "sqs:DeleteMessage", "sqs:ReceiveMessage",
  "sns:Publish",
  "secretsmanager:DescribeSecret", "secretsmanager:GetSecretValue",
  "ssm:GetParameter", "ssm:GetParameters", "ssm:GetParametersByPath",
  "kms:Decrypt", "kms:DescribeKey", "kms:Encrypt", "kms:GenerateDataKey",
  "ecr:GetAuthorizationToken", "ecr:BatchCheckLayerAvailability", "ecr:BatchGetImage", "ecr:GetDownloadUrlForLayer",
  "ecr:CompleteLayerUpload", "ecr:InitiateLayerUpload", "ecr:PutImage", "ecr:UploadLayerPart",
  "logs:CreateLogStream", "logs:PutLogEvents",
]);
// Only these actions may ever be paired with Resource "*" (AWS offers no resource-level permission for them).
const STAR_OK = new Set(["ecr:GetAuthorizationToken"]);
const ALLOWED_ROLES = new Set([
  "roles/storage.objectViewer", "roles/storage.objectCreator", "roles/storage.objectAdmin",
  "roles/pubsub.publisher", "roles/pubsub.subscriber",
  "roles/secretmanager.secretAccessor",
  "roles/artifactregistry.reader", "roles/artifactregistry.writer",
  "roles/cloudsql.client",
  "roles/bigquery.dataViewer", "roles/bigquery.dataEditor",
  "roles/iam.workloadIdentityUser",
]);
// Resource-level IAM resource types the GCP output may use, plus the one project-level exception.
const GCP_TF_RESOURCE_LEVEL = [
  "google_storage_bucket_iam_member",
  "google_pubsub_topic_iam_member",
  "google_pubsub_subscription_iam_member",
  "google_secret_manager_secret_iam_member",
  "google_artifact_registry_repository_iam_member",
  "google_bigquery_dataset_iam_member",
  "google_service_account_iam_member",
];
const BANNED = [
  "aws_iam_access_key",
  "create-access-key",
  "AWS_SECRET_ACCESS_KEY",
  "aws_secret_access_key",
  "google_service_account_key",
  "service-accounts keys create",
  "credentials_json",
  "private_key",
  "AdministratorAccess",
  "roles/owner",
  "roles/editor",
];

check("module allowlist ⊆ independent allowlist", [...ACTION_ALLOWLIST].every((a) => ALLOWED_ACTIONS.has(a)), [...ACTION_ALLOWLIST].filter((a) => !ALLOWED_ACTIONS.has(a)).join(","));
check("module role allowlist ⊆ independent allowlist", [...GCP_ROLE_ALLOWLIST].every((r) => ALLOWED_ROLES.has(r)));

const parse = (name, text) => {
  try {
    return JSON.parse(text);
  } catch (e) {
    check(`${name} parses as JSON`, false, e.message);
    return null;
  }
};
const arr = (v) => (Array.isArray(v) ? v : [v]);

/** Grant pool: every service × every access level, with and without the extras. */
const GRANT_POOL = [];
let gid = 1;
for (const [service, svc] of Object.entries(SERVICES)) {
  for (const access of svc.levels) {
    GRANT_POOL.push({ id: gid++, service, access, resource: svc.resource });
    if (svc.extra === "prefix") GRANT_POOL.push({ id: gid++, service, access, resource: svc.resource, prefix: "team-a/reports" });
    if (svc.extra === "indexes") GRANT_POOL.push({ id: gid++, service, access, resource: svc.resource, indexes: true });
  }
}
const pubsubPublisher = { id: gid++, service: "pubsub", access: "publisher", resource: "orders-topic" };
const GRANT_SETS = [
  [],
  GRANT_POOL,
  GRANT_POOL.filter((g) => SERVICES[g.service].cloud === "aws"),
  GRANT_POOL.filter((g) => SERVICES[g.service].cloud === "gcp"),
  [{ id: 1, service: "kms", access: "encrypt", resource: "1234abcd-12ab-34cd-56ef-1234567890ab" }],
  [{ id: 1, service: "ecr", access: "push", resource: "team/app" }, { id: 2, service: "ecr", access: "pull", resource: "base" }],
  [{ id: 1, service: "s3", access: "write", resource: "bucket-one", prefix: "in/" }, pubsubPublisher],
  [{ id: 1, service: "ssm", access: "read", resource: "/app/prod/" }, { id: 2, service: "cloudsql", access: "client", resource: "orders-db" }],
  DEFAULT_CONFIG.grants,
];
const OPTION_SETS = [
  { secureTransport: true, regionLock: true, vpceId: "", permissionsBoundary: false },
  { secureTransport: false, regionLock: false, vpceId: "vpce-0abc1234def567890", permissionsBoundary: true },
  { secureTransport: true, regionLock: false, vpceId: "vpce-1a2b3c4d", permissionsBoundary: true },
];

let combos = 0;
for (const cloud of CLOUDS)
  for (const awsIdentity of AWS_IDENTITIES)
    for (const gcpIdentity of GCP_IDENTITIES)
      for (const useGsa of [false, true])
        for (const subjectType of GITHUB_SUBJECTS)
          for (const grants of GRANT_SETS)
            for (const options of OPTION_SETS) {
              combos++;
              const input = {
                ...DEFAULT_CONFIG,
                cloud,
                awsIdentity,
                gcpIdentity,
                github: { ...DEFAULT_CONFIG.github, subjectType },
                gcp: { ...DEFAULT_CONFIG.gcp, useGsa },
                options: { ...DEFAULT_CONFIG.options, ...options },
                grants,
              };
              const out = generateIam(input);
              const cfg = out.config;
              const tag = `${cloud}/${awsIdentity}/${gcpIdentity}/gsa=${useGsa}/${subjectType}/${grants.length}g`;
              const wantsAws = cloud !== "gcp";
              const wantsGcp = cloud !== "aws";
              check("no invalid fields for valid input", out.invalid.length === 0, `${tag}: ${out.invalid.join(",")}`);
              check("usesAws/usesGcp follow cloud", out.usesAws === wantsAws && out.usesGcp === wantsGcp, tag);

              const all = [out.awsPolicy, out.awsTrust, out.awsTerraform, out.awsK8s, out.gcpGcloud, out.gcpTerraform, out.gcpK8s].join("\n");
              for (const b of BANNED) check(`no long-lived credential / broad role: ${b}`, !all.includes(b), tag);

              /* ---------- AWS ---------- */
              if (wantsAws) {
                const policy = parse("identity policy", out.awsPolicy);
                const trust = parse("trust policy", out.awsTrust);
                if (policy) {
                  check("policy version 2012-10-17", policy.Version === "2012-10-17", tag);
                  const sids = new Set();
                  for (const st of policy.Statement) {
                    check("every statement has an alphanumeric Sid", typeof st.Sid === "string" && /^[A-Za-z0-9]+$/.test(st.Sid), `${tag}: ${st.Sid}`);
                    check("Sids are unique", !sids.has(st.Sid), `${tag}: ${st.Sid}`);
                    sids.add(st.Sid);
                    check("no NotAction / NotResource", !("NotAction" in st) && !("NotResource" in st), tag);
                    const actions = arr(st.Action);
                    const resources = arr(st.Resource);
                    check("statement has actions", actions.length > 0, `${tag}: ${st.Sid}`);
                    for (const a of actions) {
                      check('no Action "*"', a !== "*", tag);
                      check('no "service:*" or wildcard actions', !a.includes("*"), `${tag}: ${a}`);
                      check("action is in the explicit allowlist", ALLOWED_ACTIONS.has(a), `${tag}: ${a}`);
                    }
                    if (resources.includes("*")) {
                      check('Resource "*" only for allowlisted actions', actions.every((a) => STAR_OK.has(a)), `${tag}: ${st.Sid} ${actions.join(",")}`);
                      check('Resource "*" is never mixed with ARNs', resources.length === 1, tag);
                    }
                    for (const r of resources) check("resources are ARNs or the allowlisted *", r === "*" || r.startsWith("arn:aws:"), `${tag}: ${r}`);
                    if (st.Effect === "Allow" && options.regionLock) check("region lock on every Allow", st.Condition?.StringEquals?.["aws:RequestedRegion"] === cfg.aws.region, `${tag}: ${st.Sid}`);
                    if (st.Effect === "Allow" && options.vpceId && actions.some((a) => a.startsWith("s3:")))
                      check("S3 statements pinned to the VPC endpoint", st.Condition?.StringEquals?.["aws:SourceVpce"] === options.vpceId, tag);
                    if (st.Effect === "Allow" && actions.includes("s3:ListBucket")) check("ListBucket on the bucket ARN only", resources.every((r) => /^arn:aws:s3:::[^/]+$/.test(r)), tag);
                    if (actions.includes("s3:GetObject") && st.Effect === "Allow") check("GetObject on object ARNs only", resources.every((r) => r.includes("/")), tag);
                  }
                  const awsGrants = grants.filter((g) => SERVICES[g.service].cloud === "aws");
                  const deny = policy.Statement.find((s) => s.Sid === "DenyInsecureTransport");
                  if (options.secureTransport && awsGrants.length) {
                    check("TLS deny present", Boolean(deny) && deny.Effect === "Deny" && deny.Condition?.Bool?.["aws:SecureTransport"] === "false", tag);
                  } else check("no TLS deny when disabled / empty", !deny, tag);
                  const prefixed = awsGrants.find((g) => g.service === "s3" && g.prefix && g.access !== "write");
                  if (prefixed) {
                    const want = `${prefixed.prefix.replace(/\/?$/, "/")}*`;
                    const list = policy.Statement.find((s) => s.Effect === "Allow" && arr(s.Action).includes("s3:ListBucket") && arr(s.Condition?.StringLike?.["s3:prefix"] || []).includes(want));
                    check("S3 prefix → s3:prefix condition on ListBucket", Boolean(list), tag);
                  }
                  const hasEcr = awsGrants.some((g) => g.service === "ecr");
                  check("ecr:GetAuthorizationToken iff an ECR grant", hasEcr === policy.Statement.some((s) => arr(s.Action).includes("ecr:GetAuthorizationToken")), tag);
                  check("resourceStarEcr warning iff ECR", hasEcr === out.warnings.includes("resourceStarEcr"), tag);
                  check("every AWS grant produces a statement", awsGrants.length === 0 || policy.Statement.some((s) => s.Effect === "Allow"), tag);
                }
                if (trust) {
                  const st = trust.Statement[0];
                  check("trust has one statement with a Sid", trust.Statement.length === 1 && /^[A-Za-z0-9]+$/.test(st.Sid), tag);
                  check("trust has a Condition", st.Condition && Object.keys(st.Condition).length > 0, tag);
                  const acct = cfg.aws.accountId;
                  if (awsIdentity === "irsa") {
                    const issuer = `oidc.eks.${cfg.aws.region}.amazonaws.com/id/${cfg.aws.oidcId}`;
                    check("irsa: federated EKS OIDC provider", st.Principal?.Federated === `arn:aws:iam::${acct}:oidc-provider/${issuer}`, tag);
                    check("irsa: AssumeRoleWithWebIdentity", st.Action === "sts:AssumeRoleWithWebIdentity", tag);
                    check("irsa: aud", st.Condition.StringEquals?.[`${issuer}:aud`] === "sts.amazonaws.com", tag);
                    check("irsa: sub", st.Condition.StringEquals?.[`${issuer}:sub`] === `system:serviceaccount:${cfg.k8s.namespace}:${cfg.k8s.serviceAccount}`, tag);
                    check("irsa: SA annotation", out.awsK8s.includes(`eks.amazonaws.com/role-arn: arn:aws:iam::${acct}:role/${cfg.roleName}`), tag);
                  }
                  if (awsIdentity === "podIdentity") {
                    check("pod identity: service principal", st.Principal?.Service === "pods.eks.amazonaws.com", tag);
                    check("pod identity: AssumeRole + TagSession", JSON.stringify(arr(st.Action).sort()) === JSON.stringify(["sts:AssumeRole", "sts:TagSession"]), tag);
                    check("pod identity: SourceAccount", st.Condition.StringEquals?.["aws:SourceAccount"] === acct, tag);
                    check("pod identity: SourceArn = cluster", st.Condition.ArnEquals?.["aws:SourceArn"] === `arn:aws:eks:${cfg.aws.region}:${acct}:cluster/${cfg.aws.clusterName}`, tag);
                    check("pod identity: association in Terraform", out.awsTerraform.includes('resource "aws_eks_pod_identity_association"'), tag);
                    check("pod identity: no role-arn annotation", !out.awsK8s.includes("eks.amazonaws.com/role-arn"), tag);
                  }
                  if (awsIdentity === "githubOidc") {
                    const sub =
                      subjectType === "environment"
                        ? `repo:${cfg.github.owner}/${cfg.github.repo}:environment:${cfg.github.environment}`
                        : `repo:${cfg.github.owner}/${cfg.github.repo}:ref:refs/heads/${cfg.github.branch}`;
                    check("github: federated provider", st.Principal?.Federated === `arn:aws:iam::${acct}:oidc-provider/token.actions.githubusercontent.com`, tag);
                    check("github: aud", st.Condition.StringEquals?.["token.actions.githubusercontent.com:aud"] === "sts.amazonaws.com", tag);
                    check("github: exact sub (StringEquals, no wildcard)", st.Condition.StringEquals?.["token.actions.githubusercontent.com:sub"] === sub && !sub.includes("*"), tag);
                  }
                  if (awsIdentity === "ec2" || awsIdentity === "lambda") {
                    const svc = awsIdentity === "ec2" ? "ec2.amazonaws.com" : "lambda.amazonaws.com";
                    check(`${awsIdentity}: service principal`, st.Principal?.Service === svc, tag);
                    check(`${awsIdentity}: AssumeRole`, st.Action === "sts:AssumeRole", tag);
                    check(`${awsIdentity}: SourceAccount`, st.Condition.StringEquals?.["aws:SourceAccount"] === acct, tag);
                  }
                  if (awsIdentity === "ec2") check("ec2: instance profile", out.awsTerraform.includes('resource "aws_iam_instance_profile"'), tag);
                  check("k8s YAML only for EKS identities", Boolean(out.awsK8s) === (awsIdentity === "irsa" || awsIdentity === "podIdentity"), tag);
                }
                check("terraform: role + trust document", out.awsTerraform.includes('resource "aws_iam_role" "workload"') && out.awsTerraform.includes('data "aws_iam_policy_document" "trust"'), tag);
                check("terraform: boundary iff enabled", out.awsTerraform.includes("permissions_boundary") === Boolean(options.permissionsBoundary), tag);
                if (grants.some((g) => SERVICES[g.service].cloud === "aws"))
                  check("terraform: policy + attachment", out.awsTerraform.includes('resource "aws_iam_policy" "workload"') && out.awsTerraform.includes('resource "aws_iam_role_policy_attachment"'), tag);
                check("terraform: no wildcard actions", !/actions\s*=\s*\[[^\]]*"(\*|[a-z0-9-]+:\*)"/.test(out.awsTerraform), tag);
                check("terraform: braces balanced", (out.awsTerraform.match(/{/g) || []).length === (out.awsTerraform.match(/}/g) || []).length, tag);
              } else {
                check("no AWS output when GCP only", !out.awsPolicy && !out.awsTrust && !out.awsTerraform && !out.awsK8s, tag);
              }

              /* ---------- GCP ---------- */
              if (wantsGcp) {
                const gcpGrants = grants.filter((g) => SERVICES[g.service].cloud === "gcp");
                check("one binding per GCP grant", out.bindings.length === gcpGrants.length, tag);
                for (const b of out.bindings) {
                  check("GCP role in explicit allowlist", ALLOWED_ROLES.has(b.role), `${tag}: ${b.role}`);
                  if (b.level === "project") {
                    check("project-level only for Cloud SQL", b.service === "cloudsql" && b.role === "roles/cloudsql.client", `${tag}: ${b.service}`);
                    check("project-level binding narrowed by condition", Boolean(b.condition?.expression?.includes(`/instances/${b.resource}`)), tag);
                  } else check("binding is resource-level", ["bucket", "topic", "subscription", "secret", "repository", "dataset"].includes(b.level), `${tag}: ${b.level}`);
                  if (b.service === "gcs" && gcpGrants.find((g) => g.id === b.grantId)?.prefix)
                    check("GCS prefix → resource.name.startsWith condition", b.condition?.expression?.startsWith(`resource.name.startsWith("projects/_/buckets/${b.resource}/objects/`), tag);
                  if (b.service === "pubsub") check("pubsub level follows role", (b.role === "roles/pubsub.publisher") === (b.level === "topic"), tag);
                }
                const projectBindings = out.gcpTerraform.match(/resource "google_project_iam_member"/g) || [];
                check("terraform: project bindings only for Cloud SQL", projectBindings.length === out.bindings.filter((b) => b.service === "cloudsql").length, tag);
                const tfTypes = [...out.gcpTerraform.matchAll(/resource "(google_[a-z_]+_iam_[a-z]+)"/g)].map((m) => m[1]);
                for (const ty of tfTypes) check("terraform: IAM resource types are resource-level (or Cloud SQL project)", GCP_TF_RESOURCE_LEVEL.includes(ty) || ty === "google_project_iam_member", `${tag}: ${ty}`);
                check("terraform: no *_iam_binding / *_iam_policy (authoritative)", !/_iam_(binding|policy)"/.test(out.gcpTerraform), tag);
                const gcloudProject = (out.gcpGcloud.match(/gcloud projects add-iam-policy-binding/g) || []).length;
                check("gcloud: project bindings only for Cloud SQL", gcloudProject === out.bindings.filter((b) => b.service === "cloudsql").length, tag);
                const roles = [...(out.gcpGcloud + out.gcpTerraform).matchAll(/roles\/[A-Za-z.]+/g)].map((m) => m[0]);
                for (const r of roles) check("every role mentioned is allowlisted", ALLOWED_ROLES.has(r), `${tag}: ${r}`);

                const P = cfg.gcp.projectId;
                const N = cfg.gcp.projectNumber;
                const repo = `${cfg.github.owner}/${cfg.github.repo}`;
                const gke = `principal://iam.googleapis.com/projects/${N}/locations/global/workloadIdentityPools/${P}.svc.id.goog/subject/ns/${cfg.k8s.namespace}/sa/${cfg.k8s.serviceAccount}`;
                const gh = `principalSet://iam.googleapis.com/projects/${N}/locations/global/workloadIdentityPools/${cfg.gcp.pool}/attribute.repository/${repo}`;
                const gsa = `serviceAccount:${cfg.gcp.gsaName}@${P}.iam.gserviceaccount.com`;
                const expected = useGsa ? gsa : gcpIdentity === "gkeWif" ? gke : gh;
                for (const b of out.bindings) check("binding member matches identity type", b.member === expected, `${tag}: ${b.member}`);
                if (gcpIdentity === "gkeWif") {
                  if (!useGsa && out.bindings.length) check("gke: principal:// in gcloud", out.gcpGcloud.includes(gke), tag);
                  if (useGsa) {
                    check("gke+gsa: workloadIdentityUser for KSA", out.gcpGcloud.includes(`serviceAccount:${P}.svc.id.goog[${cfg.k8s.namespace}/${cfg.k8s.serviceAccount}]`), tag);
                    check("gke+gsa: KSA annotation", out.gcpK8s.includes(`iam.gke.io/gcp-service-account: ${cfg.gcp.gsaName}@${P}.iam.gserviceaccount.com`), tag);
                  } else check("gke direct: no annotation", !out.gcpK8s.includes("iam.gke.io/gcp-service-account"), tag);
                  check("gke: workload pool", out.gcpGcloud.includes(`--workload-pool=${P}.svc.id.goog`), tag);
                } else {
                  check("github wif: issuer", out.gcpTerraform.includes('issuer_uri = "https://token.actions.githubusercontent.com"'), tag);
                  check("github wif: attribute_condition pins repo", out.gcpTerraform.includes(`attribute_condition = "assertion.repository == '${repo}'`), tag);
                  check("github wif: no GKE YAML", out.gcpK8s === "", tag);
                  if (useGsa) check("github+gsa: principalSet impersonates GSA", out.gcpTerraform.includes(gh) && out.gcpTerraform.includes("roles/iam.workloadIdentityUser"), tag);
                }
                check("gcp terraform braces balanced", (out.gcpTerraform.match(/{/g) || []).length === (out.gcpTerraform.match(/}/g) || []).length, tag);
              } else {
                check("no GCP output when AWS only", !out.gcpGcloud && !out.gcpTerraform && !out.gcpK8s && out.bindings.length === 0, tag);
              }

              check("checklist: noKeys always on", out.checklist.find((c) => c.id === "noKeys")?.state === "on", tag);
            }

/* -------- targeted cases -------- */
const def = generateIam(DEFAULT_CONFIG);
check("default: no invalid fields", def.invalid.length === 0, def.invalid.join(","));
const defPolicy = JSON.parse(def.awsPolicy);
check("default: S3 object ARN keeps the prefix", defPolicy.Statement.some((s) => s.Resource === "arn:aws:s3:::my-app-data/uploads/*"));
check("default: secrets prefix ARN with trailing *", def.awsPolicy.includes("arn:aws:secretsmanager:us-east-1:123456789012:secret:my-app/prod/*"));
check("default: DynamoDB index ARN", def.awsPolicy.includes("table/orders/index/*"));

const kmsOnly = generateIam({ ...DEFAULT_CONFIG, grants: [{ id: 1, service: "kms", access: "encrypt", resource: "1234abcd-12ab-34cd-56ef-1234567890ab" }] });
check("kms encrypt without decrypt → warning", kmsOnly.warnings.includes("kmsEncryptOnly"));
const kmsBoth = generateIam({
  ...DEFAULT_CONFIG,
  grants: [
    { id: 1, service: "kms", access: "encrypt", resource: "1234abcd-12ab-34cd-56ef-1234567890ab" },
    { id: 2, service: "kms", access: "decrypt", resource: "arn:aws:kms:us-east-1:123456789012:key/1234abcd-12ab-34cd-56ef-1234567890ab" },
  ],
});
check("kms encrypt + decrypt (ARN input) → no warning", !kmsBoth.warnings.includes("kmsEncryptOnly") && kmsBoth.invalid.length === 0, kmsBoth.invalid.join(","));

const ssm = generateIam({ ...DEFAULT_CONFIG, grants: [{ id: 1, service: "ssm", access: "read", resource: "/app/prod/" }] });
check("ssm: path and children ARNs", ssm.awsPolicy.includes('"arn:aws:ssm:us-east-1:123456789012:parameter/app/prod"') && ssm.awsPolicy.includes('"arn:aws:ssm:us-east-1:123456789012:parameter/app/prod/*"'));

const bad = normalizeConfig({
  ...DEFAULT_CONFIG,
  roleName: "bad role!",
  aws: { accountId: "12" },
  k8s: { namespace: "Bad_NS" },
  options: { vpceId: "nope" },
  grants: [{ id: 7, service: "s3", access: "read", resource: "*", prefix: "a*b" }, { id: 8, service: "nope", access: "x", resource: "y" }],
});
check("invalid role name flagged", bad.invalid.includes("roleName"));
check("invalid account id flagged", bad.invalid.includes("aws.accountId"));
check("invalid namespace flagged", bad.invalid.includes("k8s.namespace"));
check("invalid VPC endpoint flagged and dropped", bad.invalid.includes("options.vpceId") && bad.cfg.options.vpceId === "");
check("wildcard bucket name rejected", bad.invalid.includes("grant.7.resource") && bad.cfg.grants[0].resource !== "*");
check("wildcard in prefix rejected", bad.invalid.includes("grant.7.prefix") && bad.cfg.grants[0].prefix === "");
check("unknown service dropped", bad.cfg.grants.length === 1);

const empty = generateIam({ ...DEFAULT_CONFIG, cloud: "both", grants: [] });
check("empty grants → warnings", empty.warnings.includes("noAwsGrants") && empty.warnings.includes("noGcpGrants"));

console.log(`\n${combos} combinations checked.`);
console.log(failed ? `\n${failed} FAILED (${failures.size} distinct), ${passed} passed` : `\nALL PASS: ${passed} passed, 0 failed`);
process.exit(failed ? 1 : 0);
