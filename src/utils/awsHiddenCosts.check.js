// Sanity checks for src/utils/awsHiddenCosts.js. Run: node src/utils/awsHiddenCosts.check.js
import {
  DEFAULT_INPUTS,
  DEFAULT_PRICES,
  EGRESS_TIERS,
  HOURS_PER_MONTH,
  ITEM_IDS,
  PRICE_ROWS,
  crossAzCost,
  ebsCost,
  egressTiered,
  eksCost,
  endpointsCost,
  ipv4Cost,
  lbCost,
  logsCost,
  natCost,
  resolvePrices,
  simulate,
  snapshotsCost,
} from "./awsHiddenCosts.js";

let failed = 0;
function check(name, actual, expected) {
  const ok = Object.is(actual, expected);
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : ` (got ${actual}, expected ${expected})`}`);
}
const r2 = (v) => Math.round(v * 100) / 100;
const near = (name, actual, expected) => check(name, r2(actual), r2(expected));
const ZERO = { nat: { count: 0, gbProcessed: 0 }, crossAz: { gb: 0 }, egress: { gb: 0 }, ipv4: { count: 0, idle: 0 }, logs: { ingestGb: 0 }, eks: { count: 0, extended: 0 }, ebs: { orphanedGb: 0, gp2Gb: 0 }, snapshots: { gb: 0 }, lb: { albCount: 0, nlbCount: 0 }, endpoints: { count: 0, gbProcessed: 0 } };

// Default prices exactly match the public us-east-1 table
const EXPECTED = {
  natHour: 0.045, natGb: 0.045, crossAzGb: 0.01,
  egressFreeGb: 100, egressTier1: 0.09, egressTier2: 0.085, egressTier3: 0.07, egressTier4: 0.05,
  ipv4Hour: 0.005, logsIngestStandard: 0.5, logsIngestIa: 0.25, logsStorage: 0.03,
  eksStandardHour: 0.1, eksExtendedHour: 0.6, ebsGp2: 0.1, ebsGp3: 0.08,
  snapshotStandard: 0.05, snapshotArchive: 0.0125,
  albHour: 0.0225, albLcu: 0.008, nlbHour: 0.0225, nlbLcu: 0.006,
  endpointAzHour: 0.01, endpointGb: 0.01,
};
check("price table has exactly the expected keys", Object.keys(DEFAULT_PRICES).sort().join(","), Object.keys(EXPECTED).sort().join(","));
for (const [k, v] of Object.entries(EXPECTED)) check(`default price ${k} = ${v}`, DEFAULT_PRICES[k], v);
check("every price has a UI row", PRICE_ROWS.map((r) => r.key).sort().join(","), Object.keys(EXPECTED).sort().join(","));
check("DEFAULT_PRICES is frozen", Object.isFrozen(DEFAULT_PRICES), true);
check("730 hours per month", HOURS_PER_MONTH, 730);
check("egress tiers 10/40/100 TB then rest", EGRESS_TIERS.map((t) => t.sizeGb).join(","), `${10240},${40960},${102400},Infinity`);

// Hand-computed cases
const nat = natCost({ count: 1, hours: 730, gbProcessed: 100, s3DynamoPct: 0 });
near("1 NAT 730h + 100 GB = 37.35", nat.cost, 37.35);
near("  hourly part = 32.85", nat.details.hourly, 32.85);
near("  processing part = 4.50", nat.details.processing, 4.5);
near("NAT 1000 GB with 40% S3/DDB: gateway endpoint saves 18.00", natCost({ count: 1, hours: 730, gbProcessed: 1000, s3DynamoPct: 40 }).recs.find((r) => r.id === "natGatewayEndpoints").savings, 18);
near("10 public IPv4 = 36.50", ipv4Cost({ count: 10, idle: 0 }).cost, 36.5);
near("release 4 idle IPv4 saves 14.60", ipv4Cost({ count: 10, idle: 4 }).recs.find((r) => r.id === "ipv4ReleaseIdle").savings, 14.6);
check("idle capped at count", ipv4Cost({ count: 2, idle: 9 }).details.idle, 2);
near("1 EKS extended = 438.00", eksCost({ count: 1, extended: 1 }).cost, 438);
near("1 EKS standard = 73.00", eksCost({ count: 1, extended: 0 }).cost, 73);
near("EKS upgrade saves 365.00", eksCost({ count: 1, extended: 1 }).savings, 365);
const gp = ebsCost({ orphanedGb: 0, gp2Gb: 1000 });
near("1000 GB gp2 = 100.00", gp.cost, 100);
near("1000 GB gp2->gp3 saves 20.00", gp.recs.find((r) => r.id === "ebsGp3").savings, 20);
near("orphaned 500 GB gp3 = 40.00 waste", ebsCost({ orphanedGb: 500, orphanedType: "gp3", gp2Gb: 0 }).savings, 40);
near("cross-AZ 1000 GB = 20.00 (0.01 out + 0.01 in)", crossAzCost({ gb: 1000, keepLocalPct: 0 }).cost, 20);
near("cross-AZ keep 50% local saves 10.00", crossAzCost({ gb: 1000, keepLocalPct: 50 }).savings, 10);
near("logs 100 GB std, 1 month = 50 + 3 = 53", logsCost({ ingestGb: 100, retention: 1, logClass: "standard", debugPct: 0 }).cost, 53);
near("logs 100 GB IA, 12 months = 25 + 36 = 61", logsCost({ ingestGb: 100, retention: 12, logClass: "ia", debugPct: 0 }).cost, 61);
near("logs never expire uses ageMonths", logsCost({ ingestGb: 10, retention: "never", ageMonths: 24, logClass: "ia", debugPct: 0 }).details.storedGb, 240);
const lg = logsCost({ ingestGb: 100, retention: 12, logClass: "standard", debugPct: 0 });
near("logs IA saves 25.00", lg.recs.find((r) => r.id === "logsInfrequentAccess").savings, 25);
near("logs retention 12 -> 1 saves 33.00", lg.recs.find((r) => r.id === "logsRetention").savings, 33);
near("snapshots 1000 GB std = 50.00", snapshotsCost({ gb: 1000, archived: false, keepPct: 100 }).cost, 50);
near("snapshots 1000 GB archive tier = 12.50", snapshotsCost({ gb: 1000, archived: true, keepPct: 100 }).cost, 12.5);
near("archiving 1000 GB saves 37.50", snapshotsCost({ gb: 1000, archived: false, keepPct: 100 }).savings, 37.5);
near("1 idle ALB, 0 LCU = 16.43", lbCost({ albCount: 1, nlbCount: 0, avgLcu: 0 }).cost, 16.425);
near("1 ALB + 1 NLB at 1 LCU = 16.425+5.84+16.425+4.38", lbCost({ albCount: 1, nlbCount: 1, avgLcu: 1 }).cost, 43.07);
near("2 endpoints x 3 AZ + 100 GB = 43.80 + 1.00", endpointsCost({ count: 2, azs: 3, gbProcessed: 100, vpcs: 1 }).cost, 44.8);
near("centralize 3 VPCs saves 2/3 of hourly", endpointsCost({ count: 3, azs: 2, gbProcessed: 0, vpcs: 3 }).savings, 3 * 2 * 7.3 * (2 / 3));

// Internet egress tiers
const E = (gb, p) => egressTiered(gb, p).cost;
near("egress 0 GB = 0", E(0), 0);
near("egress 100 GB = 0 (free)", E(100), 0);
near("egress 101 GB = 0.09", E(101), 0.09);
near("egress 1100 GB = 90.00", E(1100), 90);
near("egress free + 10 TB = 921.60", E(100 + 10240), 921.6);
near("egress free + 10 TB + 1 GB = 921.685", E(100 + 10240 + 1), 921.685);
near("egress free + 50 TB = 4403.20", E(100 + 51200), 4403.2);
near("egress free + 50 TB + 1 GB = 4403.27", E(100 + 51200 + 1), 4403.27);
near("egress free + 150 TB = 11571.20", E(100 + 153600), 11571.2);
near("egress free + 150 TB + 1 GB = 11571.25", E(100 + 153600 + 1), 11571.25);
near("egress free + 150 TB + 1000 GB = 11621.20", E(100 + 153600 + 1000), 11621.2);
let mono = true;
for (let gb = 0, prev = -1; gb < 200000; gb += 997) {
  const c = E(gb);
  if (c < prev) mono = false;
  prev = c;
}
check("egress cost is monotonic", mono, true);

// Overrides are used; invalid overrides fall back to defaults
near("override natHour 0.1: 1 NAT 730h = 73", natCost({ count: 1, hours: 730, gbProcessed: 0 }, { natHour: 0.1 }).cost, 73);
near("override egressFreeGb 0: 100 GB = 9", E(100, { egressFreeGb: 0 }), 9);
near("override ipv4Hour via simulate", simulate({ ...ZERO, ipv4: { count: 10, idle: 0 } }, { ipv4Hour: 0.01 }).monthly, 73);
check("negative override falls back to default", resolvePrices({ natGb: -1 }).natGb, 0.045);
check("NaN override falls back to default", resolvePrices({ natGb: "abc" }).natGb, 0.045);
check("empty override falls back to default", resolvePrices({ natGb: "" }).natGb, 0.045);
check("zero override is allowed", resolvePrices({ natGb: 0 }).natGb, 0);
check("string number override parsed", resolvePrices({ natGb: "0.05" }).natGb, 0.05);

// Totals
const def = simulate(DEFAULT_INPUTS);
near("totals = sum of items", def.monthly, def.items.reduce((s, i) => s + i.cost, 0));
near("yearly = 12 x monthly", def.yearly, def.monthly * 12);
near("savings = sum of item savings", def.savings, def.items.reduce((s, i) => s + i.savings, 0));
check("all items present", def.items.map((i) => i.id).sort().join(","), [...ITEM_IDS].sort().join(","));
check("items sorted by cost desc", def.items.every((it, idx, a) => idx === 0 || a[idx - 1].cost >= it.cost), true);
check("all zero inputs = 0", simulate(ZERO).monthly, 0);

// Invariants over random inputs
let seed = 42;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const wild = () => pick([0, 1, rnd() * 10, rnd() * 1e4, rnd() * 1e6, -5, NaN, Infinity, "12", "", undefined, null, 1e12]);
let bad = 0;
for (let n = 0; n < 3000; n++) {
  const inputs = {
    nat: { count: wild(), hours: wild(), gbProcessed: wild(), s3DynamoPct: wild() },
    crossAz: { gb: wild(), kubernetes: rnd() > 0.5, keepLocalPct: wild() },
    egress: { gb: wild() },
    ipv4: { count: wild(), idle: wild() },
    logs: { ingestGb: wild(), retention: pick([1, 3, 6, 12, 24, "never", wild()]), ageMonths: wild(), logClass: pick(["standard", "ia", "x"]), debugPct: wild() },
    eks: { count: wild(), extended: wild(), version: "1.30" },
    ebs: { orphanedGb: wild(), orphanedType: pick(["gp2", "gp3"]), gp2Gb: wild() },
    snapshots: { gb: wild(), olderThanDays: wild(), archived: rnd() > 0.5, keepPct: wild() },
    lb: { albCount: wild(), nlbCount: wild(), avgLcu: wild() },
    endpoints: { count: wild(), azs: wild(), gbProcessed: wild(), vpcs: wild() },
  };
  const prices = rnd() > 0.7 ? { natGb: wild(), ebsGp3: wild(), egressTier1: wild(), logsIngestIa: wild() } : {};
  const res = simulate(inputs, prices);
  const nums = [res.monthly, res.yearly, res.savings, ...res.items.flatMap((i) => [i.cost, i.savings, ...i.recs.map((r) => r.savings ?? 0)])];
  const ok =
    nums.every((v) => Number.isFinite(v) && v >= 0) &&
    res.items.every((i) => i.savings <= i.cost + 1e-9 && i.recs.every((r) => r.savings === null || r.savings <= i.cost + 1e-9)) &&
    Math.abs(res.monthly - res.items.reduce((s, i) => s + i.cost, 0)) <= 1e-6 * Math.max(1, res.monthly) &&
    res.savings <= res.monthly + 1e-6 * Math.max(1, res.monthly);
  if (!ok) {
    bad++;
    if (bad <= 3) console.log("  bad case:", JSON.stringify(inputs), JSON.stringify(prices));
  }
}
check("3000 random combinations: finite, non-negative, savings <= cost, totals = sum", bad, 0);

console.log(failed === 0 ? "\nALL PASS" : `\n${failed} FAILED`);
process.exit(failed === 0 ? 0 : 1);
