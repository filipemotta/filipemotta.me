// AWS "hidden costs" math for the /tools/aws-hidden-costs simulator.
// Pure functions only (no React) so they can be checked with plain `node`:
//   node src/utils/awsHiddenCosts.check.js
//
// Every number is an estimate built from public us-east-1 On-Demand list prices
// (see DEFAULT_PRICES). The UI lets the user override any unit price.

export const HOURS_PER_MONTH = 730;
export const AWS_REGION = "us-east-1";
export const PRICES_CHECKED = "2026-11";

/**
 * Default unit prices, USD, us-east-1 On-Demand, from the public AWS pricing pages
 * (aws.amazon.com/<service>/pricing), checked Nov 2026. Reference only, not a quote.
 */
export const DEFAULT_PRICES = Object.freeze({
  // NAT Gateway (aws.amazon.com/vpc/pricing)
  natHour: 0.045, // per NAT gateway-hour
  natGb: 0.045, // per GB processed
  // Data transfer (aws.amazon.com/ec2/pricing/on-demand)
  crossAzGb: 0.01, // per GB, charged in EACH direction (out of one AZ and into the other)
  egressFreeGb: 100, // free GB/month to the internet, aggregated across the account
  egressTier1: 0.09, // per GB, next 10 TB/month
  egressTier2: 0.085, // per GB, next 40 TB/month
  egressTier3: 0.07, // per GB, next 100 TB/month
  egressTier4: 0.05, // per GB, above 150 TB/month
  // Public IPv4 (aws.amazon.com/vpc/pricing)
  ipv4Hour: 0.005, // per public IPv4 address-hour, in use or idle
  // CloudWatch Logs (aws.amazon.com/cloudwatch/pricing)
  logsIngestStandard: 0.5, // per GB ingested, Standard log class
  logsIngestIa: 0.25, // per GB ingested, Infrequent Access log class
  logsStorage: 0.03, // per GB-month archived/stored
  // EKS (aws.amazon.com/eks/pricing)
  eksStandardHour: 0.1, // per cluster-hour, standard support
  eksExtendedHour: 0.6, // per cluster-hour, extended support
  // EBS (aws.amazon.com/ebs/pricing)
  ebsGp2: 0.1, // per GB-month
  ebsGp3: 0.08, // per GB-month (includes 3,000 IOPS and 125 MB/s)
  snapshotStandard: 0.05, // per GB-month
  snapshotArchive: 0.0125, // per GB-month
  // Elastic Load Balancing (aws.amazon.com/elasticloadbalancing/pricing)
  albHour: 0.0225, // per ALB-hour
  albLcu: 0.008, // per LCU-hour
  nlbHour: 0.0225, // per NLB-hour
  nlbLcu: 0.006, // per NLCU-hour
  // VPC Interface Endpoints / PrivateLink (aws.amazon.com/privatelink/pricing)
  endpointAzHour: 0.01, // per endpoint per AZ per hour
  endpointGb: 0.01, // per GB processed
});

/** Price table rows for the UI, in display order. `unit` is an i18n key suffix. */
export const PRICE_ROWS = [
  { key: "natHour", group: "nat", unit: "hour", source: "aws.amazon.com/vpc/pricing" },
  { key: "natGb", group: "nat", unit: "gb", source: "aws.amazon.com/vpc/pricing" },
  { key: "crossAzGb", group: "crossAz", unit: "gbDirection", source: "aws.amazon.com/ec2/pricing/on-demand" },
  { key: "egressFreeGb", group: "egress", unit: "freeGb", source: "aws.amazon.com/ec2/pricing/on-demand" },
  { key: "egressTier1", group: "egress", unit: "gb", source: "aws.amazon.com/ec2/pricing/on-demand" },
  { key: "egressTier2", group: "egress", unit: "gb", source: "aws.amazon.com/ec2/pricing/on-demand" },
  { key: "egressTier3", group: "egress", unit: "gb", source: "aws.amazon.com/ec2/pricing/on-demand" },
  { key: "egressTier4", group: "egress", unit: "gb", source: "aws.amazon.com/ec2/pricing/on-demand" },
  { key: "ipv4Hour", group: "ipv4", unit: "ipHour", source: "aws.amazon.com/vpc/pricing" },
  { key: "logsIngestStandard", group: "logs", unit: "gb", source: "aws.amazon.com/cloudwatch/pricing" },
  { key: "logsIngestIa", group: "logs", unit: "gb", source: "aws.amazon.com/cloudwatch/pricing" },
  { key: "logsStorage", group: "logs", unit: "gbMonth", source: "aws.amazon.com/cloudwatch/pricing" },
  { key: "eksStandardHour", group: "eks", unit: "clusterHour", source: "aws.amazon.com/eks/pricing" },
  { key: "eksExtendedHour", group: "eks", unit: "clusterHour", source: "aws.amazon.com/eks/pricing" },
  { key: "ebsGp2", group: "ebs", unit: "gbMonth", source: "aws.amazon.com/ebs/pricing" },
  { key: "ebsGp3", group: "ebs", unit: "gbMonth", source: "aws.amazon.com/ebs/pricing" },
  { key: "snapshotStandard", group: "snapshots", unit: "gbMonth", source: "aws.amazon.com/ebs/pricing" },
  { key: "snapshotArchive", group: "snapshots", unit: "gbMonth", source: "aws.amazon.com/ebs/pricing" },
  { key: "albHour", group: "lb", unit: "hour", source: "aws.amazon.com/elasticloadbalancing/pricing" },
  { key: "albLcu", group: "lb", unit: "lcuHour", source: "aws.amazon.com/elasticloadbalancing/pricing" },
  { key: "nlbHour", group: "lb", unit: "hour", source: "aws.amazon.com/elasticloadbalancing/pricing" },
  { key: "nlbLcu", group: "lb", unit: "nlcuHour", source: "aws.amazon.com/elasticloadbalancing/pricing" },
  { key: "endpointAzHour", group: "endpoints", unit: "azHour", source: "aws.amazon.com/privatelink/pricing" },
  { key: "endpointGb", group: "endpoints", unit: "gb", source: "aws.amazon.com/privatelink/pricing" },
];

/**
 * Internet egress tiers, applied to billable GB (after the free allowance).
 * 1 TB = 1,024 GB. Tier sizes: 10 TB, 40 TB, 100 TB, then everything above (150 TB).
 */
export const EGRESS_TIERS = [
  { sizeGb: 10 * 1024, priceKey: "egressTier1" },
  { sizeGb: 40 * 1024, priceKey: "egressTier2" },
  { sizeGb: 100 * 1024, priceKey: "egressTier3" },
  { sizeGb: Infinity, priceKey: "egressTier4" },
];

/** Kubernetes versions offered in the EKS select. Support status is not asserted here (it moves). */
export const EKS_VERSIONS = ["1.28", "1.29", "1.30", "1.31", "1.32", "1.33", "1.34", "1.35"];

export const LOG_RETENTION_OPTIONS = [1, 3, 6, 12, 24, "never"];

/** Months of accumulated logs assumed when retention is "never expire" (editable input). */
export const DEFAULT_NEVER_EXPIRE_AGE_MONTHS = 24;

export const DEFAULT_INPUTS = Object.freeze({
  nat: { count: 3, hours: HOURS_PER_MONTH, gbProcessed: 4000, s3DynamoPct: 40 },
  crossAz: { gb: 10000, kubernetes: true, keepLocalPct: 60 },
  egress: { gb: 5000 },
  ipv4: { count: 25, idle: 6 },
  logs: { ingestGb: 600, retention: "never", ageMonths: DEFAULT_NEVER_EXPIRE_AGE_MONTHS, logClass: "standard", debugPct: 30 },
  eks: { count: 3, extended: 1, version: "1.30" },
  ebs: { orphanedGb: 2000, orphanedType: "gp2", gp2Gb: 5000 },
  snapshots: { gb: 8000, olderThanDays: 90, archived: false, keepPct: 50 },
  lb: { albCount: 4, nlbCount: 2, avgLcu: 0.1 },
  endpoints: { count: 6, azs: 3, gbProcessed: 500, vpcs: 3 },
});

export const ITEM_IDS = ["nat", "crossAz", "egress", "ipv4", "logs", "eks", "ebs", "snapshots", "lb", "endpoints"];

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

/** Finite, non-negative number (optionally capped); anything else becomes 0. */
export function num(v, max = Infinity) {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(n, max);
}
const pct = (v) => num(v, 100) / 100;
const int = (v) => Math.floor(num(v));

/** Defaults merged with user overrides; invalid overrides fall back to the default. */
export function resolvePrices(overrides = {}) {
  const out = {};
  for (const key of Object.keys(DEFAULT_PRICES)) {
    const v = overrides?.[key];
    const n = typeof v === "number" ? v : v === undefined || v === null || v === "" ? NaN : Number(v);
    out[key] = Number.isFinite(n) && n >= 0 ? n : DEFAULT_PRICES[key];
  }
  return out;
}

/** Recommendation: savings is a number (≥ 0) or null when it cannot be computed from the table. */
const rec = (id, savings, vars = {}, extra = {}) => ({ id, savings: savings === null ? null : Math.max(0, savings), vars, ...extra });

/** Clamp the summed (non-alternative) savings of an item to its cost, scaling proportionally. */
function finalizeItem(id, cost, recs, details = {}) {
  const safeCost = Math.max(0, Number.isFinite(cost) ? cost : 0);
  const additive = recs.filter((r) => !r.alternative && r.savings !== null);
  let sum = additive.reduce((s, r) => s + r.savings, 0);
  if (sum > safeCost && sum > 0) {
    const f = safeCost / sum;
    additive.forEach((r) => (r.savings *= f));
    sum = safeCost;
  }
  recs.forEach((r) => {
    if (r.savings !== null) r.savings = Math.min(r.savings, safeCost);
  });
  return { id, cost: safeCost, savings: Math.min(sum, safeCost), recs: recs.filter((r) => r.savings === null || r.savings > 0 || r.always), details };
}

/* ------------------------------------------------------------------ */
/* Per-item calculators                                                */
/* ------------------------------------------------------------------ */

export function natCost(input = {}, prices = DEFAULT_PRICES) {
  const p = resolvePrices(prices);
  const count = int(input.count);
  const hours = num(input.hours, 744);
  const gb = num(input.gbProcessed);
  const share = pct(input.s3DynamoPct);
  const hourly = count * hours * p.natHour;
  const processing = gb * p.natGb;
  const cost = hourly + processing;
  const recs = [
    rec("natGatewayEndpoints", gb * share * p.natGb, { gb: gb * share, pct: share * 100 }),
    count > 1 ? rec("natSingle", (count - 1) * hours * p.natHour, { n: count }, { alternative: true }) : null,
  ].filter(Boolean);
  return finalizeItem("nat", cost, recs, { hourly, processing });
}

export function crossAzCost(input = {}, prices = DEFAULT_PRICES) {
  const p = resolvePrices(prices);
  const gb = num(input.gb);
  const keep = pct(input.keepLocalPct);
  const effective = p.crossAzGb * 2; // charged out of the source AZ and into the destination AZ
  const cost = gb * effective;
  const recs = [rec(input.kubernetes ? "crossAzK8s" : "crossAzGeneric", cost * keep, { pct: keep * 100, gb: gb * keep })];
  return finalizeItem("crossAz", cost, recs, { effectivePerGb: effective });
}

/** Tiered internet egress. Returns total cost and per-tier usage. */
export function egressTiered(gb, prices = DEFAULT_PRICES) {
  const p = resolvePrices(prices);
  const total = num(gb);
  const free = Math.min(total, p.egressFreeGb);
  let remaining = total - free;
  let cost = 0;
  const tiers = [];
  for (const tier of EGRESS_TIERS) {
    const used = Math.min(remaining, tier.sizeGb);
    const price = p[tier.priceKey];
    cost += used * price;
    tiers.push({ priceKey: tier.priceKey, gb: used, price, cost: used * price });
    remaining -= used;
    if (remaining <= 0) remaining = 0;
  }
  return { cost, freeGb: free, tiers };
}

export function egressCost(input = {}, prices = DEFAULT_PRICES) {
  const t = egressTiered(input.gb, prices);
  const gb = num(input.gb);
  const recs = gb > 0 ? [rec("egressCloudFront", null, { gb })] : [];
  return finalizeItem("egress", t.cost, recs, t);
}

export function ipv4Cost(input = {}, prices = DEFAULT_PRICES) {
  const p = resolvePrices(prices);
  const count = int(input.count);
  const idle = Math.min(int(input.idle), count);
  const perIp = HOURS_PER_MONTH * p.ipv4Hour;
  const cost = count * perIp;
  const recs = [
    rec("ipv4ReleaseIdle", idle * perIp, { n: idle }),
    count - idle > 0 ? rec("ipv4Ipv6", null, { n: count - idle }) : null,
  ].filter(Boolean);
  return finalizeItem("ipv4", cost, recs, { perIp, idle });
}

export function logsCost(input = {}, prices = DEFAULT_PRICES) {
  const p = resolvePrices(prices);
  const ingest = num(input.ingestGb);
  const never = input.retention === "never";
  const months = never ? num(input.ageMonths, 1200) : num(input.retention, 1200);
  const ia = input.logClass === "ia";
  const ingestPrice = ia ? p.logsIngestIa : p.logsIngestStandard;
  const storedGb = ingest * months; // steady-state stored volume (upper bound; storage is billed compressed)
  const ingestion = ingest * ingestPrice;
  const storage = storedGb * p.logsStorage;
  const cost = ingestion + storage;

  // Applied in sequence so the savings add up without double counting.
  const debug = pct(input.debugPct);
  const recs = [];
  const debugSave = debug * ingest * ingestPrice + debug * storedGb * p.logsStorage;
  recs.push(rec("logsDropDebug", debugSave, { pct: debug * 100, gb: debug * ingest }));
  const ingestAfter = ingest * (1 - debug);
  if (!ia) recs.push(rec("logsInfrequentAccess", ingestAfter * (p.logsIngestStandard - p.logsIngestIa), { gb: ingestAfter }));
  if (months > 1) recs.push(rec("logsRetention", ingestAfter * (months - 1) * p.logsStorage, { months, never }));
  return finalizeItem("logs", cost, recs, { ingestion, storage, storedGb, months, never });
}

export function eksCost(input = {}, prices = DEFAULT_PRICES) {
  const p = resolvePrices(prices);
  const count = int(input.count);
  const extended = Math.min(int(input.extended), count);
  const standardCost = (count - extended) * HOURS_PER_MONTH * p.eksStandardHour;
  const extendedCost = extended * HOURS_PER_MONTH * p.eksExtendedHour;
  const cost = standardCost + extendedCost;
  const upgrade = extended * HOURS_PER_MONTH * Math.max(0, p.eksExtendedHour - p.eksStandardHour);
  const recs = extended > 0 ? [rec("eksUpgrade", upgrade, { n: extended, version: input.version || "" })] : [];
  return finalizeItem("eks", cost, recs, { standardCost, extendedCost, extended });
}

export function ebsCost(input = {}, prices = DEFAULT_PRICES) {
  const p = resolvePrices(prices);
  const orphanedGb = num(input.orphanedGb);
  const orphanedPrice = input.orphanedType === "gp3" ? p.ebsGp3 : p.ebsGp2;
  const gp2Gb = num(input.gp2Gb);
  const orphaned = orphanedGb * orphanedPrice;
  const gp2 = gp2Gb * p.ebsGp2;
  const cost = orphaned + gp2;
  const recs = [
    rec("ebsDeleteOrphaned", orphaned, { gb: orphanedGb }),
    rec("ebsGp3", gp2Gb * Math.max(0, p.ebsGp2 - p.ebsGp3), { gb: gp2Gb }),
  ];
  return finalizeItem("ebs", cost, recs, { orphaned, gp2 });
}

export function snapshotsCost(input = {}, prices = DEFAULT_PRICES) {
  const p = resolvePrices(prices);
  const gb = num(input.gb);
  const archived = Boolean(input.archived);
  const price = archived ? p.snapshotArchive : p.snapshotStandard;
  const cost = gb * price;
  const keep = pct(input.keepPct);
  const days = int(input.olderThanDays);
  const recs = [rec("snapDelete", gb * (1 - keep) * price, { gb: gb * (1 - keep), days })];
  if (!archived) recs.push(rec("snapArchive", gb * keep * Math.max(0, p.snapshotStandard - p.snapshotArchive), { gb: gb * keep, days }));
  return finalizeItem("snapshots", cost, recs, { archived });
}

export function lbCost(input = {}, prices = DEFAULT_PRICES) {
  const p = resolvePrices(prices);
  const alb = int(input.albCount);
  const nlb = int(input.nlbCount);
  const lcu = num(input.avgLcu);
  const albCost = alb * HOURS_PER_MONTH * (p.albHour + lcu * p.albLcu);
  const nlbCost = nlb * HOURS_PER_MONTH * (p.nlbHour + lcu * p.nlbLcu);
  const cost = albCost + nlbCost;
  const recs = [];
  if (alb + nlb > 0) recs.push(rec("lbDeleteIdle", cost, { alb, nlb }));
  if (alb > 1) recs.push(rec("lbConsolidate", (alb - 1) * HOURS_PER_MONTH * p.albHour, { n: alb }, { alternative: true }));
  return finalizeItem("lb", cost, recs, { albCost, nlbCost });
}

export function endpointsCost(input = {}, prices = DEFAULT_PRICES) {
  const p = resolvePrices(prices);
  const count = int(input.count);
  const azs = int(input.azs);
  const gb = num(input.gbProcessed);
  const vpcs = Math.max(1, int(input.vpcs));
  const hourly = count * azs * HOURS_PER_MONTH * p.endpointAzHour;
  const processing = gb * p.endpointGb;
  const cost = hourly + processing;
  const recs = [];
  if (vpcs > 1 && count > 0) recs.push(rec("endpointsCentralize", hourly * (1 - 1 / vpcs), { vpcs, n: count }));
  if (count > 0) recs.push(rec("endpointsGateway", null, {}));
  return finalizeItem("endpoints", cost, recs, { hourly, processing });
}

const CALCULATORS = {
  nat: natCost,
  crossAz: crossAzCost,
  egress: egressCost,
  ipv4: ipv4Cost,
  logs: logsCost,
  eks: eksCost,
  ebs: ebsCost,
  snapshots: snapshotsCost,
  lb: lbCost,
  endpoints: endpointsCost,
};

/** Full simulation. Items come back sorted by monthly cost (desc). */
export function simulate(inputs = DEFAULT_INPUTS, priceOverrides = {}) {
  const prices = resolvePrices(priceOverrides);
  const items = ITEM_IDS.map((id) => CALCULATORS[id]({ ...DEFAULT_INPUTS[id], ...(inputs?.[id] || {}) }, prices));
  const monthly = items.reduce((s, i) => s + i.cost, 0);
  const savings = items.reduce((s, i) => s + i.savings, 0);
  return {
    items: [...items].sort((a, b) => b.cost - a.cost),
    monthly,
    yearly: monthly * 12,
    savings,
    savingsYearly: savings * 12,
    prices,
  };
}
