// Sanity checks for src/utils/ghaSecure.js. Run: node src/utils/ghaSecure.check.js
import { DEFAULT_CONFIG, DEPLOY_METHODS, DEPLOY_TARGETS, LANGUAGES, REGISTRIES, buildIamHandoff, generateGha, iamHandoffUrl, normalizeConfig } from "./ghaSecure.js";
import { DEFAULT_CONFIG as IAM_DEFAULT, configFromQuery, generateIam, mergeConfig } from "./iamPolicy.js";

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

// Independent copy of the verified pins: the generator must not use anything else.
const ALLOWED = {
  "actions/checkout": ["11bd71901bbe5b1630ceea73d27597364c9af683", "v4.2.2"],
  "actions/setup-node": ["49933ea5288caeca8642d1e84afbd3f7d6820020", "v4.4.0"],
  "actions/setup-python": ["a26af69be951a213d495a4c3e4e4022e16d87065", "v5.6.0"],
  "actions/setup-go": ["d35c59abb061a4a6fb18e82ac0862c26744d6ab5", "v5.5.0"],
  "actions/setup-java": ["c5195efecf7bdfc987ee8bae7a71cb8b11521c00", "v4.7.1"],
  "actions/cache": ["5a3ec84eff668545956fd18022155c47e93e2684", "v4.2.3"],
  "aws-actions/configure-aws-credentials": ["b47578312673ae6fa5b5096b330d9fbac3d116df", "v4.2.1"],
  "aws-actions/amazon-ecr-login": ["062b18b96a7aff071d4dc91bc00c4c1a7945b076", "v2.0.1"],
  "google-github-actions/auth": ["ba79af03959ebeac9769e648f473a284504d9193", "v2.1.10"],
  "google-github-actions/setup-gcloud": ["77e7a554d41e2ee56fc945c52dfd3f33d12def9a", "v2.1.4"],
  "google-github-actions/get-gke-credentials": ["d0cee45012069b163a631894b98904a9e6723729", "v2.3.3"],
  "docker/setup-buildx-action": ["b5ca514318bd6ebac0fb2aedd5d36ec1b5c232a2", "v3.10.0"],
  "docker/login-action": ["74a5d142397b4f367a81961eba4e8cd7edddf772", "v3.4.0"],
  "docker/build-push-action": ["263435318d21b8e681c14492fe198d362a7d2c83", "v6.18.0"],
  "docker/metadata-action": ["902fa8ec7d6ecbf8d84d538b9b233a880e428804", "v5.7.0"],
  "aquasecurity/trivy-action": ["57a97c7e7821a5776cebc9bb87c984fa69cba8f1", "0.35.0"],
  "anchore/sbom-action": ["e11c554f704a0b820cbf8c51673f6945e0731532", "v0.20.0"],
  "sigstore/cosign-installer": ["3454372f43399081ed03b604cb2d021dabca52bb", "v3.8.2"],
  "step-security/harden-runner": ["0634a2670c59f64b4a01f0f96f84700a4088b9f0", "v2.12.0"],
  "azure/setup-helm": ["b9e51907a09c216f16ebe8536097933489208112", "v4.3.0"],
  "azure/setup-kubectl": ["3e0aec4d80787158d308d7b364cb1b702e7feb7f", "v4.0.0"],
};
const ALLOWED_SHAS = new Set(Object.values(ALLOWED).map(([sha]) => sha));
const BANNED = [
  "aws-access-key-id",
  "aws-secret-access-key",
  "AWS_SECRET_ACCESS_KEY",
  "AWS_ACCESS_KEY_ID",
  "credentials_json",
  "GCP_SA_KEY",
  "GOOGLE_CREDENTIALS",
  "pull_request_target",
];

/** Splits the workflow into { header, jobs: { id: text } } using the generator's fixed 2-space layout. */
function splitJobs(y) {
  const lines = y.split("\n");
  const start = lines.indexOf("jobs:");
  const jobs = {};
  let cur = null;
  for (const line of lines.slice(start + 1)) {
    const m = /^  ([a-z0-9-]+):$/.exec(line);
    if (m) {
      cur = m[1];
      jobs[cur] = [];
    } else if (cur) jobs[cur].push(line);
  }
  return { header: lines.slice(0, start).join("\n"), jobs: Object.fromEntries(Object.entries(jobs).map(([k, v]) => [k, v.join("\n")])), hasJobs: start >= 0 };
}

function checkWorkflow(label, out) {
  const y = out.workflow;
  const cfg = out.config;
  check("workflow is a non-empty string ending in newline", typeof y === "string" && y.length > 200 && y.endsWith("\n"), label);
  check("no undefined/null/NaN leaked", !/undefined|\bnull\b|NaN|\[object Object\]/.test(y), label);
  check("no tabs, no trailing spaces", !y.includes("\t") && !/[ ]+$/m.test(y), label);
  check("indentation in steps of 2", y.split("\n").every((l) => l.match(/^ */)[0].length % 2 === 0), label);
  check("no social links", !/linkedin|twitter|x\.com/i.test(y + out.awsTrust + out.awsTerraform + out.gcpGcloud + out.gcpTerraform), label);
  for (const b of BANNED) check(`no ${b}`, !y.includes(b), label);
  check("no static secrets referenced (secrets.*)", !/\bsecrets\.[A-Za-z_]/.test(y), label);

  const { header, jobs, hasJobs } = splitJobs(y);
  check("has jobs:", hasJobs && Object.keys(jobs).length > 0, label);
  check("top-level permissions", /^permissions: (\{\}|$)/m.test(header) || /^permissions:\n  contents: read$/m.test(header), label);
  check("top-level concurrency with cancel-in-progress", /^concurrency:\n  group: .+\n  cancel-in-progress: .+$/m.test(header), label);
  check("triggers include on:", /^on:$/m.test(header), label);
  check("push trigger present when configured", !cfg.triggers.push || /^  push:\n(    tags: .*\n)?    branches: \[main\]/m.test(header), label);
  check("tags trigger present when configured", !cfg.triggers.tags || /tags: \["v\*"\]/.test(header), label);
  check("pull_request trigger iff configured", cfg.triggers.pullRequest === /^  pull_request:$/m.test(header), label);
  check("job ids match plan", JSON.stringify(Object.keys(jobs)) === JSON.stringify(out.jobs), `${label}: ${Object.keys(jobs)} vs ${out.jobs}`);

  for (const [id, text] of Object.entries(jobs)) {
    const usesCloudAuth = /configure-aws-credentials@|google-github-actions\/auth@/.test(text);
    const idToken = /^\s+id-token: write$/m.test(text);
    check("every job has permissions:", /^    permissions:$/m.test(text), `${label}/${id}`);
    check("every job has timeout-minutes:", /^    timeout-minutes: \d+$/m.test(text), `${label}/${id}`);
    check("id-token: write only (and always) on cloud-auth jobs", usesCloudAuth === idToken, `${label}/${id}`);
    check("no packages/security-events write (unused)", !/(packages|security-events): write/.test(text), `${label}/${id}`);
    check("no contents: write", !/contents: write/.test(text), `${label}/${id}`);
    if (usesCloudAuth) check("cloud jobs guarded against pull_request", /^    if: github\.event_name != 'pull_request'/m.test(text), `${label}/${id}`);
    if (/actions\/checkout@/.test(text)) check("checkout uses persist-credentials: false", /persist-credentials: false/.test(text), `${label}/${id}`);
    if (cfg.hardenRunner) {
      const firstUses = /^\s+uses: (\S+)@/m.exec(text.split("steps:")[1] || "");
      check("harden-runner is the first step", firstUses && firstUses[1] === "step-security/harden-runner", `${label}/${id}`);
    } else check("no harden-runner when disabled", !text.includes("harden-runner"), `${label}/${id}`);
    if (id.startsWith("deploy-")) check("deploy job uses environment", new RegExp(`^    environment:\\n      name: ${id.slice(7)}$`, "m").test(text), `${label}/${id}`);
    if (id.startsWith("deploy")) {
      check("deploy job guarded against pull_request", /^    if: github\.event_name != 'pull_request'/m.test(text), `${label}/${id}`);
      if (out.jobs.includes("publish")) check("deploy uses image digest", text.includes("needs.publish.outputs.digest") && /needs: \[publish/.test(text), `${label}/${id}`);
    }
  }

  // AWS / GCP auth shape.
  if (/configure-aws-credentials@/.test(y)) {
    check("AWS auth uses role-to-assume", /role-to-assume: \$\{\{ env\.AWS_ROLE_ARN \}\}/.test(y), label);
    check("AWS role ARN well formed", new RegExp(`AWS_ROLE_ARN: arn:aws:iam::\\d{12}:role/${cfg.aws.roleName}`).test(y), label);
  }
  if (/google-github-actions\/auth@/.test(y)) {
    check("GCP auth uses workload_identity_provider + service_account", /workload_identity_provider: /.test(y) && /service_account: /.test(y), label);
    check("GCP WIF provider path well formed", /GCP_WIF_PROVIDER: projects\/\d+\/locations\/global\/workloadIdentityPools\/[a-z0-9-]+\/providers\/[a-z0-9-]+$/m.test(y), label);
  }
  if (cfg.trivy) check("Trivy fails on CRITICAL,HIGH", /severity: CRITICAL,HIGH/.test(y) && /exit-code: "1"/.test(y), label);
  if (cfg.lintTest) check("dependency cache configured", /cache: (npm|pip|maven|true)|type=gha/.test(y), label);

  // Pinning.
  const uses = [...y.matchAll(/^\s+uses: (.+)$/gm)].map((m) => m[1]);
  check("has at least one uses:", uses.length > 0, label);
  for (const u of uses) {
    const m = /^([\w.-]+\/[\w.-]+)@(\S+)(?: # (\S+))?$/.exec(u);
    check("uses: has owner/repo@ref", Boolean(m), `${label}: ${u}`);
    if (!m) continue;
    const [, action, ref, version] = m;
    check("uses: pinned to 40-hex SHA or <pin-sha>", /^[0-9a-f]{40}$/.test(ref) || ref === "<pin-sha>", `${label}: ${u}`);
    if (ref === "<pin-sha>") continue;
    check("uses: SHA is in the verified list", ALLOWED_SHAS.has(ref), `${label}: ${u}`);
    check("uses: SHA belongs to that action", ALLOWED[action] && ALLOWED[action][0] === ref, `${label}: ${u}`);
    check("uses: trailing # version comment matches", ALLOWED[action] && ALLOWED[action][1] === version, `${label}: ${u}`);
  }
}

function checkClouds(label, out) {
  const cfg = out.config;
  const usesAws = cfg.registry === "ecr" || cfg.deployTarget === "eks";
  const usesGcp = cfg.registry === "gar" || cfg.deployTarget === "gke";
  check("usesAws matches selections", out.usesAws === usesAws, label);
  check("usesGcp matches selections", out.usesGcp === usesGcp, label);
  check("AWS outputs present iff AWS used", Boolean(out.awsTrust && out.awsTerraform) === usesAws, label);
  check("GCP outputs present iff GCP used", Boolean(out.gcpGcloud && out.gcpTerraform) === usesGcp, label);

  if (usesAws) {
    let p = null;
    try {
      p = JSON.parse(out.awsTrust);
    } catch (e) {
      check("trust policy is valid JSON", false, `${label}: ${e.message}`);
    }
    if (p) {
      const st = p.Statement[0];
      const cond = st.Condition;
      const subOp = Object.keys(cond).find((op) => cond[op]["token.actions.githubusercontent.com:sub"]);
      const subs = subOp ? [].concat(cond[subOp]["token.actions.githubusercontent.com:sub"]) : [];
      check("trust policy: federated GitHub OIDC provider", st.Principal.Federated === `arn:aws:iam::${cfg.aws.accountId}:oidc-provider/token.actions.githubusercontent.com`, label);
      check("trust policy: AssumeRoleWithWebIdentity", st.Action === "sts:AssumeRoleWithWebIdentity", label);
      check("trust policy: aud sts.amazonaws.com", cond.StringEquals["token.actions.githubusercontent.com:aud"] === "sts.amazonaws.com", label);
      check("trust policy: has sub condition", subs.length > 0, label);
      check("trust policy: every sub is scoped to the repo", subs.every((s) => s.startsWith(`repo:${cfg.repo}:`)), `${label}: ${subs}`);
      check("trust policy: wildcard subs use StringLike", !subs.some((s) => s.includes("*")) || subOp === "StringLike", label);
      check("trust policy: no repo-wide wildcard", !subs.some((s) => s === `repo:${cfg.repo}:*`), label);
      check("trust policy: never trusts pull_request", !subs.some((s) => s.includes("pull_request")), label);
      for (const env of ["staging", "production"]) {
        const expected = cfg.deployTarget === "eks" && cfg.environments[env];
        check(`trust policy: environment:${env} iff EKS deploys there`, subs.includes(`repo:${cfg.repo}:environment:${env}`) === expected, `${label}: ${subs}`);
      }
      if (cfg.registry === "ecr" && cfg.triggers.push) check("trust policy: publish on main", subs.includes(`repo:${cfg.repo}:ref:refs/heads/main`), label);
      if (cfg.registry === "ecr" && cfg.triggers.tags) check("trust policy: publish on tags", subs.includes(`repo:${cfg.repo}:ref:refs/tags/v*`), label);
      check("trust policy matches awsSubjects", JSON.stringify(subs) === JSON.stringify(out.awsSubjects), label);
    }
    check("AWS terraform: OIDC provider", out.awsTerraform.includes('resource "aws_iam_openid_connect_provider" "github"'), label);
    check("AWS terraform: role", out.awsTerraform.includes('resource "aws_iam_role" "github_actions"'), label);
    check("AWS terraform: sub values match", out.awsSubjects.every((s) => out.awsTerraform.includes(`"${s}",`)), label);
    check("AWS terraform: balanced braces", (out.awsTerraform.match(/\{/g) || []).length === (out.awsTerraform.match(/\}/g) || []).length, label);
  }
  if (usesGcp) {
    const cond = `assertion.repository == '${cfg.repo}'`;
    check("GCP terraform: pool", out.gcpTerraform.includes('resource "google_iam_workload_identity_pool" "github"'), label);
    check("GCP terraform: provider", out.gcpTerraform.includes('resource "google_iam_workload_identity_pool_provider" "github"'), label);
    check("GCP terraform: attribute_mapping", /attribute_mapping = \{[\s\S]*"attribute\.repository"\s+= "assertion\.repository"/.test(out.gcpTerraform), label);
    check("GCP terraform: attribute_condition with repo", new RegExp(`attribute_condition = ".*${cond.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}`).test(out.gcpTerraform), label);
    check("GCP terraform: workloadIdentityUser via principalSet", /roles\/iam\.workloadIdentityUser[\s\S]*principalSet:\/\/iam\.googleapis\.com\/.*\/attribute\.repository\//.test(out.gcpTerraform), label);
    check("GCP terraform: balanced braces", (out.gcpTerraform.match(/\{/g) || []).length === (out.gcpTerraform.match(/\}/g) || []).length, label);
    check("GCP gcloud: attribute-condition with repo", out.gcpGcloud.includes(`--attribute-condition="${cond}`), label);
    check("GCP gcloud: principalSet binding", out.gcpGcloud.includes(`attribute.repository/${cfg.repo}"`), label);
    check("GCP: no service account keys created", !/service-accounts keys create|google_service_account_key/.test(out.gcpGcloud + out.gcpTerraform), label);
  }
}

function checkChecklist(label, out) {
  const states = Object.fromEntries(out.checklist.map((c) => [c.id, c.state]));
  check("checklist states valid", out.checklist.every((c) => ["on", "off", "na"].includes(c.state)), label);
  check("checklist: harden-runner reflects toggle", states.hardenRunner === (out.config.hardenRunner ? "on" : "off"), label);
  check("checklist: oidc on iff cloud used", (states.oidc === "on") === (out.usesAws || out.usesGcp), label);
  check("checklist: signing only with registry", states.signing !== "on" || out.config.registry !== "none", label);
}

/** buildIamHandoff -> configFromQuery -> generateIam must reproduce this workflow's identity, subjects and grants. */
function checkHandoff(label, input, out) {
  const cfg = out.config;
  const qs = buildIamHandoff(input);
  const usesAws = cfg.registry === "ecr" || cfg.deployTarget === "eks";
  const usesGcp = cfg.registry === "gar" || cfg.deployTarget === "gke";
  if (!usesAws && !usesGcp) {
    check("handoff: none when no cloud is used", qs === null && iamHandoffUrl(input) === null, label);
    return;
  }
  check("handoff: query string present", typeof qs === "string" && qs.startsWith("v=1&from=gha&"), label);
  check("handoff: url targets the IAM tool", iamHandoffUrl(input) === `/tools/iam-least-privilege?${qs}`, label);
  check("handoff: no social links", !/linkedin|twitter|x\.com/i.test(qs), label);
  const partial = configFromQuery(qs);
  const iam = generateIam(mergeConfig(IAM_DEFAULT, partial));
  const ic = iam.config;
  check("handoff: IAM config fully valid", iam.invalid.length === 0, `${label}: ${iam.invalid}`);
  check("handoff: cloud", ic.cloud === (usesAws && usesGcp ? "both" : usesAws ? "aws" : "gcp"), `${label}: ${ic.cloud}`);
  check("handoff: owner/repo", `${ic.github.owner}/${ic.github.repo}` === cfg.repo, label);
  check("handoff: workflow subject mode", ic.github.subjectType === "workflow", label);

  if (usesAws) {
    check("handoff: AWS identity = GitHub OIDC", ic.awsIdentity === "githubOidc", label);
    check("handoff: role name / account / region", ic.roleName === cfg.aws.roleName && ic.aws.accountId === cfg.aws.accountId && ic.aws.region === cfg.aws.region, label);
    const st = JSON.parse(iam.awsTrust).Statement[0];
    const op = Object.keys(st.Condition).find((k) => st.Condition[k]["token.actions.githubusercontent.com:sub"]);
    const subs = [].concat(st.Condition[op]["token.actions.githubusercontent.com:sub"]);
    check("handoff: AWS subjects equal the gha trust policy", JSON.stringify(subs) === JSON.stringify(out.awsSubjects), `${label}: ${subs} vs ${out.awsSubjects}`);
    const ghaSt = JSON.parse(out.awsTrust).Statement[0];
    const ghaOp = Object.keys(ghaSt.Condition).find((k) => ghaSt.Condition[k]["token.actions.githubusercontent.com:sub"]);
    check("handoff: same sub operator (StringEquals/StringLike)", op === ghaOp, `${label}: ${op} vs ${ghaOp}`);
    check("handoff: same OIDC provider", st.Principal.Federated === ghaSt.Principal.Federated, label);
  }
  if (usesGcp) {
    check("handoff: GCP identity = GitHub WIF", ic.gcpIdentity === "githubWif", label);
    check("handoff: GCP ids", ic.gcp.projectId === cfg.gcp.projectId && ic.gcp.projectNumber === cfg.gcp.projectNumber && ic.gcp.region === cfg.gcp.region && ic.gcp.pool === cfg.gcp.pool && ic.gcp.provider === cfg.gcp.provider, label);
    check("handoff: impersonates the gha service account", ic.gcp.useGsa && `${ic.gcp.gsaName}@${ic.gcp.projectId}.iam.gserviceaccount.com` === cfg.gcp.serviceAccount, label);
    const ghaCond = /attribute_condition = "([^"]+)"/.exec(out.gcpTerraform)?.[1];
    const iamCond = /attribute_condition = "([^"]+)"/.exec(iam.gcpTerraform)?.[1];
    check("handoff: WIF attribute condition equals the gha one", Boolean(ghaCond) && ghaCond === iamCond, `${label}: ${iamCond} vs ${ghaCond}`);
  }

  const allow = iam.statements.filter((s) => s.Effect === "Allow");
  const ecrPush = allow.some((s) => s.Action.includes("ecr:PutImage") && s.Resource.includes(`arn:aws:ecr:${cfg.aws.region}:${cfg.aws.accountId}:repository/${cfg.imageName}`));
  const ecrAuth = allow.some((s) => s.Action.includes("ecr:GetAuthorizationToken"));
  const eksArn = `arn:aws:eks:${cfg.aws.region}:${cfg.aws.accountId}:cluster/${cfg.clusterName}`;
  const eksDescribe = allow.some((s) => s.Action.length === 1 && s.Action[0] === "eks:DescribeCluster" && s.Resource.length === 1 && s.Resource[0] === eksArn);
  const garWriter = iam.bindings.some((b) => b.role === "roles/artifactregistry.writer" && b.resource === cfg.gcp.repository && b.location === cfg.gcp.region);
  const gkeDev = iam.bindings.some((b) => b.role === "roles/container.developer" && b.level === "project");
  check("handoff: ECR push iff registry ECR", ecrPush === (cfg.registry === "ecr"), label);
  check("handoff: ecr:GetAuthorizationToken iff ECR push", ecrAuth === (cfg.registry === "ecr"), label);
  check("handoff: EKS DescribeCluster on the cluster iff deploy EKS", eksDescribe === (cfg.deployTarget === "eks"), label);
  check("handoff: Artifact Registry writer iff registry GAR", garWriter === (cfg.registry === "gar"), label);
  check("handoff: GKE developer iff deploy GKE", gkeDev === (cfg.deployTarget === "gke"), label);
  const expectedGrants = [cfg.registry === "ecr", cfg.deployTarget === "eks", cfg.registry === "gar", cfg.deployTarget === "gke"].filter(Boolean).length;
  check("handoff: no extra grants", ic.grants.length === expectedGrants, `${label}: ${ic.grants.map((g) => g.service)}`);
  if (cfg.deployTarget === "eks") {
    const ns = /namespaces = \[([^\]]*)\]/.exec(out.awsTerraform)?.[1];
    check("handoff: EKS access entry namespaces match", Boolean(ns) && iam.awsTerraform.includes(`namespaces = [${ns}]`), `${label}: ${ns}`);
  }
}

/* -------- combinations -------- */
const bools = [true, false];
let combos = 0;
for (const language of LANGUAGES)
  for (const registry of REGISTRIES)
    for (const deployTarget of DEPLOY_TARGETS)
      for (const deployMethod of deployTarget === "none" ? ["kubectl"] : DEPLOY_METHODS)
        for (const buildImage of bools)
          for (const lintTest of bools)
            for (const sbomSign of bools)
              for (const hardenRunner of bools)
                for (const [push, pullRequest, tags] of [
                  [true, true, false],
                  [true, true, true],
                  [false, true, true],
                  [true, false, false],
                  [false, false, false],
                ])
                  for (const [staging, production] of [
                    [true, true],
                    [false, true],
                    [false, false],
                  ]) {
                    const input = {
                      ...DEFAULT_CONFIG,
                      language,
                      registry,
                      deployTarget,
                      deployMethod,
                      buildImage,
                      lintTest,
                      sbomSign,
                      trivy: sbomSign, // vary alongside
                      hardenRunner,
                      triggers: { push, pullRequest, tags },
                      environments: { staging, production },
                    };
                    const label = JSON.stringify({ language, registry, deployTarget, deployMethod, buildImage, lintTest, sbomSign, hardenRunner, push, pullRequest, tags, staging, production });
                    const out = generateGha(input);
                    checkWorkflow(label, out);
                    checkClouds(label, out);
                    checkChecklist(label, out);
                    checkHandoff(label, input, out);
                    combos++;
                  }

/* -------- targeted cases -------- */
const def = generateGha(DEFAULT_CONFIG);
check("default: repo filipemotta/my-app", def.config.repo === "filipemotta/my-app");
check("default: jobs", JSON.stringify(def.jobs) === JSON.stringify(["lint-test", "build", "publish", "deploy-staging", "deploy-production"]), def.jobs.join(","));
check("default: trust subs", JSON.stringify(def.awsSubjects) === JSON.stringify([
  "repo:filipemotta/my-app:ref:refs/heads/main",
  "repo:filipemotta/my-app:environment:staging",
  "repo:filipemotta/my-app:environment:production",
]), def.awsSubjects.join(","));
check("default: production needs staging and publish", /deploy-production:[\s\S]*needs: \[publish, deploy-staging\]/.test(def.workflow));
check("default: cosign keyless sign by digest", def.workflow.includes('cosign sign --yes "$IMAGE_REF"') && def.workflow.includes("IMAGE_REF: ${{ env.IMAGE }}@${{ steps.push.outputs.digest }}"));

const tagsProd = generateGha({ ...DEFAULT_CONFIG, triggers: { push: true, pullRequest: true, tags: true } });
check("tags: production only on v* tags", /deploy-production:[\s\S]*if: github\.event_name != 'pull_request' && startsWith\(github\.ref, 'refs\/tags\/v'\)/.test(tagsProd.workflow));
check("tags: trust uses StringLike", JSON.parse(tagsProd.awsTrust).Statement[0].Condition.StringLike !== undefined);

const gke = generateGha({ ...DEFAULT_CONFIG, registry: "gar", deployTarget: "gke", deployMethod: "argocd" });
check("gke: argocd pinned version + checksum", gke.workflow.includes("ARGOCD_VERSION: v3.6.3") && gke.workflow.includes("sha256sum -c -"));
check("gke: argocd core mode (no token)", gke.workflow.includes('argocd app sync "$ARGO_APP" --core'));
check("gke: GAR login with access token", gke.workflow.includes("token_format: access_token") && gke.workflow.includes("password: ${{ steps.auth.outputs.access_token }}"));
check("gke: no AWS outputs", gke.awsTrust === "" && !gke.usesAws);
check("gke: attribute_condition restricts repo and ref", gke.gcpTerraform.includes(`attribute_condition = "assertion.repository == 'filipemotta/my-app' && assertion.ref == 'refs/heads/main'"`));

const bad = normalizeConfig({ ...DEFAULT_CONFIG, repo: "not a repo", aws: { accountId: "12" }, imageName: "Bad Name" });
check("invalid repo falls back", bad.cfg.repo === DEFAULT_CONFIG.repo && bad.invalid.includes("repo"));
check("invalid account id flagged", bad.invalid.includes("aws.accountId"));
check("invalid image name flagged", bad.invalid.includes("imageName"));
const forced = normalizeConfig({ ...DEFAULT_CONFIG, triggers: { push: false, pullRequest: true, tags: false } });
check("no push/tag trigger forces push", forced.cfg.triggers.push && forced.warnings.includes("pushForced"));
const empty = normalizeConfig({ ...DEFAULT_CONFIG, lintTest: false, buildImage: false, deployTarget: "none" });
check("empty pipeline forces lint-test", empty.cfg.lintTest && empty.warnings.includes("lintForced"));
const noReg = generateGha({ ...DEFAULT_CONFIG, registry: "none", deployTarget: "none" });
check("no cloud: no id-token at all", !noReg.workflow.includes("id-token"));
check("no cloud: no AWS/GCP tabs", !noReg.usesAws && !noReg.usesGcp);
check("no cloud: no IAM hand-off", buildIamHandoff({ ...DEFAULT_CONFIG, registry: "none", deployTarget: "none" }) === null);

/* -------- hand-off: targeted -------- */
const defUrl = iamHandoffUrl(DEFAULT_CONFIG);
const defQ = new URLSearchParams(defUrl.split("?")[1]);
check("handoff default: versioned + marker", defQ.get("v") === "1" && defQ.get("from") === "gha");
check("handoff default: ECR+EKS → aws", defQ.get("c") === "aws" && defQ.get("g") === "ecrPush,eksDescribe");
check("handoff default: subjects", defQ.get("sub") === "ref:refs/heads/main,environment:staging,environment:production", defQ.get("sub"));
check("handoff default: EKS namespaces", defQ.get("ns") === "staging,production");
const mixed = new URLSearchParams(buildIamHandoff({ ...DEFAULT_CONFIG, registry: "gar", deployTarget: "eks", triggers: { push: true, pullRequest: true, tags: true } }));
check("handoff mixed GAR+EKS → both", mixed.get("c") === "both" && mixed.get("g") === "eksDescribe,garWriter");
check("handoff mixed: GCP refs = main + v*", mixed.get("ref") === "refs/heads/main,refs/tags/v*", mixed.get("ref"));
const gkeOnly = new URLSearchParams(buildIamHandoff({ ...DEFAULT_CONFIG, registry: "none", deployTarget: "gke" }));
check("handoff GKE only → gcp, no AWS params", gkeOnly.get("c") === "gcp" && gkeOnly.get("g") === "gkeDeveloper" && !gkeOnly.has("sub") && !gkeOnly.has("acct"));
console.log(`Example hand-off (default ECR+EKS): ${defUrl}`);

console.log(`\n${combos} combinations checked.`);
console.log(failed ? `\n${failed} FAILED (${failures.size} distinct), ${passed} passed` : `\nALL PASS: ${passed} passed, 0 failed`);
process.exit(failed ? 1 : 0);
