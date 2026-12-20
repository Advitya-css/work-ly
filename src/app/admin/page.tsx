import { notFound } from "next/navigation";
import { cookies } from "next/headers";
import { PRESENT_COOKIE } from "@/lib/admin/present";
import { loadOverview } from "@/lib/admin/overview";
import { AdminTabs, PresentToggle } from "./admin-shell";
import { BarList, DailyBars, FunnelBars, HeatGrid, OCHRE, Spark, busiest } from "./charts";
import Image from "next/image";
import { Logo } from "@/components/shared/logo";
import { getCurrentUser } from "@/lib/auth";
import { adminCheck, logAdminRefusal } from "@/lib/admin-auth";
import { pool } from "@/lib/db/pool";
import { AdminClientActions } from "./client-actions";
import { Activity } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { BUSINESS } from "@/lib/business";
import { getRefundStatus } from "@/lib/payments/refund-window";
import { getFunnelReport, getRevenueSince } from "@/lib/attribution";
import { offerSales } from "@/lib/payments/offer-orders";
import { OFFERS, OFFER_KEYS } from "@/lib/payments/offers";
import { listSeatGroups, seatUsageReport } from "@/lib/payments/seat-codes";
import { seatReportText } from "@/lib/payments/seat-report-core";
import { isGroupCode } from "@/lib/payments/seat-codes-core";
import { PLAN_CHECKPOINT, PLAN_GOAL_USD, PLAN_START, planStatus } from "@/lib/revenue-plan";
import { getSprintSpots, listSprints } from "@/lib/sprint";
import { listPartners } from "@/lib/partners";
import { PARTNER_PERCENT, partnerSource } from "@/lib/partners-core";
import { SPRINT_STATUS_LABEL } from "@/lib/sprint-core";
import { PRO_SOURCE_ORDER, PRO_SOURCE_TITLE, proSource, type ProSourceKind } from "@/lib/pro-source";
import { isDisposableEmail } from "@/lib/disposable-email";
import { createSeatCodeAction, markSprintDeliveredAction, setInterestRuleAction, setSprintCapacityAction } from "./actions";
import { OutboxForm } from "./outbox-form";
import { FoundingTenQueue } from "./founding-ten-queue";
import { InterestLeads } from "./interest-leads";
import { loadEngagement, loadInterest } from "@/lib/activity/activity";
import {
  FEATURES,
  FEATURE_KEYS,
  RULE_DAILY_CAP,
  RULE_GAP_DAYS,
  RULE_TRIGGER_TEXT,
  hasPitch,
  interestEmail,
  maskEmail,
  pickRuleEmail,
  timeLabel,
  type FeatureKey,
} from "@/lib/activity/activity-core";
import { CheckoutCheck } from "./checkout-check";
import { foundingTenQueue } from "@/lib/founding-ten";
import { HEAT_LABEL, HEAT_ORDER } from "@/lib/founding-ten-core";
import { recentOutreach } from "@/lib/outreach";
import { OUTREACH_DAILY_CAP, addressLooksComplete } from "@/lib/outreach-core";

export const dynamic = "force-dynamic";

export default async function AdminDashboard({
  searchParams: searchParamsPromise,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  // Next 15+ hands searchParams over as a Promise. Reading .key off the
  // Promise itself gave undefined, so this page 404'd for everyone.
  const searchParams = await searchParamsPromise;
  // 1. Double Security Check (Secret Key + Admin Email)
  const rawKey = searchParams.key;
  const user = await getCurrentUser();
  const check = adminCheck(rawKey, user ? user.email : null);
  if (check !== "ok") {
    logAdminRefusal("/admin", check);
    // A wrong key is a plain "not found", so the page gives nothing away.
    // With the right key, say what's missing instead of a 404 that looks
    // like a broken page.
    if (check === "signed-out" || check === "wrong-account") return <AdminSignIn signedIn={check === "wrong-account"} />;
    return notFound();
  }
  // From here on, the key exactly as the secret has it (a "+" that arrived
  // as a space is put back) for the forms and buttons below.
  const key = (process.env.ADMIN_SECRET ?? "").trim().replace(/^(["'])(.*)\1$/, "$2").trim();

  // 2. Fetch Stats
  const { rows: stats } = await pool.query(`
    SELECT 
      COUNT(*) as total_users,
      COUNT(*) FILTER (WHERE "isPro" = true AND ("proUntil" IS NULL OR "proUntil" > now()) AND COALESCE("proPlan", '') NOT IN ('trial', 'referral')) as pro_users,
      (SELECT COUNT(*) FROM career_pathways) as total_pathways
    FROM users
  `);

  const { total_users, pro_users, total_pathways } = stats[0];

  // The $10,000 plan: money kept since 28 Sep, sales by offer, Sprints,
  // seat codes and partner payouts.
  const [revenue, sales, sprints, spots, seatGroups] = await Promise.all([
    getRevenueSince(PLAN_START).catch(() => null),
    offerSales(PLAN_START).catch(() => null),
    listSprints().catch(() => []),
    getSprintSpots(),
    listSeatGroups().catch(() => []),
  ]);
  const plan = planStatus((revenue?.paidCents ?? 0) - (revenue?.refundedCents ?? 0));
  const offerOrders = sales ? OFFER_KEYS.reduce((n, k) => n + sales[k].orders, 0) : 0;
  const offerCents = sales ? OFFER_KEYS.reduce((n, k) => n + sales[k].cents, 0) : 0;
  // Every partner who signed up on /partners, plus any partner-* source that
  // brought a sale without signing up (a link you gave out by hand).
  const joined = await listPartners().catch(() => []);
  const partnerSources = new globalThis.Map<string, string | null>(joined.map((p) => [partnerSource(p.slug), p.email]));
  for (const source of Object.keys(revenue?.bySource ?? {})) {
    if (source.startsWith("partner-") && !partnerSources.has(source)) partnerSources.set(source, null);
  }
  const partners = [...partnerSources.entries()]
    .map(([source, email]) => ({ source, email, ...(revenue?.bySource[source] ?? { orders: 0, cents: 0 }) }))
    .sort((a, b) => b.cents - a.cents);
  const newCode = typeof searchParams.newcode === "string" ? searchParams.newcode : null;
  const reportFor = typeof searchParams.report === "string" && isGroupCode(searchParams.report) ? searchParams.report : null;
  const usage = reportFor ? await seatUsageReport(reportFor).catch(() => null) : null;
  const sentRecently = await recentOutreach(30).catch(() => []);
  const queue = await foundingTenQueue(60).catch(() => ({ rows: [], offer: null }));
  const sentToday = sentRecently.filter((r) => r.day === new Date().toISOString().slice(0, 10)).length;
  const emailTo = typeof searchParams.to === "string" ? searchParams.to.slice(0, 200) : "";
  const dollars = (n: number) => `$${n.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;

  // Revenue by channel - the growth scoreboard. Ranked by revenue, not traffic.
  const funnel = await getFunnelReport(30).catch(() => null);
  const usd = (cents: number) => `$${(cents / 100).toFixed(2)}`;
  const pct = (a: number, b: number) => (b > 0 ? `${Math.round((a / b) * 100)}%` : "-");

  // Refunds: everyone whose money-back window is open or closed in the last
  // 30 days, with how many Pro AI tools they've used - and a lookup by email.
  const { rows: refundRows } = await pool.query(`
    SELECT u.email, u."proPlan", r.count AS used, r.expires_at AS until
      FROM rate_limits r
      JOIN users u ON r.key = 'refund_window_' || u.id
     WHERE r.expires_at > now() - interval '30 days'
     ORDER BY r.expires_at DESC
     LIMIT 100
  `);
  const lookupEmail = typeof searchParams.refund === "string" ? searchParams.refund.trim().toLowerCase() : "";
  let lookup: { email: string; verdict: string } | null = null;
  if (lookupEmail) {
    const { rows } = await pool.query(`SELECT id, email FROM users WHERE lower(email) = $1 LIMIT 1`, [lookupEmail]);
    if (!rows[0]) {
      lookup = { email: lookupEmail, verdict: "No Work-ly account with this email. Check the email on their Polar order." };
    } else {
      const status = await getRefundStatus(rows[0].id as string);
      lookup = {
        email: rows[0].email as string,
        verdict: !status
          ? "No money-back window on record (bought before the light-use rule started, or never bought). Decide yourself."
          : status.eligible
            ? `Eligible - refund in full. ${status.used} of ${status.limit} Pro AI tools used; window open until ${status.until?.toLocaleDateString("en-GB")}.`
            : status.until && status.until.getTime() <= Date.now()
              ? `Not eligible - the ${BUSINESS.refundDays}-day window closed on ${status.until.toLocaleDateString("en-GB")}.`
              : `Not eligible - ${status.used} Pro AI tools used (limit ${status.limit}).`,
      };
    }
  }

  // How every Pro account got Pro (lib/pro-source.ts): a paid plan, the
  // Sprint, a seat or gift code, a free code, the trial - counted across all
  // users, not just this page.
  const PRO_SOURCE_COLUMNS = `u."isPro", u."proPlan", u."proUntil",
      (SELECT b.code FROM beta_codes b WHERE b."usedByUserId" = u.id ORDER BY b."usedAt" DESC NULLS LAST LIMIT 1) AS code_used,
      EXISTS (SELECT 1 FROM rate_limits r WHERE r.key = 'refund_first_' || u.id) AS has_paid`;
  const toSource = (r: Record<string, unknown>) =>
    proSource({
      isPro: Boolean(r.isPro),
      proPlan: (r.proPlan as string | null) ?? null,
      proUntil: (r.proUntil as Date | null) ?? null,
      codeUsed: (r.code_used as string | null) ?? null,
      hasPaid: Boolean(r.has_paid),
    });
  const { rows: proRows } = await pool
    .query(`SELECT u.email, ${PRO_SOURCE_COLUMNS} FROM users u WHERE u."isPro" = true OR EXISTS (SELECT 1 FROM rate_limits r WHERE r.key = 'refund_first_' || u.id)`)
    .catch(() => ({ rows: [] as Record<string, unknown>[] }));
  const proCounts = new globalThis.Map<ProSourceKind, number>();
  for (const r of proRows) {
    const k = toSource(r).kind;
    proCounts.set(k, (proCounts.get(k) ?? 0) + 1);
  }

  // What people spend their time on, and who looks closest to paying.
  const interest = await loadInterest().catch((e) => {
    console.warn("[workly:admin] interest:", e instanceof Error ? e.message : e);
    return { leads: [], totals: [], approved: new Set<FeatureKey>(), offerLine: null };
  });
  const interestLeads = interest.leads.filter((l) => l.standing !== "pro");
  const ruleFeatures = FEATURE_KEYS.filter((k) => hasPitch(k) && FEATURES[k].access !== "free");
  const ruleMatches = (feature: FeatureKey) =>
    interestLeads.filter(
      (l) =>
        pickRuleEmail({
          uses: l.uses,
          standing: l.standing,
          optedOut: l.optedOut,
          sentFor: new Set(l.sentFor),
          lastSentAt: l.lastInterestAt,
          approved: new Set([feature]),
        }) === feature,
    ).length;

  // 3. Fetch Paginated Users (Safe for scaling)
  const page = Number(searchParams.page) || 1;
  const limit = 50;
  const offset = (page - 1) * limit;

  const { rows: users } = await pool.query(`
    SELECT
      u.id, u.email, u.name, u."createdAt",
      (SELECT MAX(g."primaryTargetRole") FROM career_goals g WHERE g."userId" = u.id) AS target_role,
      (SELECT COUNT(*) FROM career_pathways p WHERE p."userId" = u.id) AS pathways_count,
      -- What each person actually did, for personal follow-up: did they add
      -- a resume, and how many jobs did they check?
      (SELECT COUNT(*) FROM documents d WHERE d."userId" = u.id) AS resumes,
      (SELECT COUNT(*) FROM jobs j WHERE j."userId" = u.id) AS jobs_checked,
      (SELECT MAX(j."createdAt") FROM jobs j WHERE j."userId" = u.id) AS last_check,
      ${PRO_SOURCE_COLUMNS}
    FROM users u
    ORDER BY u."createdAt" DESC
    LIMIT $1 OFFSET $2
  `, [limit, offset]);

  // Present mode hides every email and name, for showing this page to someone.
  const present = (await cookies()).get(PRESENT_COOKIE)?.value === "1";
  const m = (e: string | null | undefined) => (present ? maskEmail(e ?? "") : (e ?? ""));

  // The overview: history from Work-ly's own tables, plus the activity tracker's daily totals.
  const now = new Date();
  const [overview, engagement] = await Promise.all([
    loadOverview(30, now).catch(() => ({ signups: [], checks: [], funnel: { signedUp: 0, addedResume: 0, checkedJob: 0, triedPro: 0, paid: 0 } })),
    loadEngagement(30, now).catch(() => ({ daily: [], hours: Array.from({ length: 7 }, () => Array<number>(24).fill(0)) })),
  ]);
  const sum = (rows: { count: number }[]) => rows.reduce((a, r) => a + r.count, 0);
  const newThisWeek = sum(overview.signups.slice(-7));
  const newLastWeek = sum(overview.signups.slice(-14, -7));
  const delta = (a: number, b: number) => (b > 0 ? `${a >= b ? "+" : ""}${Math.round(((a - b) / b) * 100)}%` : "");
  const nowSecs = now.getTime() / 1000;
  const activeWithin = (days: number) => interest.leads.filter((l) => l.lastSeen && nowSecs - l.lastSeen < days * 86_400).length;
  const activeToday = activeWithin(1);
  const active7 = activeWithin(7);
  const active30 = activeWithin(30);
  const secs7 = engagement.daily.slice(-7).reduce((a, d) => a + d.secs, 0);
  const ups7 = engagement.daily.slice(-7).reduce((a, d) => a + d.upgrades, 0);
  const warmLeads = interestLeads.filter((l) => l.score >= 15).length;
  const checkoutLeads = interestLeads.filter((l) => l.checkoutOpen).length;
  const trialEndedLeads = interestLeads.filter((l) => l.standing === "trial_ended").length;

  const peak = busiest(engagement.hours);
  const funnelSteps = [
    { label: "Signed up", value: overview.funnel.signedUp, verb: "signed up" },
    { label: "Added a resume", value: overview.funnel.addedResume, verb: "added a resume" },
    { label: "Checked a job", value: overview.funnel.checkedJob, verb: "checked a job" },
    { label: "Tried Pro", value: overview.funnel.triedPro, verb: "tried Pro" },
    { label: "Paid", value: overview.funnel.paid, verb: "paid" },
  ];
  // The step that loses the most people, for one plain sentence under the funnel.
  const drop = funnelSteps.slice(1).reduce<{ to: string; lost: number; from: number; fromVerb: string } | null>((worst, step, i) => {
    const prev = funnelSteps[i];
    const lost = prev.value - step.value;
    return lost > 0 && (!worst || lost / Math.max(1, prev.value) > worst.lost / Math.max(1, worst.from))
      ? { to: step.label.toLowerCase(), lost, from: prev.value, fromVerb: prev.verb }
      : worst;
  }, null);

  return (
    <div className="min-h-screen bg-background text-foreground antialiased">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 pb-16 pt-8 md:px-10">
        <header className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-4">
            <Logo />
            <span className="h-7 w-px bg-border" aria-hidden />
            <div className="flex items-center gap-2.5">
              <Image src="/workly-bot-face.png" alt="" width={30} height={30} className="size-[30px] object-contain" priority />
              <div className="leading-tight">
                <h1 className="font-display text-[22px] font-extrabold tracking-tight text-foreground">Admin</h1>
                <p className="text-[13px] text-muted-foreground">
                  {now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Kolkata" })} · updated{" "}
                  {now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" })} IST
                </p>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <PresentToggle on={present} />
            {!present && <AdminClientActions adminKey={key as string} />}
          </div>
        </header>

        <AdminTabs
          tabs={[
            {
              id: "overview",
              label: "Overview",
              content: (
                <>
                  <section aria-label="This week" className="grid grid-cols-2 overflow-hidden rounded-xl border border-border bg-card lg:grid-cols-4">
                    <Kpi label="Users" value={Number(total_users).toLocaleString("en-US")} note={`+${newThisWeek} this week${newLastWeek ? `, ${delta(newThisWeek, newLastWeek)} on last week` : ""}`}>
                      <Spark values={overview.signups.map((d) => d.count)} label="Sign-ups per day, last 30 days" />
                    </Kpi>
                    <Kpi label="Active this week" value={String(active7)} note={`${activeToday} today, ${active30} in the last 30 days`}>
                      <Spark values={engagement.daily.map((d) => d.people)} label="Active people per day" />
                    </Kpi>
                    <Kpi label="Time in Work-ly this week" value={timeLabel(secs7)} note={active7 ? `${timeLabel(secs7 / Math.max(1, active7))} for each active person` : "Counted from this deploy on"}>
                      <Spark values={engagement.daily.map((d) => d.secs)} label="Active time per day" />
                    </Kpi>
                    <Kpi label="Pro clicks this week" value={String(ups7)} note="Locked Pro buttons people clicked">
                      <Spark values={engagement.daily.map((d) => d.upgrades)} color={OCHRE} label="Pro clicks per day" />
                    </Kpi>
                  </section>

                  <dl className="grid grid-cols-2 gap-x-8 gap-y-4 border-y border-border py-4 sm:grid-cols-4">
                    <Stat label="Pro accounts" value={String(pro_users)} note={`${overview.funnel.paid} paid`} />
                    <Stat label="Revenue since 28 Sep" value={usd(Math.round(plan.bankedUsd * 100))} note={`${plan.goalPct}% of ${dollars(PLAN_GOAL_USD)}`} />
                    <Stat label="Sign-up to paid" value={pct(overview.funnel.paid, overview.funnel.signedUp)} note={`${overview.funnel.paid} of ${overview.funnel.signedUp}`} />
                    <Stat label="Warm leads" value={String(warmLeads)} note={`${checkoutLeads} at checkout, ${trialEndedLeads} after trial`} />
                  </dl>

                  <div className="grid gap-6 lg:grid-cols-2">
                    <Panel title="Sign-ups" description="New accounts per day, last 30 days." aside={`${sum(overview.signups)} in 30 days`}>
                      <DailyBars data={overview.signups.map((d) => ({ day: d.day, value: d.count }))} label="Sign-ups per day" />
                    </Panel>
                    <Panel title="Jobs checked" description="Job postings people checked with Work-ly per day." aside={`${sum(overview.checks)} in 30 days`}>
                      <DailyBars data={overview.checks.map((d) => ({ day: d.day, value: d.count }))} label="Jobs checked per day" />
                    </Panel>
                    <Panel title="Active people" description="Signed-in people who used Work-ly each day." aside={`${active30} in 30 days`}>
                      <DailyBars data={engagement.daily.map((d) => ({ day: d.day, value: d.people }))} label="Active people per day" />
                    </Panel>
                    <Panel title="Pro clicks" description="Times a locked Pro button opened the upgrade window, per day." aside={`${sum(engagement.daily.map((d) => ({ count: d.upgrades })))} in 30 days`}>
                      <DailyBars data={engagement.daily.map((d) => ({ day: d.day, value: d.upgrades }))} color={OCHRE} label="Pro clicks per day" />
                    </Panel>
                  </div>

                  <div className="grid gap-6 lg:grid-cols-5">
                    <Panel className="lg:col-span-3" title="From sign-up to paying" description="Every account, and how far it got. The small number is the share that made it from the step before.">
                      <FunnelBars steps={funnelSteps} />
                      {drop && (
                        <p className="rounded-lg bg-accent px-4 py-3 text-sm text-accent-foreground">
                          Most people stop before <span className="font-semibold">{drop.to}</span>: {drop.lost} of the {drop.from} who {drop.fromVerb} didn&apos;t get that far.
                        </p>
                      )}
                    </Panel>
                    <Panel className="lg:col-span-2" title="Where the time goes" description="Active time per feature, everyone, last 180 days.">
                      {interest.totals.length === 0 ? (
                        <Empty>Fills in as people use Work-ly after this deploy.</Empty>
                      ) : (
                        <BarList
                          items={interest.totals.slice(0, 8).map((t) => ({
                            label: FEATURES[t.key].label,
                            value: t.secs,
                            display: timeLabel(t.secs),
                            sub: `${t.people} ${t.people === 1 ? "person" : "people"}`,
                          }))}
                        />
                      )}
                    </Panel>
                  </div>

                  <Panel title="When people use Work-ly" description="Active time by weekday and hour, in each person's own time zone. Deeper plum is busier; hover a square for the minutes.">
                    {peak ? (
                      <div className="flex flex-col gap-6 xl:flex-row xl:items-start xl:gap-12">
                        <div className="overflow-x-auto">
                          <HeatGrid grid={engagement.hours} label="Active time by weekday and hour" />
                        </div>
                        <dl className="grid shrink-0 grid-cols-2 gap-x-8 gap-y-4 text-sm xl:w-56 xl:grid-cols-1">
                          <div>
                            <dt className="text-[13px] text-muted-foreground">Busiest hour</dt>
                            <dd className="font-medium text-foreground">{peak.hour}</dd>
                          </div>
                          <div>
                            <dt className="text-[13px] text-muted-foreground">Busiest day</dt>
                            <dd className="font-medium text-foreground">{peak.day}</dd>
                          </div>
                        </dl>
                      </div>
                    ) : (
                      <Empty>Fills in as people use Work-ly after this deploy.</Empty>
                    )}
                  </Panel>
                </>
              ),
            },
            {
              id: "leads",
              label: "Leads",
              badge: warmLeads || null,
              anchors: ["interest-leads", "interest"],
              content: (
                <>
                  <section id="interest-leads" className="scroll-mt-20 space-y-4 rounded-xl border border-border bg-card p-5 sm:p-6">
                    <div className="flex flex-col gap-1">
                      <h2 className="font-display text-[17px] font-bold text-foreground">Leads by interest</h2>
                      <p className="mt-0.5 max-w-3xl text-[13px] leading-relaxed text-muted-foreground">
                        Everyone not paying yet, closest to paying first: Pro clicks and an unfinished checkout count most, then time in
                        Pro tools, fading after two weeks away. Open one to see everything they used and an email about the feature they
                        use most. Nothing goes out until you press Send.
                      </p>
                    </div>
                    <InterestLeads
                      adminKey={key as string}
                      present={present}
                      items={interestLeads.map((l) => ({
                        userId: l.userId,
                        email: m(l.email),
                        standing: l.standing,
                        score: l.score,
                        lastSeen: l.lastSeen,
                        checkoutOpen: l.checkoutOpen,
                        uses: l.uses,
                        top: l.top?.key ?? null,
                        draft: present && l.top ? interestEmail({ firstName: null, feature: l.top.key, triedPro: l.top.upgrades > 0, offerLine: interest.offerLine }) : l.draft,
                        sentFor: l.sentFor,
                        optedOut: l.optedOut,
                      }))}
                    />
                  </section>
                  <section id="interest" className="scroll-mt-20 space-y-4 rounded-xl border border-border bg-card p-5 sm:p-6">
                    <div className="flex flex-col gap-1">
                      <h2 className="font-display text-[17px] font-bold text-foreground">What people use</h2>
                      <p className="mt-0.5 max-w-3xl text-[13px] leading-relaxed text-muted-foreground">
                        Active time on each feature (counted only while the tab is open and someone is using it), and how often a locked
                        Pro button there opened the upgrade window. Everyone except you, last 180 days.
                      </p>
                    </div>
                    {interest.totals.length === 0 ? (
                      <p className="mt-0.5 max-w-3xl text-[13px] leading-relaxed text-muted-foreground">Nothing recorded yet. It fills in as people use Work-ly after this deploy.</p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead className="text-xs text-muted-foreground">
                            <tr>
                              <th className="py-1.5 text-left font-medium">Feature</th>
                              <th className="py-1.5 text-right font-medium">People</th>
                              <th className="py-1.5 text-right font-medium">Time</th>
                              <th className="py-1.5 text-right font-medium">Pro clicks</th>
                            </tr>
                          </thead>
                          <tbody className="text-foreground/80">
                            {interest.totals.map((t) => (
                              <tr key={t.key} className="border-t border-border">
                                <td className="py-1.5">
                                  {FEATURES[t.key].label}
                                  {FEATURES[t.key].access !== "free" && <span className="ml-1.5 text-xs text-primary">Pro</span>}
                                </td>
                                <td className="py-1.5 text-right tabular-nums">{t.people}</td>
                                <td className="py-1.5 text-right tabular-nums">{timeLabel(t.secs)}</td>
                                <td className="py-1.5 text-right tabular-nums">{t.upgrades || ""}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </section>
                </>
              ),
            },
            {
              id: "emails",
              label: "Emails",
              anchors: ["interest-rules", "founding-ten", "outbox"],
              content: (
                <>
                  <section id="interest-rules" className="scroll-mt-20 space-y-4 rounded-xl border border-border bg-card p-5 sm:p-6">
                    <div className="flex flex-col gap-1">
                      <h2 className="font-display text-[17px] font-bold text-foreground">Automatic emails</h2>
                      <p className="mt-0.5 max-w-3xl text-[13px] leading-relaxed text-muted-foreground">
                        One email per Pro feature, sent once a day by the lifecycle run to people who keep reaching for it. All start
                        off: read each one, and switch it on only if you&apos;re happy with the wording. Each person gets at most one of
                        these every {RULE_GAP_DAYS} days and never the same one twice; at most {RULE_DAILY_CAP} a day, inside your
                        outbox limit, with an unsubscribe link. Sent to: {RULE_TRIGGER_TEXT.charAt(0).toLowerCase() + RULE_TRIGGER_TEXT.slice(1)}.
                      </p>
                    </div>
                    <ul className="flex flex-col border-t border-border">
                      {ruleFeatures.map((feature) => {
                        const on = interest.approved.has(feature);
                        const sample = interestEmail({ firstName: "Priya", feature, triedPro: true, offerLine: interest.offerLine });
                        const matches = ruleMatches(feature);
                        return (
                          <li key={feature} className="border-b border-border py-3">
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                              <span className={`size-2 shrink-0 rounded-full ${on ? "bg-success" : "bg-border"}`} aria-hidden />
                              <span className="min-w-0 flex-1 text-sm">
                                <span className="font-medium text-foreground">{FEATURES[feature].label}</span>
                                <span className="ml-2 text-muted-foreground">{on ? "On" : "Off"}</span>
                              </span>
                              <span className="text-[13px] tabular-nums text-muted-foreground">
                                {matches} {matches === 1 ? "person" : "people"} would get it now
                              </span>
                              <form action={setInterestRuleAction}>
                                <input type="hidden" name="key" value={key as string} />
                                <input type="hidden" name="feature" value={feature} />
                                <input type="hidden" name="on" value={on ? "0" : "1"} />
                                <button
                                  type="submit"
                                  className="h-8 rounded-md border border-border bg-card px-3 text-[13px] font-medium text-foreground transition-colors hover:bg-muted"
                                >
                                  {on ? "Switch off" : "Approve and switch on"}
                                </button>
                              </form>
                            </div>
                            {sample && (
                              <details className="mt-1.5 pl-6">
                                <summary className="cursor-pointer text-[13px] text-primary underline-offset-4 hover:underline">Read the email</summary>
                                <div className="mt-2 max-w-3xl rounded-lg bg-muted/60 p-4 text-sm text-foreground/85">
                                  <p className="font-medium text-foreground">{sample.subject}</p>
                                  <p className="mt-2 whitespace-pre-line leading-relaxed">{sample.body}</p>
                                </div>
                              </details>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                  <section id="founding-ten" className="scroll-mt-20 space-y-4 rounded-xl border border-border bg-card p-5 sm:p-6">
                    <div className="flex flex-col gap-1">
                      <h2 className="font-display text-[17px] font-bold text-foreground">Founding ten: personal emails</h2>
                      <p className="mt-0.5 max-w-3xl text-[13px] leading-relaxed text-muted-foreground">
                        Free accounts worth a personal note, hottest first, each with an email already written from what they did. Open
                        one, read it, edit if you like, press Send. {sentToday} of {OUTREACH_DAILY_CAP} sent today; aim for 15-20 a day
                        and answer every reply the same day.
                        {queue.offer?.saleLine ? " The live sale is in every email." : queue.offer ? "" : " No offer is live in Polar, so the emails don't mention one."}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {HEAT_ORDER.map((h) => `${HEAT_LABEL[h]}: ${queue.rows.filter((r) => r.heat === h).length}`).join(" · ")}
                      </p>
                    </div>
                    {present ? (
                      <p className="text-sm text-muted-foreground">Names, addresses and drafts are hidden while presenting.</p>
                    ) : (
                      <FoundingTenQueue
                      adminKey={key as string}
                      items={queue.rows.map((r) => ({ ...r, signedUp: r.signedUp.toISOString() }))}
                    />
                    )}
                  </section>
                  {!present && (
                    <>
                  <section id="outbox" className="scroll-mt-20 space-y-4 rounded-xl border border-border bg-card p-5 sm:p-6">
                    <div>
                      <h2 className="font-display text-[17px] font-bold text-foreground">Email someone</h2>
                      <p className="mt-0.5 max-w-3xl text-[13px] leading-relaxed text-muted-foreground">
                        One personal email at a time, from advitya@work-ly.in through Resend. {sentToday} of {OUTREACH_DAILY_CAP} sent today.
                        Use &quot;Email&quot; next to anyone in the Users tab to fill in their address.
                      </p>
                    </div>
                    <OutboxForm adminKey={key as string} initialTo={emailTo} addressOk={addressLooksComplete(BUSINESS.address)} />
                    {sentRecently.length > 0 && (
                      <details className="text-sm text-muted-foreground">
                        <summary className="cursor-pointer text-foreground/80">Sent recently ({sentRecently.length})</summary>
                        <ul className="mt-2 space-y-1">
                          {sentRecently.map((r) => (
                            <li key={`${r.day}-${m(r.email)}`}>
                              <span className="text-muted-foreground">{r.day}</span> · {m(r.email)}
                              {r.times > 1 ? ` (${r.times}x)` : ""}
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </section>
                    </>
                  )}
                </>
              ),
            },
            {
              id: "revenue",
              label: "Revenue",
              anchors: ["how-pro", "channels", "partners", "refunds"],
              content: (
                <>
                  <section className="scroll-mt-20 space-y-4 rounded-xl border border-border bg-card p-5 sm:p-6">
                    <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
                      <div>
                        <h2 className="font-display text-[17px] font-bold text-foreground">Revenue vs {dollars(PLAN_GOAL_USD)} by 31 Dec</h2>
                        <p className="mt-0.5 max-w-3xl text-[13px] leading-relaxed text-muted-foreground">
                          Paid orders since 28 Sep minus refunds, before {BUSINESS.paymentProvider}&apos;s fees.
                          {plan.week ? ` Week ${plan.week.week}: ${plan.week.job}.` : ""} {plan.daysLeft} days left.
                        </p>
                      </div>
                      <p className="text-3xl font-bold tabular-nums text-foreground">{usd(Math.round(plan.bankedUsd * 100))}</p>
                    </div>
                    <div className="h-3 w-full overflow-hidden rounded-full bg-muted" role="img" aria-label={`${plan.goalPct}% of the goal`}>
                      <div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(1, plan.goalPct)}%` }} />
                    </div>
                    <div className="grid gap-3 text-sm sm:grid-cols-3">
                      <p className="rounded-md border border-border bg-background p-3 text-foreground/80">
                        Plan says today: <span className="font-semibold text-foreground">{dollars(plan.targetTodayUsd)}</span>
                      </p>
                      <p className="rounded-md border border-border bg-background p-3 text-foreground/80">
                        {plan.aheadUsd >= 0 ? "Ahead by " : "Behind by "}
                        <span className={plan.aheadUsd >= 0 ? "font-semibold text-success" : "font-semibold text-warning"}>
                          {dollars(Math.abs(plan.aheadUsd))}
                        </span>
                      </p>
                      <p className="rounded-md border border-border bg-background p-3 text-foreground/80">
                        Checkpoint 30 Nov: <span className="font-semibold text-foreground">{dollars(PLAN_CHECKPOINT.usd)}</span>
                        {revenue && revenue.refundedCents > 0 ? ` · refunds ${usd(revenue.refundedCents)}` : ""}
                      </p>
                    </div>
                    {sales && (
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead className="text-left text-muted-foreground">
                            <tr>
                              <th className="py-2 pr-4 font-medium">Sold since 28 Sep</th>
                              <th className="py-2 pr-4 text-right font-medium">Orders</th>
                              <th className="py-2 text-right font-medium">Revenue</th>
                            </tr>
                          </thead>
                          <tbody className="tabular-nums">
                            <tr className="border-t border-border">
                              <td className="py-2 pr-4 text-foreground">Pro plans (Monthly, 3-Month, Yearly)</td>
                              <td className="py-2 pr-4 text-right">{Math.max(0, (revenue?.orders ?? 0) - offerOrders)}</td>
                              <td className="py-2 text-right">{usd(Math.max(0, (revenue?.paidCents ?? 0) - offerCents))}</td>
                            </tr>
                            {OFFER_KEYS.map((k) => (
                              <tr key={k} className="border-t border-border">
                                <td className="py-2 pr-4 text-foreground">
                                  {OFFERS[k].name} <span className="text-muted-foreground">({OFFERS[k].price})</span>
                                </td>
                                <td className="py-2 pr-4 text-right">{sales[k].orders}</td>
                                <td className="py-2 text-right">{usd(sales[k].cents)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </section>
                  <section id="channels" className="scroll-mt-20 space-y-4 rounded-xl border border-border bg-card p-5 sm:p-6">
                    <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
                      <div>
                        <h2 className="font-display text-[17px] font-bold text-foreground">Paying customers by channel (last 30 days)</h2>
                        <p className="mt-0.5 max-w-3xl text-[13px] leading-relaxed text-muted-foreground">
                          Credited to the first link or site that brought each visitor. Ranked by revenue, not traffic.
                        </p>
                      </div>
                      {funnel && (
                        <p className="text-sm text-foreground/80">
                          Last 7 days: <span className="font-semibold text-foreground">{funnel.paidLast7} paid</span> ·{" "}
                          <span className="font-semibold text-foreground">{usd(funnel.revenueLast7Cents)}</span>
                        </p>
                      )}
                    </div>
                    {!funnel ? (
                      <p className="mt-0.5 max-w-3xl text-[13px] leading-relaxed text-muted-foreground">Couldn&apos;t load the channel report.</p>
                    ) : funnel.rows.length === 0 ? (
                      <p className="mt-0.5 max-w-3xl text-[13px] leading-relaxed text-muted-foreground">No tracked visits yet. Share links with ?utm_source=... to start.</p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead className="text-left text-muted-foreground">
                            <tr>
                              <th className="py-2 pr-4 font-medium">Channel</th>
                              <th className="py-2 pr-4 text-right font-medium">Free checks</th>
                              <th className="py-2 pr-4 text-right font-medium">Signups</th>
                              <th className="py-2 pr-4 text-right font-medium">Saw offer</th>
                              <th className="py-2 pr-4 text-right font-medium">Checkouts</th>
                              <th className="py-2 pr-4 text-right font-medium">Paid</th>
                              <th className="py-2 pr-4 text-right font-medium">Revenue</th>
                              <th className="py-2 text-right font-medium">Signup → paid</th>
                            </tr>
                          </thead>
                          <tbody className="tabular-nums">
                            {funnel.rows.map((r) => (
                              <tr key={r.channel} className="border-t border-border">
                                <td className="py-2 pr-4 text-foreground">{r.channel}</td>
                                <td className="py-2 pr-4 text-right">{r.checks}</td>
                                <td className="py-2 pr-4 text-right">{r.signups}</td>
                                <td className="py-2 pr-4 text-right">{r.offers}</td>
                                <td className="py-2 pr-4 text-right">{r.checkouts}</td>
                                <td className="py-2 pr-4 text-right font-semibold text-foreground">{r.paid}</td>
                                <td className="py-2 pr-4 text-right font-semibold text-foreground">{usd(r.revenueCents)}</td>
                                <td className="py-2 text-right">{pct(r.paid, r.signups)}</td>
                              </tr>
                            ))}
                            <tr className="border-t border-border font-semibold text-foreground">
                              <td className="py-2 pr-4">Total</td>
                              <td className="py-2 pr-4 text-right">{funnel.totals.checks}</td>
                              <td className="py-2 pr-4 text-right">{funnel.totals.signups}</td>
                              <td className="py-2 pr-4 text-right">{funnel.totals.offers}</td>
                              <td className="py-2 pr-4 text-right">{funnel.totals.checkouts}</td>
                              <td className="py-2 pr-4 text-right">{funnel.totals.paid}</td>
                              <td className="py-2 pr-4 text-right">{usd(funnel.totals.revenueCents)}</td>
                              <td className="py-2 text-right">{pct(funnel.totals.paid, funnel.totals.signups)}</td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    )}
                  </section>
                  <div className="grid gap-6 lg:grid-cols-2">
                  <section id="how-pro" className="scroll-mt-20 space-y-3 rounded-xl border border-border bg-card p-5 sm:p-6">
                    <div>
                      <h2 className="font-display text-[17px] font-bold text-foreground">How people got Pro</h2>
                      <p className="mt-0.5 max-w-3xl text-[13px] leading-relaxed text-muted-foreground">
                        Every account with Pro now, or that paid before. The Users tab shows each person&apos;s source and code.
                      </p>
                    </div>
                    {proRows.length === 0 ? (
                      <p className="mt-0.5 max-w-3xl text-[13px] leading-relaxed text-muted-foreground">No Pro accounts yet.</p>
                    ) : (
                      <table className="w-full text-sm">
                        <tbody className="tabular-nums">
                          {PRO_SOURCE_ORDER.filter((k) => proCounts.get(k)).map((k) => (
                            <tr key={k} className="border-t border-border">
                              <td className="py-2 pr-4 text-foreground">{PRO_SOURCE_TITLE[k]}</td>
                              <td className="py-2 text-right font-semibold text-foreground">{proCounts.get(k)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </section>
                  <section id="partners" className="scroll-mt-20 space-y-3 rounded-xl border border-border bg-card p-5 sm:p-6">
                    <div>
                      <h2 className="font-display text-[17px] font-bold text-foreground">Partner payouts ({PARTNER_PERCENT}%)</h2>
                      <p className="mt-0.5 max-w-3xl text-[13px] leading-relaxed text-muted-foreground">
                        Partners sign up at /partners and get work-ly.in/?ref=partner-<em>name</em>. Orders from visitors who first arrived
                        through a link, since 28 Sep. Pay monthly once someone is owed $25 or more.
                      </p>
                    </div>
                    {partners.length === 0 ? (
                      <p className="mt-0.5 max-w-3xl text-[13px] leading-relaxed text-muted-foreground">No partners yet.</p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead className="text-left text-muted-foreground">
                            <tr>
                              <th className="py-2 pr-4 font-medium">Partner</th>
                              <th className="py-2 pr-4 text-right font-medium">Orders</th>
                              <th className="py-2 pr-4 text-right font-medium">Revenue</th>
                              <th className="py-2 text-right font-medium">Owed (30%)</th>
                            </tr>
                          </thead>
                          <tbody className="tabular-nums">
                            {partners.map((p) => (
                              <tr key={p.source} className="border-t border-border">
                                <td className="py-2 pr-4 text-foreground">
                                  {p.source.replace(/^partner-/, "")}
                                  {p.email ? <span className="text-muted-foreground"> · {m(p.email)}</span> : <span className="text-muted-foreground"> · not signed up</span>}
                                </td>
                                <td className="py-2 pr-4 text-right">{p.orders}</td>
                                <td className="py-2 pr-4 text-right">{usd(p.cents)}</td>
                                <td className="py-2 text-right font-semibold text-foreground">{usd(Math.round((p.cents * PARTNER_PERCENT) / 100))}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </section>
                  </div>
                  <section id="refunds" className="scroll-mt-20 space-y-4 rounded-xl border border-border bg-card p-5 sm:p-6">
                    <div>
                      <h2 className="font-display text-[17px] font-bold text-foreground">Refund requests</h2>
                      <p className="mt-0.5 max-w-3xl text-[13px] leading-relaxed text-muted-foreground">
                        Before refunding in Polar: a first purchase qualifies within {BUSINESS.refundDays} days while the buyer has used
                        fewer than {BUSINESS.refundUsageLimit} Pro AI tools.
                      </p>
                    </div>
                    {!present && (
                    <form method="get" className="flex flex-col gap-2 sm:flex-row">
                      <input type="hidden" name="key" value={key as string} />
                      <input
                        name="refund"
                        type="email"
                        defaultValue={lookupEmail}
                        placeholder="Buyer's email"
                        className="flex-1 rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground"
                      />
                      <button type="submit" className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">
                        Check
                      </button>
                    </form>
                    )}
                    {lookup && !present && (
                      <p className="rounded-md border border-border bg-background p-3 text-sm text-foreground">
                        <span className="font-medium text-foreground">{lookup.email}:</span> {lookup.verdict}
                      </p>
                    )}
                    {refundRows.length > 0 && (
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm text-left">
                          <thead className="text-xs text-muted-foreground border-b border-border">
                            <tr>
                              <th className="py-2 pr-4 font-medium">Buyer</th>
                              <th className="py-2 pr-4 font-medium">Plan</th>
                              <th className="py-2 pr-4 font-medium">Pro AI tools used</th>
                              <th className="py-2 pr-4 font-medium">Window ends</th>
                              <th className="py-2 font-medium">Refund?</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border">
                            {refundRows.map((r) => {
                              const open = new Date(r.until).getTime() > Date.now();
                              const ok = open && Number(r.used) < BUSINESS.refundUsageLimit;
                              return (
                                <tr key={r.email as string}>
                                  <td className="py-2 pr-4 text-foreground">{m(String(r.email))}</td>
                                  <td className="py-2 pr-4 text-muted-foreground">{r.proPlan ?? "-"}</td>
                                  <td className="py-2 pr-4 tabular-nums text-foreground/80">
                                    {r.used} / {BUSINESS.refundUsageLimit}
                                  </td>
                                  <td className="py-2 pr-4 text-muted-foreground whitespace-nowrap">
                                    {new Date(r.until).toLocaleDateString("en-GB")}
                                  </td>
                                  <td className="py-2">
                                    {ok ? (
                                      <Badge className="bg-success/10 text-success border-0">Eligible</Badge>
                                    ) : (
                                      <Badge variant="outline" className="text-muted-foreground border-border">
                                        {open ? "Used too much" : "Window closed"}
                                      </Badge>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </section>
                </>
              ),
            },
            {
              id: "tools",
              label: "Tools",
              anchors: ["checkout-check", "sprints", "seat-codes"],
              content: (
                <>
                  <section id="checkout-check" className="scroll-mt-20 space-y-4 rounded-xl border border-border bg-card p-5 sm:p-6">
                    <div className="flex flex-col gap-1">
                      <h2 className="font-display text-[17px] font-bold text-foreground">Is checkout working?</h2>
                      <p className="mt-0.5 max-w-3xl text-[13px] leading-relaxed text-muted-foreground">
                        Opens a real checkout for each plan on your own account (nothing is charged; unpaid checkouts expire) and shows
                        Polar&apos;s actual answer if one fails.
                      </p>
                    </div>
                    <CheckoutCheck adminKey={key as string} />
                  </section>
                  <section id="sprints" className="scroll-mt-20 space-y-4 rounded-xl border border-border bg-card p-5 sm:p-6">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                      <div>
                        <h2 className="font-display text-[17px] font-bold text-foreground">Application Sprints</h2>
                        <p className="mt-0.5 max-w-3xl text-[13px] leading-relaxed text-muted-foreground">
                          {spots.open} of {spots.capacity} spots open. /sprint shows this number; mark a Sprint delivered to free its spot.
                        </p>
                      </div>
                      <form action={setSprintCapacityAction} className="flex items-center gap-2">
                        <input type="hidden" name="key" value={key as string} />
                        <label className="text-sm text-muted-foreground" htmlFor="capacity">Spots at once</label>
                        <input id="capacity" name="capacity" type="number" min={0} max={20} defaultValue={spots.capacity} className="w-20 rounded-md border border-border bg-background px-2 py-1.5 text-sm text-foreground" />
                        <button type="submit" className="rounded-md bg-muted px-3 py-1.5 text-sm text-foreground hover:bg-muted">Save</button>
                      </form>
                    </div>
                    {sprints.length === 0 ? (
                      <p className="mt-0.5 max-w-3xl text-[13px] leading-relaxed text-muted-foreground">No Sprints yet.</p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm text-left">
                          <thead className="text-muted-foreground">
                            <tr>
                              <th className="py-2 pr-4 font-medium">Paid</th>
                              <th className="py-2 pr-4 font-medium">Buyer</th>
                              <th className="py-2 pr-4 font-medium">Status</th>
                              <th className="py-2 font-medium"><span className="sr-only">Action</span></th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border">
                            {sprints.map((sp) => (
                              <tr key={sp.key}>
                                <td className="py-2 pr-4 text-muted-foreground whitespace-nowrap">{sp.day}</td>
                                <td className="py-2 pr-4 text-foreground">{present ? m(sp.email ?? "") : (sp.email ?? sp.userId)}{sp.name && !present ? <span className="text-muted-foreground"> · {sp.name}</span> : null}</td>
                                <td className="py-2 pr-4 text-foreground/80">{SPRINT_STATUS_LABEL[sp.status]}</td>
                                <td className="py-2 text-right">
                                  {sp.status !== "delivered" && (
                                    <form action={markSprintDeliveredAction}>
                                      <input type="hidden" name="key" value={key as string} />
                                      <input type="hidden" name="sprint" value={sp.key} />
                                      <button type="submit" className="rounded-md border border-border px-2 py-1 text-xs text-foreground hover:bg-muted">Mark delivered</button>
                                    </form>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                    <p className="text-xs text-muted-foreground">Intake forms arrive by email and are saved as SPRINT_INTAKE feedback on the buyer&apos;s account.</p>
                  </section>
                  <section id="seat-codes" className="scroll-mt-20 space-y-4 rounded-xl border border-border bg-card p-5 sm:p-6">
                    <div>
                      <h2 className="font-display text-[17px] font-bold text-foreground">Seat codes</h2>
                      <p className="mt-0.5 max-w-3xl text-[13px] leading-relaxed text-muted-foreground">
                        One code, many people: each redeems at work-ly.in/redeem?code=… for Pro on their own account. Paid packs make their
                        own code; make one here for a free trial pass or a deal closed by email.
                      </p>
                    </div>
                    {newCode && (
                      <p className="rounded-md border border-success/30 bg-success/10 p-3 text-sm text-success">
                        New code: <span className="font-mono font-semibold text-foreground select-all">{newCode}</span> · link:{" "}
                        <span className="select-all">{`${BUSINESS.url}/redeem?code=${newCode}`}</span>
                      </p>
                    )}
                    <form action={createSeatCodeAction} className="flex flex-col gap-2 sm:flex-row sm:items-end">
                      <input type="hidden" name="key" value={key as string} />
                      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                        Seats
                        <input name="seats" type="number" min={1} max={500} defaultValue={1} className="w-24 rounded-md border border-border bg-background px-2 py-1.5 text-sm text-foreground" />
                      </label>
                      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                        Months each
                        <input name="months" type="number" min={1} max={12} defaultValue={3} className="w-24 rounded-md border border-border bg-background px-2 py-1.5 text-sm text-foreground" />
                      </label>
                      <label className="flex flex-1 flex-col gap-1 text-xs text-muted-foreground">
                        Label (who it&apos;s for)
                        <input name="label" required maxLength={40} placeholder="e.g. coach-trial-jane" className="rounded-md border border-border bg-background px-2 py-1.5 text-sm text-foreground placeholder:text-muted-foreground" />
                      </label>
                      <button type="submit" className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">Make code</button>
                    </form>
                    {usage && (
                      <div className="space-y-2 rounded-md border border-border bg-background p-4">
                        <p className="text-sm font-medium text-foreground">
                          Usage report for <span className="font-mono">{usage.group}</span> ({usage.label}) - copy it into an email to the program:
                        </p>
                        <textarea
                          readOnly
                          rows={11}
                          className="w-full rounded-md border border-border bg-card p-3 font-mono text-xs text-foreground"
                          defaultValue={seatReportText(usage, "", new Date())}
                        />
                        <p className="text-xs text-muted-foreground">
                          Totals only. Tailored resumes and Pro tools are counted from 29 Sep 2026, when this tracking started.
                        </p>
                      </div>
                    )}
                    {seatGroups.length > 0 && (
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm text-left">
                          <thead className="text-muted-foreground">
                            <tr>
                              <th className="py-2 pr-4 font-medium">Code</th>
                              <th className="py-2 pr-4 font-medium">Label</th>
                              <th className="py-2 pr-4 text-right font-medium">Used</th>
                              <th className="py-2 pr-4 text-right font-medium">Months</th>
                              <th className="py-2 pr-4 font-medium">Made</th>
                              <th className="py-2 font-medium"><span className="sr-only">Report</span></th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border tabular-nums">
                            {seatGroups.map((g) => (
                              <tr key={g.group}>
                                <td className="py-2 pr-4 font-mono text-foreground select-all">{g.group}</td>
                                <td className="py-2 pr-4 text-muted-foreground">{g.label}</td>
                                <td className="py-2 pr-4 text-right text-foreground">
                                  {g.used} / {g.seats}
                                  {g.disabled > 0 ? <span className="text-muted-foreground"> ({g.disabled} off)</span> : null}
                                </td>
                                <td className="py-2 pr-4 text-right text-muted-foreground">{g.months}</td>
                                <td className="py-2 pr-4 text-muted-foreground whitespace-nowrap">{g.createdAt ? g.createdAt.toLocaleDateString("en-GB") : "-"}</td>
                                <td className="py-2 text-right">
                                  <a href={`/admin?key=${encodeURIComponent(key as string)}&report=${encodeURIComponent(g.group)}#seat-codes`} className="text-xs text-primary hover:underline">
                                    Usage report
                                  </a>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </section>
                </>
              ),
            },
            {
              id: "users",
              label: "Users",
              badge: Number(total_users) || null,
              content: (
                <>
                  <div id="users" className="scroll-mt-20 overflow-hidden rounded-xl border border-border bg-card">
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm text-left">
                        <thead className="text-xs text-muted-foreground bg-muted/50 border-b border-border">
                          <tr>
                            <th className="px-6 py-4 font-medium">User</th>
                            <th className="px-6 py-4 font-medium">Joined</th>
                            <th className="px-6 py-4 font-medium">Target Role</th>
                            <th className="px-6 py-4 font-medium">Resume</th>
                            <th className="px-6 py-4 font-medium">Jobs checked</th>
                            <th className="px-6 py-4 font-medium">Pathways</th>
                            <th className="px-6 py-4 font-medium">Pro, and how</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {users.map((u) => (
                            <tr key={u.id} className="hover:bg-muted transition-colors">
                              <td className="px-6 py-4">
                                <div className="font-medium text-foreground">
                                  {m(u.email)}{" "}
                                  {isDisposableEmail(u.email) && (
                                    <span
                                      className="ml-1 rounded bg-warning/10 px-1.5 py-0.5 text-[11px] font-medium text-warning"
                                      title="A temporary inbox: no Pro trial, and emails to it won't reach anyone."
                                    >
                                      Throwaway email
                                    </span>
                                  )}{" "}
                                  {!present && (
                                  <a
                                    href={`/admin?key=${encodeURIComponent(key as string)}&to=${encodeURIComponent(u.email)}#outbox`}
                                    className="ml-1 text-xs font-normal text-primary hover:underline"
                                  >
                                    Email
                                  </a>
                                  )}
                                </div>
                                {u.name && !present && <div className="text-muted-foreground text-xs mt-0.5">{u.name}</div>}
                              </td>
                              <td className="px-6 py-4 text-muted-foreground whitespace-nowrap">
                                {new Date(u.createdAt).toLocaleDateString()}
                              </td>
                              <td className="px-6 py-4">
                                {u.target_role ? (
                                  <span className="text-foreground/80">{u.target_role}</span>
                                ) : (
                                  <span className="text-muted-foreground/70 italic">None set</span>
                                )}
                              </td>
                              <td className="px-6 py-4 text-foreground/80">{Number(u.resumes) > 0 ? "Yes" : <span className="text-muted-foreground/70">No</span>}</td>
                              <td className="px-6 py-4 text-foreground/80 whitespace-nowrap">
                                {Number(u.jobs_checked)}
                                {u.last_check && (
                                  <span className="text-muted-foreground text-xs"> · last {new Date(u.last_check).toLocaleDateString("en-GB")}</span>
                                )}
                              </td>
                              <td className="px-6 py-4">
                                <div className="flex items-center gap-1.5">
                                  <Activity className="size-3 text-muted-foreground" />
                                  <span className="text-foreground/80">{u.pathways_count}</span>
                                </div>
                              </td>
                              <td className="px-6 py-4">
                                {(() => {
                                  const src = toSource(u);
                                  const active = src.kind !== "free" && src.kind !== "expired";
                                  return (
                                    <div className="flex flex-col gap-1">
                                      {active ? (
                                        <Badge variant="default" className="w-fit bg-primary/20 text-primary hover:bg-primary/30 border-0">Pro</Badge>
                                      ) : (
                                        <Badge variant="outline" className="w-fit text-muted-foreground border-border">Free</Badge>
                                      )}
                                      {src.kind !== "free" && (
                                        <span className="text-xs text-muted-foreground whitespace-nowrap">
                                          {src.label}
                                          {src.detail ? <span className="text-muted-foreground"> · {src.detail}</span> : null}
                                        </span>
                                      )}
                                    </div>
                                  );
                                })()}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {users.length === 50 && (
                      <div className="p-4 border-t border-border text-center">
                        <a href={`/admin?key=${encodeURIComponent(key as string)}&page=${page + 1}#users`} className="text-sm text-primary hover:underline">
                          Load Next 50 Users →
                        </a>
                      </div>
                    )}
                  </div>
                </>
              ),
            },
          ]}
        />
      </div>
    </div>
  );
}

function Panel({ title, description, aside, className = "", children }: { title: string; description?: string; aside?: string; className?: string; children: React.ReactNode }) {
  return (
    <section className={`flex flex-col gap-5 rounded-xl border border-border bg-card p-5 sm:p-6 ${className}`}>
      <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <div>
          <h2 className="font-display text-[17px] font-bold text-foreground">{title}</h2>
          {description && <p className="mt-0.5 max-w-2xl text-[13px] leading-relaxed text-muted-foreground">{description}</p>}
        </div>
        {aside && <span className="text-[13px] tabular-nums text-muted-foreground">{aside}</span>}
      </header>
      {children}
    </section>
  );
}

/** One of the four headline numbers, in a strip divided by hairlines. */
function Kpi({ label, value, note, children }: { label: string; value: string; note?: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1 border-border p-5 [&:nth-child(n+3)]:border-t lg:border-l lg:[&:nth-child(n+3)]:border-t-0 lg:first:border-l-0 max-lg:[&:nth-child(even)]:border-l">
      <span className="text-[13px] text-muted-foreground">{label}</span>
      <span className="font-display text-[30px] font-extrabold leading-tight tabular-nums text-foreground">{value}</span>
      {note && <span className="text-xs text-muted-foreground">{note}</span>}
      {children && <div className="mt-3">{children}</div>}
    </div>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="flex flex-col">
      <dt className="text-[13px] text-muted-foreground">{label}</dt>
      <dd className="flex items-baseline gap-2">
        <span className="font-display text-xl font-bold tabular-nums text-foreground">{value}</span>
        {note && <span className="text-xs text-muted-foreground">{note}</span>}
      </dd>
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-lg bg-muted/60 px-4 py-10 text-center text-sm text-muted-foreground">{children}</p>;
}

function AdminSignIn({ signedIn }: { signedIn: boolean }) {
  return (
    <div className="mx-auto flex min-h-[60vh] max-w-md flex-col justify-center gap-3 px-6">
      <h1 className="text-xl font-semibold text-foreground">Admin</h1>
      <p className="text-sm leading-relaxed text-muted-foreground">
        {signedIn
          ? `You're signed in with a different account. Sign out, sign in as ${BUSINESS.supportEmail}, then open this link again.`
          : `Sign in as ${BUSINESS.supportEmail}, then open this link again.`}
      </p>
      <a href="/login" className="text-sm font-medium text-primary underline underline-offset-4">
        Go to sign in
      </a>
    </div>
  );
}
