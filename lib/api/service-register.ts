// The Services Control Center's register: the thirteen engineering domains,
// their services, owners and release state, with each service's readiness
// probed live.
//
// Sources, so every figure on the page can be traced:
//   • Domains 1–11 and their services: docs/ZOIKOSUITE_PLATFORM_BRIEF.md §3,
//     as DOMAIN_DEPENDENCIES in ./domain-health (one list, not a copy).
//   • Domains 12 (Privacy) and 13 (Payments & Procure-to-Pay): the
//     Architecture & Services Control Center design (v2.2, 26 Nov 2026), whose
//     services are the backend's own service directories.
//   • Owners and release state: the same design. Where it gives an owner for
//     a whole domain only, each service inherits it; where it splits a domain
//     between owners without naming which service is whose, the service's
//     owner is left unconfirmed rather than guessed (OwnerConfirmation).
//   • Ports: the console's service registry (./config), not the design, which
//     disagrees with the backend in places.
//   • Status: a live readiness probe per service, never a static label.
//
// Counts (services, assigned, unassigned, shared ports) are computed from this
// data; nothing on the page restates a number the design printed.

import { BUSINESS_DOMAINS } from "@/lib/constants";
import { servicePort, type ServiceName } from "./config";
import { DOMAIN_DEPENDENCIES, probeDependencies, type Dependency, type Probe } from "./domain-health";

export type Owner = "Shashi" | "Rohit" | "Vasu";

export type DomainOwner = { name: Owner; services: number };

export type RegisterDomain = {
  /** 1–13, the design's domain number. */
  number: number;
  key: string;
  label: string;
  description: string;
  /** Owners and how many of the domain's services each holds; empty when unassigned. */
  owners: DomainOwner[];
  /** Console pages that serve this domain today. */
  pages: { label: string; href: string }[];
  /** Release gate: a blocked domain lists what must happen before it ships. */
  release: { blocked: false } | { blocked: true; actions: string[] };
  /** What is known to be missing from this register for the domain. */
  gap?: string;
  services: Dependency[];
};

const dep = (service: string, label: string, key: ServiceName | null): Dependency => ({ service, label, key });

/** Owners per domain, from the design's domain cards. */
const OWNERS: Record<string, DomainOwner[]> = {
  "identity-foundation": [
    { name: "Shashi", services: 7 },
    { name: "Rohit", services: 2 },
  ],
  governance: [{ name: "Shashi", services: 7 }],
  "evidence-audit": [{ name: "Rohit", services: 9 }],
  finance: [{ name: "Rohit", services: 9 }],
  // The design's card lists 12. workforce-console-svc was added to this domain after the card (main, domain-health.ts), so it is counted
  // under the domain's owner here; whether the design's owner accepts it is to be confirmed (it is not a design-assigned service).
  "payroll-workforce": [{ name: "Shashi", services: 13 }],
  "legal-commercial": [{ name: "Vasu", services: 11 }],
  "tax-compliance": [{ name: "Vasu", services: 9 }],
  intelligence: [{ name: "Vasu", services: 7 }],
  "security-trust": [{ name: "Vasu", services: 4 }],
  integration: [{ name: "Vasu", services: 6 }],
  "commercial-plane": [{ name: "Rohit", services: 3 }],
  privacy: [{ name: "Rohit", services: 5 }],
  "payments-p2p": [],
};

/** Descriptions the design gives the two domains the brief does not have. */
const EXTRA_DOMAINS: Omit<RegisterDomain, "number" | "owners">[] = [
  {
    key: "privacy",
    label: "Privacy",
    description: "Privacy purpose registry, consent, privacy decisions, data rights and cross-border transfer.",
    pages: [{ label: "Privacy & Consent", href: "/admin/privacy" }],
    release: { blocked: false },
    services: [
      dep("privacy-purpose-registry-svc", "Privacy Purpose Registry", null),
      dep("privacy-consent-svc", "Privacy Consent", "privacyConsent"),
      dep("privacy-decision-svc", "Privacy Decision", null),
      dep("privacy-rights-svc", "Privacy Rights", null),
      dep("privacy-transfer-svc", "Privacy Transfer", "privacyTransfer"),
    ],
  },
  {
    key: "payments-p2p",
    label: "Payments & Procure-to-Pay",
    description: "Supplier onboarding, procurement, payment authorisation and settlement services.",
    pages: [{ label: "Finance & Payments", href: "/admin/finance" }],
    release: {
      blocked: true,
      actions: [
        "Assign an engineering owner for every service",
        "Complete the security and compliance review",
        "Define the release phase and implementation plan",
        "Payment execution stays disabled until approval",
      ],
    },
    gap: "The design counts 14 services in this domain; 11 are identified in the backend. The other 3 are not named in the design.",
    services: [
      dep("supplier-financial-profile-svc", "Supplier Financial Profile", null),
      dep("supplier-recovery-svc", "Supplier Recovery", null),
      dep("goods-service-receipt-svc", "Goods & Service Receipt", null),
      dep("payable-open-item-svc", "Payable Open Items", null),
      dep("expense-claim-svc", "Expense Claims", null),
      dep("payee-banking-identity-svc", "Payee Banking Identity", "payeeBankingIdentity"),
      dep("payment-proposal-svc", "Payment Proposal", null),
      dep("payment-authorization-svc", "Payment Authorization", null),
      dep("payment-run-svc", "Payment Run", null),
      dep("payment-initiation-adapter-svc", "Payment Initiation Adapter", null),
      dep("payment-status-svc", "Payment Status", null),
    ],
  },
];

/** The thirteen domains in the design's order: the eleven brief domains, then Privacy, then Payments & P2P. */
export const REGISTER_DOMAINS: RegisterDomain[] = [
  ...BUSINESS_DOMAINS.map((d) => ({
    key: d.key,
    label: d.label,
    description: d.description,
    pages: d.destinations,
    release: { blocked: false } as const,
    ...(d.key === "identity-foundation"
      ? { gap: "The design splits this domain Shashi 7 · Rohit 2 without naming which services are Rohit's." }
      : {}),
    services: DOMAIN_DEPENDENCIES[d.key] ?? [],
  })),
  ...EXTRA_DOMAINS,
].map((d, i) => ({ ...d, number: i + 1, owners: OWNERS[d.key] ?? [] }));

// ── per-service view ─────────────────────────────────────────────────────────

/**
 * How a service's owner is known: "confirmed" when its domain has a single
 * owner; "split" when the domain has several and the design does not say which
 * service is whose; "unassigned" when the domain has no owner.
 */
export type OwnerConfirmation = "confirmed" | "split" | "unassigned";

export type RegisterService = Probe & {
  domainNumber: number;
  domainKey: string;
  domainLabel: string;
  /** The single owner when confirmed; null otherwise. */
  owner: Owner | null;
  ownerConfirmation: OwnerConfirmation;
  /** The registry port, or null for a service the console has no address for. */
  port: number | null;
};

function ownerOf(domain: RegisterDomain): Pick<RegisterService, "owner" | "ownerConfirmation"> {
  if (domain.owners.length === 0) return { owner: null, ownerConfirmation: "unassigned" };
  if (domain.owners.length === 1) return { owner: domain.owners[0].name, ownerConfirmation: "confirmed" };
  return { owner: null, ownerConfirmation: "split" };
}

export type RegisterSummary = {
  domains: number;
  services: number;
  /** Services in a domain that has an owner. */
  assigned: number;
  unassigned: number;
  /** Ports registered to more than one service, and the services on each. */
  sharedPorts: { port: number; services: string[] }[];
  /** Readiness, over services the console can probe. */
  ready: number;
  monitored: number;
  /** Services per owner, as the domains assign them. */
  owners: { name: Owner; services: number; domains: number[] }[];
};

export function summarize(domains: RegisterDomain[], services: RegisterService[]): RegisterSummary {
  const unassignedDomains = new Set(domains.filter((d) => d.owners.length === 0).map((d) => d.key));
  const unassigned = services.filter((s) => unassignedDomains.has(s.domainKey)).length;
  const byPort = new Map<number, string[]>();
  for (const s of services) {
    if (s.port == null) continue;
    byPort.set(s.port, [...(byPort.get(s.port) ?? []), s.service]);
  }
  const owners = new Map<Owner, { services: number; domains: number[] }>();
  for (const d of domains) {
    for (const o of d.owners) {
      const cur = owners.get(o.name) ?? { services: 0, domains: [] };
      cur.services += o.services;
      cur.domains.push(d.number);
      owners.set(o.name, cur);
    }
  }
  const monitored = services.filter((s) => s.state !== "unconfigured" && s.state !== "not-deployed");
  return {
    domains: domains.length,
    services: services.length,
    assigned: services.length - unassigned,
    unassigned,
    sharedPorts: [...byPort.entries()]
      .filter(([, svcs]) => svcs.length > 1)
      .map(([port, svcs]) => ({ port, services: svcs }))
      .sort((a, b) => a.port - b.port),
    ready: monitored.filter((s) => s.state === "ready").length,
    monitored: monitored.length,
    owners: [...owners.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.services - a.services),
  };
}

/**
 * A domain's owner counts must add up to its services, or the register
 * contradicts itself; the page says so instead of showing the figures.
 */
export function ownerCountMismatch(domain: RegisterDomain): string | null {
  if (domain.owners.length === 0) return null;
  const owned = domain.owners.reduce((n, o) => n + o.services, 0);
  return owned === domain.services.length
    ? null
    : `The design's owners hold ${owned} services; ${domain.services.length} are registered here.`;
}

/** Probe every registered service once and return the register with live status. */
export async function readServiceRegister(): Promise<{
  domains: RegisterDomain[];
  services: RegisterService[];
  summary: RegisterSummary;
  checkedAt: string;
}> {
  const all = REGISTER_DOMAINS.flatMap((d) => d.services.map((s) => ({ d, s })));
  const { probes, checkedAt } = await probeDependencies(all.map((x) => x.s));
  const services = probes.map((p, i): RegisterService => {
    const d = all[i].d;
    return {
      ...p,
      domainNumber: d.number,
      domainKey: d.key,
      domainLabel: d.label,
      ...ownerOf(d),
      port: p.key ? servicePort(p.key) : null,
    };
  });
  return { domains: REGISTER_DOMAINS, services, summary: summarize(REGISTER_DOMAINS, services), checkedAt };
}
