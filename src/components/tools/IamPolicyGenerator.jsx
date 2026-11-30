import { useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useLanguage } from "../../i18n/LanguageContext";
import {
  AWS_IDENTITIES,
  AWS_SERVICES,
  CLOUDS,
  DEFAULT_CONFIG,
  GCP_IDENTITIES,
  GCP_SERVICES,
  GITHUB_SUBJECTS,
  GITHUB_SUBJECT_WORKFLOW,
  SERVICES,
  configFromQuery,
  generateIam,
  mergeConfig,
  newGrant,
} from "../../utils/iamPolicy";
import CodeTabs from "./CodeTabs";
import { Badge, Banner, Field, Panel, Segmented, Stat, Toggle, inputClass } from "./ui";

const STATE_STYLE = {
  on: { icon: "●", text: "text-signal", ring: "bg-signal/[0.06] ring-signal/40", badge: "signal" },
  off: { icon: "○", text: "text-amber-200", ring: "bg-amber-400/[0.05] ring-amber-300/40", badge: "warn" },
  na: { icon: "—", text: "text-slate-400", ring: "bg-white/[0.02] ring-white/[0.10]", badge: "accent" },
};
// Warnings that explain a deliberate design choice rather than a problem.
const INFO_WARNINGS = new Set(["resourceStarEcr", "cloudsqlProject", "gkeProject", "eksRbac", "gcpDirectPrincipal"]);

export default function IamPolicyGenerator() {
  const { t } = useLanguage();
  const k = (key) => t(`tools.iam.${key}`);
  const { search } = useLocation();
  // Optional hand-off from /tools/gha-secure (?v=1&from=gha&...). Without it the defaults apply unchanged.
  const [prefill] = useState(() => configFromQuery(search));
  const fromGha = Object.keys(prefill).length > 0;
  const [s, setS] = useState(() => (fromGha ? mergeConfig(DEFAULT_CONFIG, prefill) : DEFAULT_CONFIG));
  const [addService, setAddService] = useState("s3");

  const set = (key) => (value) => setS((prev) => ({ ...prev, [key]: value }));
  const setIn = (group, key) => (value) => setS((prev) => ({ ...prev, [group]: { ...prev[group], [key]: value } }));
  const setGrant = (id, patch) => setS((prev) => ({ ...prev, grants: prev.grants.map((g) => (g.id === id ? { ...g, ...patch } : g)) }));
  const removeGrant = (id) => setS((prev) => ({ ...prev, grants: prev.grants.filter((g) => g.id !== id) }));

  const out = useMemo(() => generateIam(s), [s]);
  const cfg = out.config;
  const err = (field) => (out.invalid.includes(field) ? k("invalid") : undefined);
  const onCount = out.checklist.filter((c) => c.state === "on").length;
  const applicable = out.checklist.filter((c) => c.state !== "na").length;

  const services = [...(out.usesAws ? AWS_SERVICES : []), ...(out.usesGcp ? GCP_SERVICES : [])];
  const visibleGrants = s.grants.filter((g) => services.includes(g.service));
  const service = services.includes(addService) ? addService : services[0];
  const addGrant = () =>
    setS((prev) => ({ ...prev, grants: [...prev.grants, newGrant(service, Math.max(0, ...prev.grants.map((g) => Number(g.id) || 0)) + 1)] }));

  const needsK8s = (out.usesAws && (cfg.awsIdentity === "irsa" || cfg.awsIdentity === "podIdentity")) || (out.usesGcp && cfg.gcpIdentity === "gkeWif");
  const needsGithub = (out.usesAws && cfg.awsIdentity === "githubOidc") || (out.usesGcp && cfg.gcpIdentity === "githubWif");
  const hasWorkflowSubjects = cfg.github.awsSubjects.length > 0 || cfg.github.gcpRefs.length > 0;
  const subjectOptions = [...GITHUB_SUBJECTS, ...(hasWorkflowSubjects ? [GITHUB_SUBJECT_WORKFLOW] : [])];
  const workflowAwsSubs = out.usesAws && cfg.awsIdentity === "githubOidc" ? (cfg.github.awsSubjects.length ? cfg.github.awsSubjects : cfg.github.gcpRefs.map((r) => `ref:${r}`)) : [];
  const workflowGcpRefs =
    out.usesGcp && cfg.gcpIdentity === "githubWif"
      ? cfg.github.gcpRefs.length
        ? cfg.github.gcpRefs
        : cfg.github.awsSubjects.filter((x) => x.startsWith("ref:")).map((x) => x.slice(4))
      : [];
  const codeList = (label, items) =>
    items.length > 0 && (
      <div>
        <p className="mb-2 text-[15px] font-medium text-slate-100">{label}</p>
        <ul className="flex flex-wrap gap-2">
          {items.map((item) => (
            <li key={item} className="rounded-md bg-white/[0.05] px-2 py-1 font-mono text-[13px] text-slate-200 ring-1 ring-white/[0.12]">
              {item}
            </li>
          ))}
        </ul>
      </div>
    );

  const textInput = (id, value, onChange, placeholder) => (
    <input id={id} className={inputClass} value={value ?? ""} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} spellCheck={false} autoComplete="off" />
  );
  const field = (id, label, value, onChange, placeholder, error, hint) => (
    <Field label={label} htmlFor={id} error={error} hint={hint}>
      {textInput(id, value, onChange, placeholder)}
    </Field>
  );
  const resourceLabel = (g) => k(`grants.resource.${g.service === "pubsub" ? `pubsub_${g.access}` : g.service}`);

  const tabs = [];
  if (out.usesAws) {
    tabs.push({ id: "awsPolicy", filename: "aws/permissions-policy.json", code: out.awsPolicy });
    tabs.push({ id: "awsTrust", filename: "aws/trust-policy.json", code: out.awsTrust });
    tabs.push({ id: "awsTerraform", filename: "aws/iam.tf", code: out.awsTerraform });
    if (out.awsK8s) tabs.push({ id: "awsK8s", filename: "k8s/serviceaccount-aws.yaml", code: out.awsK8s });
  }
  if (out.usesGcp) {
    tabs.push({ id: "gcpGcloud", filename: "gcp/iam-bindings.sh", code: out.gcpGcloud });
    tabs.push({ id: "gcpTerraform", filename: "gcp/iam.tf", code: out.gcpTerraform });
    if (out.gcpK8s) tabs.push({ id: "gcpK8s", filename: "k8s/serviceaccount-gcp.yaml", code: out.gcpK8s });
  }

  return (
    <div className="space-y-6">
      {fromGha && (
        <Banner tone="signal" title={k("handoff.title")}>
          {k("handoff.body")}{" "}
          <Link to="/tools/gha-secure" className="text-signal underline decoration-signal/40 underline-offset-4 hover:decoration-signal">
            {k("handoff.back")}
          </Link>
        </Banner>
      )}

      {/* 01 Cloud & workload identity */}
      <Panel eyebrow={k("identity.eyebrow")} title={k("identity.title")} description={k("identity.description")}>
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-5">
            <Field label={k("identity.cloudLabel")}>
              <Segmented label={k("identity.cloudLabel")} size="lg" value={cfg.cloud} onChange={set("cloud")} options={CLOUDS.map((c) => ({ value: c, label: k(`identity.clouds.${c}`) }))} />
            </Field>
            {field("iam-role", k("identity.roleLabel"), s.roleName, set("roleName"), "my-app", err("roleName"), k("identity.roleHint"))}
          </div>
          <div className="space-y-5">
            {out.usesAws && (
              <Field label={k("identity.awsLabel")} hint={k(`identity.aws.${cfg.awsIdentity}Hint`)}>
                <Segmented label={k("identity.awsLabel")} value={cfg.awsIdentity} onChange={set("awsIdentity")} options={AWS_IDENTITIES.map((i) => ({ value: i, label: k(`identity.aws.${i}`) }))} />
              </Field>
            )}
            {out.usesGcp && (
              <Field label={k("identity.gcpLabel")} hint={k(`identity.gcp.${cfg.gcpIdentity}Hint`)}>
                <Segmented label={k("identity.gcpLabel")} value={cfg.gcpIdentity} onChange={set("gcpIdentity")} options={GCP_IDENTITIES.map((i) => ({ value: i, label: k(`identity.gcp.${i}`) }))} />
              </Field>
            )}
          </div>
        </div>
      </Panel>

      {/* 02 Identifiers */}
      <Panel eyebrow={k("ids.eyebrow")} title={k("ids.title")} description={k("ids.description")}>
        <div className="grid gap-6 lg:grid-cols-2">
          {out.usesAws && (
            <div className="space-y-5">
              <h3 className="font-display text-lg font-bold text-white">AWS</h3>
              <div className="grid gap-5 sm:grid-cols-2">
                {field("iam-aws-account", k("ids.aws.accountId"), s.aws.accountId, setIn("aws", "accountId"), "123456789012", err("aws.accountId"))}
                {field("iam-aws-region", k("ids.aws.region"), s.aws.region, setIn("aws", "region"), "us-east-1", err("aws.region"))}
                {(cfg.awsIdentity === "irsa" || cfg.awsIdentity === "podIdentity") &&
                  field("iam-aws-cluster", k("ids.aws.clusterName"), s.aws.clusterName, setIn("aws", "clusterName"), "my-cluster", err("aws.clusterName"))}
                {cfg.awsIdentity === "irsa" && (
                  <div className="sm:col-span-2">
                    {field("iam-aws-oidc", k("ids.aws.oidcId"), s.aws.oidcId, setIn("aws", "oidcId"), "A1B2C3D4E5F60718293A4B5C6D7E8F90", err("aws.oidcId"), k("ids.aws.oidcIdHint"))}
                  </div>
                )}
              </div>
            </div>
          )}
          {out.usesGcp && (
            <div className="space-y-5">
              <h3 className="font-display text-lg font-bold text-white">Google Cloud</h3>
              <div className="grid gap-5 sm:grid-cols-2">
                {field("iam-gcp-project", k("ids.gcp.projectId"), s.gcp.projectId, setIn("gcp", "projectId"), "my-gcp-project", err("gcp.projectId"))}
                {field("iam-gcp-number", k("ids.gcp.projectNumber"), s.gcp.projectNumber, setIn("gcp", "projectNumber"), "123456789012", err("gcp.projectNumber"))}
                {field("iam-gcp-region", k("ids.gcp.region"), s.gcp.region, setIn("gcp", "region"), "us-central1", err("gcp.region"), k("ids.gcp.regionHint"))}
                {cfg.gcpIdentity === "gkeWif"
                  ? field("iam-gcp-cluster", k("ids.gcp.clusterName"), s.gcp.clusterName, setIn("gcp", "clusterName"), "my-gke-cluster", err("gcp.clusterName"))
                  : field("iam-gcp-pool", k("ids.gcp.pool"), s.gcp.pool, setIn("gcp", "pool"), "github", err("gcp.pool"))}
                {cfg.gcpIdentity === "githubWif" && field("iam-gcp-provider", k("ids.gcp.provider"), s.gcp.provider, setIn("gcp", "provider"), "github-actions", err("gcp.provider"))}
                <div className="sm:col-span-2">
                  <Toggle id="iam-gcp-gsa" checked={cfg.gcp.useGsa} onChange={setIn("gcp", "useGsa")} label={k("ids.gcp.useGsa")} hint={k("ids.gcp.useGsaHint")} />
                </div>
                {cfg.gcp.useGsa && field("iam-gcp-gsa-name", k("ids.gcp.gsaName"), s.gcp.gsaName, setIn("gcp", "gsaName"), "my-app", err("gcp.gsaName"), k("ids.gcp.gsaNameHint"))}
              </div>
            </div>
          )}
          {needsK8s && (
            <div className="space-y-5">
              <h3 className="font-display text-lg font-bold text-white">Kubernetes</h3>
              <div className="grid gap-5 sm:grid-cols-2">
                {field("iam-k8s-ns", k("ids.k8s.namespace"), s.k8s.namespace, setIn("k8s", "namespace"), "my-app", err("k8s.namespace"))}
                {field("iam-k8s-sa", k("ids.k8s.serviceAccount"), s.k8s.serviceAccount, setIn("k8s", "serviceAccount"), "my-app", err("k8s.serviceAccount"))}
              </div>
            </div>
          )}
          {needsGithub && (
            <div className="space-y-5">
              <h3 className="font-display text-lg font-bold text-white">GitHub Actions</h3>
              <div className="grid gap-5 sm:grid-cols-2">
                {field("iam-gh-owner", k("ids.github.owner"), s.github.owner, setIn("github", "owner"), "my-org", err("github.owner"))}
                {field("iam-gh-repo", k("ids.github.repo"), s.github.repo, setIn("github", "repo"), "my-app", err("github.repo"))}
                <div className="sm:col-span-2">
                  <Field label={k("ids.github.subjectType")} hint={k("ids.github.subjectHint")}>
                    <Segmented
                      label={k("ids.github.subjectType")}
                      value={cfg.github.subjectType}
                      onChange={setIn("github", "subjectType")}
                      options={subjectOptions.map((v) => ({ value: v, label: k(`ids.github.subjects.${v}`) }))}
                    />
                  </Field>
                </div>
                {cfg.github.subjectType === GITHUB_SUBJECT_WORKFLOW ? (
                  <div className="space-y-4 sm:col-span-2">
                    {codeList(k("ids.github.workflowAws"), workflowAwsSubs.map((x) => `repo:${cfg.github.owner}/${cfg.github.repo}:${x}`))}
                    {codeList(k("ids.github.workflowGcp"), workflowGcpRefs)}
                    <p className="text-sm leading-relaxed text-slate-400">{k("ids.github.workflowHint")}</p>
                  </div>
                ) : cfg.github.subjectType === "branch" ? (
                  field("iam-gh-branch", k("ids.github.branch"), s.github.branch, setIn("github", "branch"), "main", err("github.branch"))
                ) : (
                  field("iam-gh-env", k("ids.github.environment"), s.github.environment, setIn("github", "environment"), "production", err("github.environment"))
                )}
              </div>
            </div>
          )}
        </div>
      </Panel>

      {/* 03 Grants */}
      <Panel eyebrow={k("grants.eyebrow")} title={k("grants.title")} description={k("grants.description")}>
        {visibleGrants.length === 0 && (
          <div className="mb-5">
            <Banner tone="info">{k("grants.empty")}</Banner>
          </div>
        )}
        <ul className="space-y-4">
          {visibleGrants.map((g) => {
            const svc = SERVICES[g.service];
            const normalized = cfg.grants.find((x) => x.id === g.id) || g;
            return (
              <li key={g.id} className="rounded-[14px] bg-white/[0.03] p-4 ring-1 ring-white/[0.12]">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Badge tone={svc.cloud === "aws" ? "accent" : "signal"}>{svc.cloud.toUpperCase()}</Badge>
                    <span className="font-display text-base font-bold text-white">{k(`services.${g.service}`)}</span>
                  </div>
                  <button type="button" onClick={() => removeGrant(g.id)} className="btn-ghost !px-3 !py-1.5 !text-sm">
                    {k("grants.remove")}
                  </button>
                </div>
                <div className="grid gap-5 lg:grid-cols-3">
                  <Field label={k("grants.accessLabel")}>
                    <Segmented
                      label={k("grants.accessLabel")}
                      value={normalized.access}
                      onChange={(v) => setGrant(g.id, { access: v })}
                      options={svc.levels.map((l) => ({ value: l, label: k(`levels.${g.service}.${l}`) }))}
                    />
                  </Field>
                  {field(`iam-grant-${g.id}-res`, resourceLabel(normalized), g.resource, (v) => setGrant(g.id, { resource: v }), svc.resource, err(`grant.${g.id}.resource`), k(`grants.hint.${g.service}`))}
                  {svc.extra === "prefix" &&
                    field(`iam-grant-${g.id}-prefix`, k("grants.prefixLabel"), g.prefix, (v) => setGrant(g.id, { prefix: v }), "reports/", err(`grant.${g.id}.prefix`), k(`grants.prefixHint.${g.service}`))}
                  {svc.extra === "namespaces" &&
                    field(
                      `iam-grant-${g.id}-ns`,
                      k("grants.namespacesLabel"),
                      Array.isArray(g.namespaces) ? g.namespaces.join(", ") : g.namespaces,
                      (v) => setGrant(g.id, { namespaces: v }),
                      "staging, production",
                      err(`grant.${g.id}.namespaces`),
                      k("grants.namespacesHint")
                    )}
                  {svc.extra === "indexes" && (
                    <div className="pt-1 lg:pt-8">
                      <Toggle id={`iam-grant-${g.id}-idx`} checked={Boolean(g.indexes)} onChange={(v) => setGrant(g.id, { indexes: v })} label={k("grants.indexesLabel")} hint={k("grants.indexesHint")} />
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        <div className="mt-5 flex flex-wrap items-end gap-3">
          <div className="min-w-[240px]">
            <label htmlFor="iam-add-service" className="mb-2 block text-[15px] font-medium text-slate-100">
              {k("grants.addLabel")}
            </label>
            <select id="iam-add-service" className={inputClass} value={service} onChange={(e) => setAddService(e.target.value)}>
              {services.map((sv) => (
                <option key={sv} value={sv}>
                  {SERVICES[sv].cloud.toUpperCase()} · {k(`services.${sv}`)}
                </option>
              ))}
            </select>
          </div>
          <button type="button" onClick={addGrant} className="btn-primary !py-2.5">
            + {k("grants.add")}
          </button>
        </div>
      </Panel>

      {/* 04 Guardrails */}
      {out.usesAws && (
        <Panel eyebrow={k("options.eyebrow")} title={k("options.title")} description={k("options.description")}>
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="space-y-4">
              <Toggle id="iam-tls" checked={cfg.options.secureTransport} onChange={setIn("options", "secureTransport")} label={k("options.tls.label")} hint={k("options.tls.hint")} />
              <Toggle id="iam-region" checked={cfg.options.regionLock} onChange={setIn("options", "regionLock")} label={k("options.region.label")} hint={k("options.region.hint")} />
              <Toggle id="iam-boundary" checked={cfg.options.permissionsBoundary} onChange={setIn("options", "permissionsBoundary")} label={k("options.boundary.label")} hint={k("options.boundary.hint")} />
            </div>
            <div className="space-y-5">
              {field("iam-vpce", k("options.vpce.label"), s.options.vpceId, setIn("options", "vpceId"), "vpce-0abc1234def567890", err("options.vpceId"), k("options.vpce.hint"))}
              {cfg.options.permissionsBoundary &&
                field("iam-boundary-name", k("options.boundary.nameLabel"), s.options.boundaryName, setIn("options", "boundaryName"), "workload-boundary", err("options.boundaryName"))}
            </div>
          </div>
        </Panel>
      )}

      {/* 05 Least-privilege checklist */}
      <Panel eyebrow={k("checklist.eyebrow")} title={k("checklist.title")} description={k("checklist.description")}>
        <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label={k("checklist.statApplied")} value={`${onCount}/${applicable}`} />
          <Stat label={k("checklist.statStatements")} value={out.usesAws ? out.stats.statements : "—"} sub={out.usesAws ? `${out.stats.actions} ${k("checklist.actions")}` : undefined} />
          <Stat label={k("checklist.statBindings")} value={out.usesGcp ? out.stats.bindings : "—"} />
          <Stat label={k("checklist.statKeys")} value="0" />
        </div>
        {out.warnings.length > 0 && (
          <div className="mb-5 space-y-3">
            {out.warnings.map((w) => (
              <Banner key={w} tone={INFO_WARNINGS.has(w) ? "info" : "warn"} title={k(`warnings.${w}.title`)}>
                {k(`warnings.${w}.body`)}
              </Banner>
            ))}
          </div>
        )}
        <ul className="grid gap-3 md:grid-cols-2">
          {out.checklist.map(({ id, state }) => {
            const st = STATE_STYLE[state];
            return (
              <li key={id} className={`rounded-[14px] p-4 ring-1 ${st.ring}`}>
                <div className="flex items-start justify-between gap-3">
                  <p className="flex items-start gap-2 text-[15px] font-medium text-white">
                    <span aria-hidden="true" className={`font-mono ${st.text}`}>
                      {st.icon}
                    </span>
                    {k(`checklist.items.${id}.title`)}
                  </p>
                  <Badge tone={st.badge}>{k(`checklist.state.${state}`)}</Badge>
                </div>
                <p className="mt-1.5 pl-6 text-sm leading-relaxed text-slate-300">{k(`checklist.items.${id}.desc`)}</p>
              </li>
            );
          })}
        </ul>
      </Panel>

      {/* 06 Generated files */}
      <Panel eyebrow={k("code.eyebrow")} title={k("code.title")}>
        <div className="mb-5">
          <Banner tone="signal" title={k("code.liveTitle")}>
            {k("code.liveBody")}
          </Banner>
        </div>
        <CodeTabs
          key={`${out.usesAws}-${out.usesGcp}`}
          tabs={tabs.map((tab) => ({ ...tab, label: k(`code.tabs.${tab.id}`) }))}
          labels={{ tablist: k("code.title"), copy: k("code.copy"), copied: k("code.copied"), copyFailed: k("code.copyFailed") }}
        />
      </Panel>
    </div>
  );
}
