import { useMemo, useState } from "react";
import { useLanguage } from "../../i18n/LanguageContext";
import {
  DEFAULT_INPUTS,
  DEFAULT_PRICES,
  EKS_VERSIONS,
  HOURS_PER_MONTH,
  LOG_RETENTION_OPTIONS,
  PRICE_ROWS,
  simulate,
} from "../../utils/awsHiddenCosts";
import { Badge, Banner, Field, NumberInput, Panel, Segmented, Toggle, fmt, inputClass } from "./ui";

const cloneDefaults = () => JSON.parse(JSON.stringify(DEFAULT_INPUTS));

export default function AwsHiddenCosts() {
  const { t, lang } = useLanguage();
  const k = (key) => t(`tools.awsCosts.${key}`);
  const [inputs, setInputs] = useState(cloneDefaults);
  const [prices, setPrices] = useState({});
  const set = (group, key) => (value) => setInputs((prev) => ({ ...prev, [group]: { ...prev[group], [key]: value } }));

  const locale = lang === "pt" ? "pt-BR" : "en-US";
  const num = (v, digits = 0) => new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(v);
  const usd = (v, digits = 2) =>
    new Intl.NumberFormat(locale, { style: "currency", currency: "USD", maximumFractionDigits: digits, minimumFractionDigits: digits }).format(v);

  const res = useMemo(() => simulate(inputs, prices), [inputs, prices]);
  const overridden = Object.keys(prices).filter((key) => prices[key] !== DEFAULT_PRICES[key]);

  return (
    <div className="space-y-6">
      <Banner tone="info" title={k("note.title")}>
        {k("note.body")}
      </Banner>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Inputs */}
        <div className="space-y-6 lg:col-span-7">
          <InputsPanel inputs={inputs} set={set} k={k} />
        </div>

        {/* Summary */}
        <aside className="lg:col-span-5" aria-label={k("summary.aria")}>
          <div className="space-y-4 lg:sticky lg:top-24">
            <div className="grid grid-cols-2 gap-3">
              <div className="surface-card col-span-2 p-4 sm:col-span-1">
                <p className="stat-label">{k("summary.monthly")}</p>
                <p className="mt-2 font-display text-3xl font-bold text-white">{usd(res.monthly, 0)}</p>
                <p className="mt-1 text-sm text-slate-300">{k("summary.estimate")}</p>
              </div>
              <div className="surface-card col-span-2 p-4 sm:col-span-1">
                <p className="stat-label">{k("summary.yearly")}</p>
                <p className="mt-2 font-display text-3xl font-bold text-white">{usd(res.yearly, 0)}</p>
                <p className="mt-1 text-sm text-slate-300">{k("summary.yearlySub")}</p>
              </div>
              <div className="col-span-2 rounded-[16px] bg-signal/[0.07] p-4 ring-2 ring-signal/60">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="stat-label !text-signal">{k("summary.savings")}</p>
                  <Badge tone="signal">{k("summary.estimateBadge")}</Badge>
                </div>
                <p className="mt-2 font-display text-3xl font-bold text-white">
                  {usd(res.savings, 0)}
                  <span className="text-base font-medium text-muted">{k("summary.perMonth")}</span>
                </p>
                <p className="mt-1 text-sm text-slate-200">
                  {fmt(k("summary.savingsSub"), {
                    yearly: usd(res.savingsYearly, 0),
                    pct: res.monthly > 0 ? num((res.savings / res.monthly) * 100, 0) : "0",
                  })}
                </p>
              </div>
            </div>

            <div className="surface-card p-4">
              <p className="stat-label">{k("chart.title")}</p>
              <CostChart items={res.items} k={k} usd={usd} />
            </div>
          </div>
        </aside>
      </div>

      <Panel eyebrow={k("results.eyebrow")} title={k("results.title")} description={k("results.description")}>
        <div className="space-y-4">
          {res.items.map((item) => (
            <ItemCard key={item.id} item={item} k={k} usd={usd} num={num} total={res.monthly} />
          ))}
        </div>
      </Panel>

      <PricePanel prices={prices} setPrices={setPrices} overridden={overridden} k={k} />

      <div className="flex justify-end">
        <button type="button" className="btn-ghost" onClick={() => setInputs(cloneDefaults())}>
          {k("resetInputs")}
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Chart                                                               */
/* ------------------------------------------------------------------ */

function CostChart({ items, k, usd }) {
  const max = Math.max(...items.map((i) => i.cost), 0);
  if (max <= 0) return <p className="mt-3 text-sm text-slate-300">{k("chart.empty")}</p>;
  return (
    <>
      <ul className="mt-3 space-y-2.5">
        {items.map((item) => {
          const w = (item.cost / max) * 100;
          const sw = item.cost > 0 ? (item.savings / item.cost) * 100 : 0;
          return (
            <li key={item.id}>
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="text-slate-200">{k(`items.${item.id}.name`)}</span>
                <span className="font-mono text-white">{usd(item.cost, 0)}</span>
              </div>
              <div
                className="mt-1 h-2.5 w-full overflow-hidden rounded-full bg-white/[0.08]"
                role="img"
                aria-label={fmt(k("chart.barAria"), { name: k(`items.${item.id}.name`), cost: usd(item.cost, 0), savings: usd(item.savings, 0) })}
              >
                <div className="relative h-full rounded-full bg-accent" style={{ width: `${item.cost > 0 ? Math.max(w, 1.5) : 0}%` }}>
                  <div className="absolute inset-y-0 right-0 rounded-r-full bg-signal" style={{ width: `${sw}%` }} />
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      <div className="mt-3 flex flex-wrap gap-4 text-[13px] text-slate-300">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-accent" aria-hidden="true" />
          {k("chart.legendCost")}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-signal" aria-hidden="true" />
          {k("chart.legendSavings")}
        </span>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Results                                                             */
/* ------------------------------------------------------------------ */

function ItemCard({ item, k, usd, num, total }) {
  const share = total > 0 ? (item.cost / total) * 100 : 0;
  const fmtVars = (vars) => {
    const out = {};
    for (const [key, v] of Object.entries(vars)) if (typeof v !== "boolean") out[key] = typeof v === "number" ? num(v) : v;
    return out;
  };
  return (
    <article className="rounded-[14px] bg-white/[0.03] p-4 ring-1 ring-white/[0.12] sm:p-5">
      <header className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h3 className="font-display text-lg font-bold text-white">{k(`items.${item.id}.name`)}</h3>
          <p className="mt-0.5 text-sm text-slate-300">{k(`items.${item.id}.formula`)}</p>
        </div>
        <div className="text-right">
          <p className="font-mono text-xl text-white">
            {usd(item.cost)}
            <span className="text-sm text-muted">{k("summary.perMonth")}</span>
          </p>
          <p className="font-mono text-[13px] text-slate-400">
            {fmt(k("results.share"), { pct: num(share, 1), yearly: usd(item.cost * 12, 0) })}
          </p>
        </div>
      </header>

      {item.id === "crossAz" && <p className="mt-3 text-sm leading-relaxed text-slate-300">{k("items.crossAz.explain")}</p>}
      {item.id === "logs" && <p className="mt-3 text-sm leading-relaxed text-slate-300">{k("items.logs.compression")}</p>}
      {item.id === "egress" && item.details.tiers && (
        <p className="mt-3 font-mono text-[13px] leading-relaxed text-slate-300">
          {fmt(k("items.egress.breakdown"), { free: num(item.details.freeGb) })}
          {item.details.tiers
            .filter((tier) => tier.gb > 0)
            .map((tier) => ` · ${num(tier.gb)} GB × ${usd(tier.price, 3)} = ${usd(tier.cost)}`)
            .join("")}
        </p>
      )}

      {item.recs.length > 0 ? (
        <ul className="mt-4 space-y-3">
          {item.recs.map((r) => (
            <li key={r.id} className="rounded-[12px] bg-ink/60 p-3.5 ring-1 ring-white/[0.10]">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="text-[15px] font-semibold text-slate-50">{fmt(k(`recs.${r.id}.title`), fmtVars(r.vars))}</p>
                {r.savings === null ? (
                  <Badge tone="warn">{k("results.notComputed")}</Badge>
                ) : (
                  <span className="font-mono text-[15px] text-signal">
                    −{usd(r.savings)}
                    <span className="text-[13px] text-slate-400">{k("summary.perMonth")}</span>
                  </span>
                )}
              </div>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-300">{fmt(k(`recs.${r.id}.body`), fmtVars(r.vars))}</p>
              {r.alternative && <p className="mt-1.5 text-[13px] text-amber-200">{k("results.alternative")}</p>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-sm text-slate-400">{k("results.noRecs")}</p>
      )}
    </article>
  );
}

/* ------------------------------------------------------------------ */
/* Inputs                                                              */
/* ------------------------------------------------------------------ */

function Group({ title, children }) {
  return (
    <fieldset className="space-y-4 border-t border-white/[0.10] pt-5 first:border-0 first:pt-0">
      <legend className="float-left mb-1 w-full font-display text-base font-bold text-white">{title}</legend>
      <div className="clear-left grid gap-4 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}

function NumField({ id, label, hint, value, onChange, suffix, step = 1, max, min = 0 }) {
  return (
    <Field label={label} htmlFor={id} hint={hint}>
      <NumberInput id={id} value={value} onChange={onChange} min={min} max={max} step={step} suffix={suffix} />
    </Field>
  );
}

function InputsPanel({ inputs, set, k }) {
  const i = inputs;
  const L = (key) => k(`inputs.${key}`);
  return (
    <Panel eyebrow={k("inputs.eyebrow")} title={k("inputs.title")} description={k("inputs.description")}>
      <div className="space-y-6">
        <Group title={k("items.nat.name")}>
          <NumField id="nat-count" label={L("natCount")} value={i.nat.count} onChange={set("nat", "count")} max={500} />
          <NumField id="nat-hours" label={L("natHours")} hint={fmt(L("hoursHint"), { hours: HOURS_PER_MONTH })} value={i.nat.hours} onChange={set("nat", "hours")} max={744} suffix="h" />
          <NumField id="nat-gb" label={L("natGb")} value={i.nat.gbProcessed} onChange={set("nat", "gbProcessed")} suffix="GB" step={100} />
          <NumField id="nat-s3" label={L("natS3")} hint={L("natS3Hint")} value={i.nat.s3DynamoPct} onChange={set("nat", "s3DynamoPct")} max={100} suffix="%" step={5} />
        </Group>

        <Group title={k("items.crossAz.name")}>
          <NumField id="az-gb" label={L("azGb")} hint={L("azGbHint")} value={i.crossAz.gb} onChange={set("crossAz", "gb")} suffix="GB" step={100} />
          <NumField id="az-local" label={L("azLocal")} hint={L("azLocalHint")} value={i.crossAz.keepLocalPct} onChange={set("crossAz", "keepLocalPct")} max={100} suffix="%" step={5} />
          <div className="sm:col-span-2">
            <Toggle id="az-k8s" checked={i.crossAz.kubernetes} onChange={set("crossAz", "kubernetes")} label={L("azK8s")} hint={L("azK8sHint")} />
          </div>
        </Group>

        <Group title={k("items.egress.name")}>
          <NumField id="egress-gb" label={L("egressGb")} hint={L("egressGbHint")} value={i.egress.gb} onChange={set("egress", "gb")} suffix="GB" step={100} />
        </Group>

        <Group title={k("items.ipv4.name")}>
          <NumField id="ip-count" label={L("ipCount")} hint={L("ipCountHint")} value={i.ipv4.count} onChange={set("ipv4", "count")} />
          <NumField id="ip-idle" label={L("ipIdle")} hint={L("ipIdleHint")} value={i.ipv4.idle} onChange={set("ipv4", "idle")} max={i.ipv4.count} />
        </Group>

        <Group title={k("items.logs.name")}>
          <NumField id="logs-gb" label={L("logsGb")} value={i.logs.ingestGb} onChange={set("logs", "ingestGb")} suffix="GB" step={10} />
          <Field label={L("logsRetention")} htmlFor="logs-retention" hint={L("logsRetentionHint")}>
            <select
              id="logs-retention"
              className={inputClass}
              value={String(i.logs.retention)}
              onChange={(e) => set("logs", "retention")(e.target.value === "never" ? "never" : Number(e.target.value))}
            >
              {LOG_RETENTION_OPTIONS.map((m) => (
                <option key={m} value={String(m)}>
                  {m === "never" ? L("never") : fmt(L(m === 1 ? "month" : "months"), { n: m })}
                </option>
              ))}
            </select>
          </Field>
          {i.logs.retention === "never" && (
            <NumField id="logs-age" label={L("logsAge")} hint={L("logsAgeHint")} value={i.logs.ageMonths} onChange={set("logs", "ageMonths")} max={240} suffix={L("monthsSuffix")} />
          )}
          <Field label={L("logsClass")} hint={L("logsClassHint")}>
            <Segmented
              label={L("logsClass")}
              value={i.logs.logClass}
              onChange={set("logs", "logClass")}
              options={[
                { value: "standard", label: L("classStandard") },
                { value: "ia", label: L("classIa") },
              ]}
            />
          </Field>
          <NumField id="logs-debug" label={L("logsDebug")} hint={L("logsDebugHint")} value={i.logs.debugPct} onChange={set("logs", "debugPct")} max={100} suffix="%" step={5} />
        </Group>

        <Group title={k("items.eks.name")}>
          <NumField id="eks-count" label={L("eksCount")} value={i.eks.count} onChange={set("eks", "count")} max={500} />
          <NumField id="eks-ext" label={L("eksExtended")} hint={L("eksExtendedHint")} value={i.eks.extended} onChange={set("eks", "extended")} max={i.eks.count} />
          <Field label={L("eksVersion")} htmlFor="eks-version" hint={L("eksVersionHint")}>
            <select id="eks-version" className={inputClass} value={i.eks.version} onChange={(e) => set("eks", "version")(e.target.value)}>
              {EKS_VERSIONS.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </Field>
        </Group>

        <Group title={k("items.ebs.name")}>
          <NumField id="ebs-orphan" label={L("ebsOrphaned")} hint={L("ebsOrphanedHint")} value={i.ebs.orphanedGb} onChange={set("ebs", "orphanedGb")} suffix="GB" step={100} />
          <Field label={L("ebsOrphanedType")}>
            <Segmented
              label={L("ebsOrphanedType")}
              value={i.ebs.orphanedType}
              onChange={set("ebs", "orphanedType")}
              options={[
                { value: "gp2", label: "gp2" },
                { value: "gp3", label: "gp3" },
              ]}
            />
          </Field>
          <NumField id="ebs-gp2" label={L("ebsGp2")} hint={L("ebsGp2Hint")} value={i.ebs.gp2Gb} onChange={set("ebs", "gp2Gb")} suffix="GB" step={100} />
        </Group>

        <Group title={k("items.snapshots.name")}>
          <NumField id="snap-days" label={L("snapDays")} value={i.snapshots.olderThanDays} onChange={set("snapshots", "olderThanDays")} max={3650} suffix={L("daysSuffix")} />
          <NumField
            id="snap-gb"
            label={fmt(L("snapGb"), { days: i.snapshots.olderThanDays })}
            value={i.snapshots.gb}
            onChange={set("snapshots", "gb")}
            suffix="GB"
            step={100}
          />
          <NumField id="snap-keep" label={L("snapKeep")} hint={L("snapKeepHint")} value={i.snapshots.keepPct} onChange={set("snapshots", "keepPct")} max={100} suffix="%" step={5} />
          <div className="self-center">
            <Toggle id="snap-archived" checked={i.snapshots.archived} onChange={set("snapshots", "archived")} label={L("snapArchived")} hint={L("snapArchivedHint")} />
          </div>
        </Group>

        <Group title={k("items.lb.name")}>
          <NumField id="lb-alb" label={L("lbAlb")} value={i.lb.albCount} onChange={set("lb", "albCount")} max={1000} />
          <NumField id="lb-nlb" label={L("lbNlb")} value={i.lb.nlbCount} onChange={set("lb", "nlbCount")} max={1000} />
          <NumField id="lb-lcu" label={L("lbLcu")} hint={L("lbLcuHint")} value={i.lb.avgLcu} onChange={set("lb", "avgLcu")} max={10000} step={0.1} />
        </Group>

        <Group title={k("items.endpoints.name")}>
          <NumField id="ep-count" label={L("epCount")} hint={L("epCountHint")} value={i.endpoints.count} onChange={set("endpoints", "count")} max={10000} />
          <NumField id="ep-azs" label={L("epAzs")} value={i.endpoints.azs} onChange={set("endpoints", "azs")} max={6} />
          <NumField id="ep-gb" label={L("epGb")} value={i.endpoints.gbProcessed} onChange={set("endpoints", "gbProcessed")} suffix="GB" step={100} />
          <NumField id="ep-vpcs" label={L("epVpcs")} hint={L("epVpcsHint")} value={i.endpoints.vpcs} onChange={set("endpoints", "vpcs")} min={1} max={1000} />
        </Group>
      </div>
    </Panel>
  );
}

/* ------------------------------------------------------------------ */
/* Editable price table                                                */
/* ------------------------------------------------------------------ */

function PricePanel({ prices, setPrices, overridden, k }) {
  const value = (key) => (prices[key] !== undefined ? prices[key] : DEFAULT_PRICES[key]);
  return (
    <Panel eyebrow={k("prices.eyebrow")} title={k("prices.title")} description={k("prices.description")}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-300">
          {overridden.length > 0 ? fmt(k("prices.overridden"), { n: overridden.length }) : k("prices.allDefault")}
        </p>
        <button type="button" className="btn-ghost" onClick={() => setPrices({})} disabled={overridden.length === 0}>
          {k("prices.reset")}
        </button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead>
            <tr className="border-b border-white/[0.14]">
              {["colItem", "colUnit", "colDefault", "colPrice", "colSource"].map((c) => (
                <th key={c} scope="col" className="stat-label py-2 pr-3 font-medium">
                  {k(`prices.${c}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {PRICE_ROWS.map((row) => {
              const changed = overridden.includes(row.key);
              return (
                <tr key={row.key} className={`border-b border-white/[0.08] last:border-0 ${changed ? "bg-accent/[0.07]" : ""}`}>
                  <th scope="row" className="py-2 pr-3 font-normal text-slate-100">
                    <span className="text-slate-400">{k(`items.${row.group}.name`)} · </span>
                    {k(`prices.rows.${row.key}`)}
                  </th>
                  <td className="py-2 pr-3 text-slate-300">{k(`prices.units.${row.unit}`)}</td>
                  <td className="py-2 pr-3 font-mono text-slate-300">{row.unit === "freeGb" ? DEFAULT_PRICES[row.key] : `$${DEFAULT_PRICES[row.key]}`}</td>
                  <td className="w-40 py-2 pr-3">
                    <NumberInput
                      id={`price-${row.key}`}
                      ariaLabel={`${k(`items.${row.group}.name`)} · ${k(`prices.rows.${row.key}`)}`}
                      value={value(row.key)}
                      onChange={(v) => setPrices((prev) => ({ ...prev, [row.key]: v }))}
                      min={0}
                      step={row.unit === "freeGb" ? 10 : 0.001}
                      suffix={row.unit === "freeGb" ? "GB" : "USD"}
                    />
                  </td>
                  <td className="py-2 pr-3 font-mono text-[13px]">
                    <a href={`https://${row.source}/`} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">
                      {row.source}
                    </a>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-4 text-[13px] leading-relaxed text-slate-300">{k("note.body")}</p>
    </Panel>
  );
}
