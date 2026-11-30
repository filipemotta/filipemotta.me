import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useLanguage } from "../../i18n/LanguageContext";
import { DEFAULT_CONFIG, DEPLOY_METHODS, DEPLOY_TARGETS, ENVIRONMENTS, LANGUAGES, REGISTRIES, generateGha, iamHandoffUrl } from "../../utils/ghaSecure";
import CodeTabs from "./CodeTabs";
import { Badge, Banner, Field, Panel, Segmented, Stat, Toggle, inputClass } from "./ui";

const TRIGGERS = ["push", "pullRequest", "tags"];
const STEP_TOGGLES = ["lintTest", "buildImage", "trivy", "sbomSign"];
const AWS_FIELDS = [
  { key: "region", placeholder: "us-east-1" },
  { key: "accountId", placeholder: "123456789012" },
  { key: "roleName", placeholder: "github-actions-my-app" },
];
const GCP_FIELDS = [
  { key: "projectId", placeholder: "my-gcp-project" },
  { key: "projectNumber", placeholder: "123456789012" },
  { key: "region", placeholder: "us-central1" },
  { key: "pool", placeholder: "github" },
  { key: "provider", placeholder: "github-actions" },
  { key: "serviceAccount", placeholder: "gha-deployer@my-gcp-project.iam.gserviceaccount.com", wide: true },
  { key: "repository", placeholder: "containers" },
];
const STATE_STYLE = {
  on: { icon: "●", text: "text-signal", ring: "bg-signal/[0.06] ring-signal/40", badge: "signal" },
  off: { icon: "○", text: "text-amber-200", ring: "bg-amber-400/[0.05] ring-amber-300/40", badge: "warn" },
  na: { icon: "—", text: "text-slate-400", ring: "bg-white/[0.02] ring-white/[0.10]", badge: "accent" },
};

export default function GhaSecureGenerator() {
  const { t } = useLanguage();
  const k = (key) => t(`tools.gha.${key}`);
  const [s, setS] = useState(DEFAULT_CONFIG);

  const set = (key) => (value) => setS((prev) => ({ ...prev, [key]: value }));
  const setIn = (group, key) => (value) => setS((prev) => ({ ...prev, [group]: { ...prev[group], [key]: value } }));

  const out = useMemo(() => generateGha(s), [s]);
  const iamUrl = useMemo(() => iamHandoffUrl(s), [s]);
  const cfg = out.config;
  const err = (field) => (out.invalid.includes(field) ? k("invalid") : undefined);
  const onCount = out.checklist.filter((c) => c.state === "on").length;
  const applicable = out.checklist.filter((c) => c.state !== "na").length;

  const textInput = (id, value, onChange, placeholder) => (
    <input id={id} className={inputClass} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} spellCheck={false} autoComplete="off" />
  );

  const tabs = [{ id: "workflow", filename: ".github/workflows/ci-cd.yml", code: out.workflow }];
  if (out.usesAws) {
    tabs.push({ id: "awsTrust", filename: "aws/trust-policy.json", code: out.awsTrust });
    tabs.push({ id: "awsTerraform", filename: "aws/github-oidc.tf", code: out.awsTerraform });
  }
  if (out.usesGcp) {
    tabs.push({ id: "gcpGcloud", filename: "gcp/wif-setup.sh", code: out.gcpGcloud });
    tabs.push({ id: "gcpTerraform", filename: "gcp/github-wif.tf", code: out.gcpTerraform });
  }

  return (
    <div className="space-y-6">
      {/* 01 Repository & triggers */}
      <Panel eyebrow={k("repo.eyebrow")} title={k("repo.title")} description={k("repo.description")}>
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-5">
            <Field label={k("repo.repoLabel")} htmlFor="gha-repo" hint={k("repo.repoHint")} error={err("repo")}>
              {textInput("gha-repo", s.repo, set("repo"), "owner/repo")}
            </Field>
            <Field label={k("repo.languageLabel")}>
              <Segmented
                label={k("repo.languageLabel")}
                size="lg"
                value={s.language}
                onChange={set("language")}
                options={LANGUAGES.map((l) => ({ value: l, label: k(`repo.languages.${l}`) }))}
              />
            </Field>
            <Field label={k("repo.imageLabel")} htmlFor="gha-image" hint={k("repo.imageHint")} error={err("imageName")}>
              {textInput("gha-image", s.imageName, set("imageName"), "my-app")}
            </Field>
          </div>
          <div className="space-y-4">
            <p className="text-[15px] font-medium text-slate-100">{k("triggers.label")}</p>
            {TRIGGERS.map((tr) => (
              <Toggle key={tr} id={`gha-trigger-${tr}`} checked={Boolean(s.triggers[tr])} onChange={setIn("triggers", tr)} label={k(`triggers.${tr}.label`)} hint={k(`triggers.${tr}.hint`)} />
            ))}
            <div className="border-t border-white/[0.10] pt-4">
              <Toggle id="gha-harden" checked={s.hardenRunner} onChange={set("hardenRunner")} label={k("harden.label")} hint={k("harden.hint")} />
            </div>
          </div>
        </div>
      </Panel>

      {/* 02 Pipeline */}
      <Panel eyebrow={k("pipeline.eyebrow")} title={k("pipeline.title")} description={k("pipeline.description")}>
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-4">
            {STEP_TOGGLES.map((id) => (
              <Toggle
                key={id}
                id={`gha-step-${id}`}
                checked={Boolean(cfg[id])}
                disabled={id !== "lintTest" && id !== "buildImage" && !s.buildImage}
                onChange={set(id)}
                label={k(`pipeline.steps.${id}.label`)}
                hint={k(`pipeline.steps.${id}.hint`)}
              />
            ))}
          </div>
          <div className="space-y-5">
            <Field label={k("pipeline.registryLabel")} hint={s.buildImage ? k("pipeline.registryHint") : k("pipeline.registryNeedsBuild")}>
              <Segmented
                label={k("pipeline.registryLabel")}
                value={cfg.registry}
                onChange={(v) => s.buildImage && set("registry")(v)}
                options={REGISTRIES.map((r) => ({ value: r, label: k(`pipeline.registries.${r}`) }))}
              />
            </Field>
            <Field label={k("pipeline.deployLabel")}>
              <Segmented
                label={k("pipeline.deployLabel")}
                value={s.deployTarget}
                onChange={set("deployTarget")}
                options={DEPLOY_TARGETS.map((d) => ({ value: d, label: k(`pipeline.targets.${d}`) }))}
              />
            </Field>
            {s.deployTarget !== "none" && (
              <>
                <Field label={k("pipeline.methodLabel")} hint={k(`pipeline.methods.${s.deployMethod}Hint`)}>
                  <Segmented
                    label={k("pipeline.methodLabel")}
                    value={s.deployMethod}
                    onChange={set("deployMethod")}
                    options={DEPLOY_METHODS.map((m) => ({ value: m, label: k(`pipeline.methods.${m}`) }))}
                  />
                </Field>
                <Field label={k("pipeline.clusterLabel")} htmlFor="gha-cluster" error={err("clusterName")}>
                  {textInput("gha-cluster", s.clusterName, set("clusterName"), "my-cluster")}
                </Field>
                <div className="space-y-4">
                  <p className="text-[15px] font-medium text-slate-100">{k("pipeline.envLabel")}</p>
                  {ENVIRONMENTS.map((env) => (
                    <Toggle
                      key={env}
                      id={`gha-env-${env}`}
                      checked={Boolean(s.environments[env])}
                      onChange={setIn("environments", env)}
                      label={k(`pipeline.envs.${env}.label`)}
                      hint={k(`pipeline.envs.${env}.hint`)}
                    />
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
        {out.warnings.length > 0 && (
          <div className="mt-6 space-y-3">
            {out.warnings.map((w) => (
              <Banner key={w} tone="warn">
                {k(`warnings.${w}`)}
              </Banner>
            ))}
          </div>
        )}
      </Panel>

      {/* 03 Cloud identity */}
      <Panel eyebrow={k("cloud.eyebrow")} title={k("cloud.title")} description={k("cloud.description")}>
        {!out.usesAws && !out.usesGcp && <Banner tone="info">{k("cloud.none")}</Banner>}
        <div className="grid gap-6 lg:grid-cols-2">
          {out.usesAws && (
            <div className="space-y-5">
              <h3 className="font-display text-lg font-bold text-white">{k("cloud.aws")}</h3>
              {AWS_FIELDS.map((f) => (
                <Field key={f.key} label={k(`cloud.awsFields.${f.key}`)} htmlFor={`gha-aws-${f.key}`} error={err(`aws.${f.key}`)}>
                  {textInput(`gha-aws-${f.key}`, s.aws[f.key], setIn("aws", f.key), f.placeholder)}
                </Field>
              ))}
            </div>
          )}
          {out.usesGcp && (
            <div className="space-y-5">
              <h3 className="font-display text-lg font-bold text-white">{k("cloud.gcp")}</h3>
              <div className="grid gap-5 sm:grid-cols-2">
                {GCP_FIELDS.filter((f) => f.key !== "repository" || cfg.registry === "gar").map((f) => (
                  <div key={f.key} className={f.wide ? "sm:col-span-2" : ""}>
                    <Field label={k(`cloud.gcpFields.${f.key}`)} htmlFor={`gha-gcp-${f.key}`} error={err(`gcp.${f.key}`)}>
                      {textInput(`gha-gcp-${f.key}`, s.gcp[f.key], setIn("gcp", f.key), f.placeholder)}
                    </Field>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
        {iamUrl && (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-[14px] bg-accent/[0.06] p-4 ring-1 ring-accent/40">
            <p className="min-w-0 flex-1 text-sm leading-relaxed text-slate-300">{k("cloud.iamHandoff.body")}</p>
            <Link to={iamUrl} className="btn-primary !py-2.5">
              {k("cloud.iamHandoff.cta")} →
            </Link>
          </div>
        )}
      </Panel>

      {/* 04 Security checklist */}
      <Panel eyebrow={k("checklist.eyebrow")} title={k("checklist.title")} description={k("checklist.description")}>
        <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label={k("checklist.statApplied")} value={`${onCount}/${applicable}`} />
          <Stat label={k("checklist.statJobs")} value={out.jobs.length} />
          <Stat label={k("checklist.statOidc")} value={out.usesAws || out.usesGcp ? [out.usesAws && "AWS", out.usesGcp && "GCP"].filter(Boolean).join(" + ") : "—"} />
          <Stat label={k("checklist.statStatic")} value="0" />
        </div>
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

      {/* 05 Generated files */}
      <Panel eyebrow={k("code.eyebrow")} title={k("code.title")}>
        <div className="mb-5">
          <Banner tone="signal" title={k("code.liveTitle")}>
            {k("code.liveBody")}
          </Banner>
        </div>
        <CodeTabs
          tabs={tabs.map((tab) => ({ ...tab, label: k(`code.tabs.${tab.id}`) }))}
          labels={{ tablist: k("code.title"), copy: k("code.copy"), copied: k("code.copied"), copyFailed: k("code.copyFailed") }}
        />
      </Panel>
    </div>
  );
}
