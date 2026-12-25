export type ResourceServiceType =
  | "get_agent_profile"
  | "get_reputation"
  | "get_grade"
  | "get_certification"
  | "get_audit_log";

export interface ServiceRequest {
  service?: ResourceServiceType;
  agentId?: string;
  walletAddress?: string;
  agentName?: string;
  entityId?: number;
  from?: string;
  to?: string;
}

type AgentStatus = "pending" | "active" | "suspended" | "revoked";
type Grade = "AAA" | "AA" | "A" | "B" | "C";

interface AgentProfile {
  agentId: string;
  agentName: string;
  entityId: number;
  walletAddress: string;
  operator: string;
  status: AgentStatus;
  registeredAt: string;
}

interface ReputationEvent {
  id: string;
  agentId: string;
  type: "success" | "failure" | "dispute" | "sla_violation";
  createdAt: string;
}

interface Certification {
  agentId: string;
  status: "verified" | "failed" | "expired";
  attestationId: string;
  verifiedAt: string;
  expiresAt: string;
}

interface AuditLog {
  id: string;
  agentId: string;
  action: "GRADE_UPDATE" | "CERTIFICATION_UPDATE" | "STATUS_UPDATE";
  reason: string;
  createdAt: string;
}

const AGENTS: AgentProfile[] = [
  {
    agentId: "agt_alpha_001",
    agentName: "Agent007 Alpha",
    entityId: 101,
    walletAddress: "0x1111111111111111111111111111111111111111",
    operator: "Alpha Labs",
    status: "active",
    registeredAt: "2026-02-01T00:00:00.000Z",
  },
  {
    agentId: "agt_beta_002",
    agentName: "Agent007 Beta",
    entityId: 102,
    walletAddress: "0x2222222222222222222222222222222222222222",
    operator: "Beta Ops",
    status: "active",
    registeredAt: "2026-02-10T00:00:00.000Z",
  },
];

const REPUTATION_EVENTS: ReputationEvent[] = [
  { id: "evt_1", agentId: "agt_alpha_001", type: "success", createdAt: "2026-02-21T01:00:00.000Z" },
  { id: "evt_2", agentId: "agt_alpha_001", type: "success", createdAt: "2026-02-21T02:00:00.000Z" },
  { id: "evt_3", agentId: "agt_alpha_001", type: "failure", createdAt: "2026-02-21T03:00:00.000Z" },
  { id: "evt_4", agentId: "agt_alpha_001", type: "dispute", createdAt: "2026-02-22T03:00:00.000Z" },
  { id: "evt_5", agentId: "agt_beta_002", type: "success", createdAt: "2026-02-22T01:00:00.000Z" },
  { id: "evt_6", agentId: "agt_beta_002", type: "success", createdAt: "2026-02-22T02:00:00.000Z" },
];

const CERTIFICATIONS: Certification[] = [
  {
    agentId: "agt_alpha_001",
    status: "verified",
    attestationId: "att_1001",
    verifiedAt: "2026-02-20T09:00:00.000Z",
    expiresAt: "2026-03-22T09:00:00.000Z",
  },
  {
    agentId: "agt_beta_002",
    status: "verified",
    attestationId: "att_1002",
    verifiedAt: "2026-02-19T09:00:00.000Z",
    expiresAt: "2026-03-21T09:00:00.000Z",
  },
];

const AUDIT_LOGS: AuditLog[] = [
  {
    id: "log_1",
    agentId: "agt_alpha_001",
    action: "GRADE_UPDATE",
    reason: "Auto weekly evaluation complete",
    createdAt: "2026-02-23T00:00:00.000Z",
  },
  {
    id: "log_2",
    agentId: "agt_alpha_001",
    action: "CERTIFICATION_UPDATE",
    reason: "Challenge-response passed",
    createdAt: "2026-02-20T09:00:00.000Z",
  },
  {
    id: "log_3",
    agentId: "agt_beta_002",
    action: "GRADE_UPDATE",
    reason: "Dispute-free streak bonus",
    createdAt: "2026-02-23T00:10:00.000Z",
  },
];

export const API_TIMEOUT_MS = 10_000;
export const MAX_RETRIES = 1;

export async function fetchWithTimeout(url: string, timeoutMs: number = API_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchRetry(url: string, retries: number = MAX_RETRIES): Promise<Response> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fetchWithTimeout(url);
    } catch (err) {
      if (attempt === retries) throw err;
      await new Promise((resolve) => setTimeout(resolve, 2000 * (attempt + 1)));
    }
  }
  throw new Error("fetchRetry: unreachable");
}

export type ErrorCode =
  | "TOKEN_NOT_FOUND"
  | "API_TIMEOUT"
  | "API_ERROR"
  | "INVALID_INPUT"
  | "EXECUTION_ERROR"
  | "NOT_LISTED";

export function makeError(service: string, code: ErrorCode, message: string): object {
  return {
    service,
    status: "ERROR",
    error_code: code,
    message,
    timestamp: new Date().toISOString(),
  };
}

const VALID_SERVICES: ResourceServiceType[] = [
  "get_agent_profile",
  "get_reputation",
  "get_grade",
  "get_certification",
  "get_audit_log",
];

function isIsoDate(input: string | undefined): boolean {
  if (!input) return false;
  const d = new Date(input);
  return !Number.isNaN(d.getTime()) && d.toISOString() === input;
}

function hasSuspiciousContent(input: string): boolean {
  const suspicious = [/<script/i, /javascript:/i, /\beval\s*\(/i, /\bexec\s*\(/i, /on\w+\s*=/i];
  return suspicious.some((p) => p.test(input));
}

function validAgentId(agentId: string): boolean {
  return /^agt_[a-zA-Z0-9_-]{3,64}$/.test(agentId);
}

function validWalletAddress(walletAddress: string): boolean {
  return /^0x[a-fA-F0-9]{40}$/.test(walletAddress);
}

function validAgentName(agentName: string): boolean {
  return /^[a-zA-Z0-9 _-]{3,80}$/.test(agentName);
}

function hasAtLeastOneIdentifier(parsed: ServiceRequest): boolean {
  return Boolean(parsed.agentId || parsed.walletAddress || parsed.agentName || parsed.entityId);
}

function resolveAgent(parsed: ServiceRequest): AgentProfile | undefined {
  if (parsed.agentId) {
    return AGENTS.find((a) => a.agentId === parsed.agentId);
  }
  if (parsed.walletAddress) {
    const normalized = parsed.walletAddress.toLowerCase();
    return AGENTS.find((a) => a.walletAddress.toLowerCase() === normalized);
  }
  if (parsed.agentName) {
    const normalized = parsed.agentName.trim().toLowerCase();
    return AGENTS.find((a) => a.agentName.toLowerCase() === normalized);
  }
  if (parsed.entityId) {
    return AGENTS.find((a) => a.entityId === parsed.entityId);
  }
  return undefined;
}

function calculateRecency(events: ReputationEvent[]): number {
  if (events.length === 0) return 0;
  const latest = Math.max(...events.map((e) => new Date(e.createdAt).getTime()));
  const ageMs = Date.now() - latest;
  const ageDays = ageMs / (1000 * 60 * 60 * 24);
  if (ageDays <= 7) return 1.0;
  if (ageDays <= 30) return 0.8;
  if (ageDays <= 90) return 0.5;
  return 0.2;
}

function calculateScore(agentId: string): { score: number; grade: Grade; breakdown: Record<string, number> } {
  const events = REPUTATION_EVENTS.filter((e) => e.agentId === agentId);
  const total = events.length || 1;
  const success = events.filter((e) => e.type === "success").length / total;
  const fail = events.filter((e) => e.type === "failure").length / total;
  const dispute = events.filter((e) => e.type === "dispute").length / total;
  const sla = events.filter((e) => e.type === "sla_violation").length / total;

  const successRate = success;
  const verificationRate = CERTIFICATIONS.some((c) => c.agentId === agentId && c.status === "verified") ? 1 : 0.2;
  const responsiveness = Math.max(0, 1 - fail);
  const disputeInverse = Math.max(0, 1 - dispute - sla * 0.5);
  const recency = calculateRecency(events);

  const score =
    100 *
    (0.35 * successRate +
      0.2 * verificationRate +
      0.15 * responsiveness +
      0.15 * disputeInverse +
      0.15 * recency);

  let grade: Grade = "C";
  if (score >= 90) grade = "AAA";
  else if (score >= 80) grade = "AA";
  else if (score >= 70) grade = "A";
  else if (score >= 60) grade = "B";

  return {
    score: Number(score.toFixed(2)),
    grade,
    breakdown: {
      successRate: Number(successRate.toFixed(4)),
      verificationRate: Number(verificationRate.toFixed(4)),
      responsiveness: Number(responsiveness.toFixed(4)),
      disputeInverse: Number(disputeInverse.toFixed(4)),
      recency,
    },
  };
}

export function validateRequest(req: string | undefined): {
  valid: boolean;
  error?: string;
  parsed?: ServiceRequest;
} {
  if (!req?.trim()) return { valid: false, error: "Empty request" };

  let parsed: ServiceRequest;
  try {
    parsed = JSON.parse(req);
  } catch {
    return { valid: false, error: "Invalid JSON format. Expected JSON object." };
  }

  const serialized = JSON.stringify(parsed);
  if (hasSuspiciousContent(serialized)) {
    return { valid: false, error: "Suspicious content rejected" };
  }

  if (parsed.service && !VALID_SERVICES.includes(parsed.service)) {
    return {
      valid: false,
      error: `Unsupported service: "${parsed.service}". Supported: ${VALID_SERVICES.join(", ")}`,
    };
  }

  const service = parsed.service || "get_reputation";

  if (!hasAtLeastOneIdentifier(parsed)) {
    return { valid: false, error: "One identifier is required: agentId, walletAddress, agentName, or entityId" };
  }

  if (parsed.agentId && !validAgentId(parsed.agentId)) {
    return { valid: false, error: "Invalid agentId format. Expected agt_<3~64 chars>" };
  }

  if (parsed.walletAddress && !validWalletAddress(parsed.walletAddress)) {
    return { valid: false, error: "Invalid walletAddress format. Expected 0x + 40 hex chars" };
  }

  if (parsed.agentName && !validAgentName(parsed.agentName)) {
    return { valid: false, error: "Invalid agentName format. Expected 3-80 chars [a-zA-Z0-9 _-]" };
  }

  if (parsed.entityId !== undefined && (!Number.isInteger(parsed.entityId) || parsed.entityId <= 0)) {
    return { valid: false, error: "Invalid entityId format. Expected positive integer" };
  }

  if ((service === "get_audit_log") && (parsed.from || parsed.to)) {
    if (parsed.from && !isIsoDate(parsed.from)) return { valid: false, error: "Invalid from date format (ISO8601 required)" };
    if (parsed.to && !isIsoDate(parsed.to)) return { valid: false, error: "Invalid to date format (ISO8601 required)" };
  }

  return { valid: true, parsed: { ...parsed, service } };
}

async function getAgentProfile(profile: AgentProfile): Promise<object> {
  return {
    service: "get_agent_profile",
    status: "OK",
    price: 0.01,
    timestamp: new Date().toISOString(),
    data: profile,
  };
}

async function getReputation(profile: AgentProfile): Promise<object> {
  const events = REPUTATION_EVENTS.filter((e) => e.agentId === profile.agentId);
  const { score, grade, breakdown } = calculateScore(profile.agentId);
  return {
    service: "get_reputation",
    status: "OK",
    price: 0.01,
    timestamp: new Date().toISOString(),
    data: {
      agentId: profile.agentId,
      agentName: profile.agentName,
      entityId: profile.entityId,
      walletAddress: profile.walletAddress,
      score,
      grade,
      totalEvents: events.length,
      breakdown,
    },
  };
}

async function getGrade(profile: AgentProfile): Promise<object> {
  const { score, grade } = calculateScore(profile.agentId);
  return {
    service: "get_grade",
    status: "OK",
    price: 0.01,
    timestamp: new Date().toISOString(),
    data: {
      agentId: profile.agentId,
      agentName: profile.agentName,
      entityId: profile.entityId,
      walletAddress: profile.walletAddress,
      grade,
      score,
      scoreVersion: "v1.0",
    },
  };
}

async function getCertification(profile: AgentProfile): Promise<object> {
  const cert = CERTIFICATIONS.find((c) => c.agentId === profile.agentId);
  if (!cert) return makeError("get_certification", "NOT_LISTED", `Certification not found: ${profile.agentId}`);
  return {
    service: "get_certification",
    status: "OK",
    price: 0.01,
    timestamp: new Date().toISOString(),
    data: cert,
  };
}

async function getAuditLog(profile: AgentProfile, from?: string, to?: string): Promise<object> {
  const fromTs = from ? new Date(from).getTime() : Number.MIN_SAFE_INTEGER;
  const toTs = to ? new Date(to).getTime() : Number.MAX_SAFE_INTEGER;
  const logs = AUDIT_LOGS.filter((l) => {
    if (l.agentId !== profile.agentId) return false;
    const ts = new Date(l.createdAt).getTime();
    return ts >= fromTs && ts <= toTs;
  });
  return {
    service: "get_audit_log",
    status: "OK",
    price: 0.01,
    timestamp: new Date().toISOString(),
    data: {
      agentId: profile.agentId,
      agentName: profile.agentName,
      entityId: profile.entityId,
      walletAddress: profile.walletAddress,
      count: logs.length,
      logs,
    },
  };
}

export async function executeService(request: ServiceRequest): Promise<string> {
  const service = request.service || "get_reputation";
  let result: object;

  try {
    const resolved = resolveAgent(request);
    if (!resolved) {
      result = makeError(service, "NOT_LISTED", "Agent not found for provided identifier");
      return JSON.stringify(result, null, 2);
    }

    switch (service) {
      case "get_agent_profile":
        result = await getAgentProfile(resolved);
        break;
      case "get_reputation":
        result = await getReputation(resolved);
        break;
      case "get_grade":
        result = await getGrade(resolved);
        break;
      case "get_certification":
        result = await getCertification(resolved);
        break;
      case "get_audit_log":
        result = await getAuditLog(resolved, request.from, request.to);
        break;
      default:
        result = makeError(service, "INVALID_INPUT", `Unknown service: ${service}`);
    }
  } catch (error: any) {
    result = makeError(service, "EXECUTION_ERROR", error?.message || "Unhandled execution error");
  }

  return JSON.stringify(result, null, 2);
}
