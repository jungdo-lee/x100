export type TrustGrade = "AAA" | "AA" | "A" | "B" | "C";

export interface EvaluatorDecision {
  approved: boolean;
  reason: string;
}

const GRADE_ORDER: TrustGrade[] = ["C", "B", "A", "AA", "AAA"];

function isGradeAtLeast(actual: TrustGrade, minimum: TrustGrade): boolean {
  return GRADE_ORDER.indexOf(actual) >= GRADE_ORDER.indexOf(minimum);
}

export function evaluateDeliverablePolicy(
  rawDeliverable: string | object | undefined,
  minimumGrade: TrustGrade = "B",
  minimumScore: number = 60,
): EvaluatorDecision {
  if (!rawDeliverable) return { approved: false, reason: "Missing deliverable" };

  let payload: any;
  try {
    payload = typeof rawDeliverable === "string" ? JSON.parse(rawDeliverable) : rawDeliverable;
  } catch {
    return { approved: false, reason: "Deliverable is not valid JSON" };
  }

  if (payload.status !== "OK") {
    return {
      approved: false,
      reason: payload.message || payload.error_code || "Deliverable status is not OK",
    };
  }

  const service = payload.service;
  const data = payload.data || {};

  if (service === "get_reputation" || service === "get_grade") {
    const grade: TrustGrade | undefined = data.grade;
    const score = Number(data.score);

    if (!grade || !GRADE_ORDER.includes(grade)) {
      return { approved: false, reason: "Missing or invalid trust grade in deliverable" };
    }
    if (Number.isNaN(score)) {
      return { approved: false, reason: "Missing or invalid trust score in deliverable" };
    }
    if (!isGradeAtLeast(grade, minimumGrade)) {
      return { approved: false, reason: `Trust grade ${grade} below minimum ${minimumGrade}` };
    }
    if (score < minimumScore) {
      return { approved: false, reason: `Trust score ${score} below minimum ${minimumScore}` };
    }

    return {
      approved: true,
      reason: `Approved by evaluator policy (grade=${grade}, score=${score})`,
    };
  }

  if (service === "get_certification") {
    if (!data.status) {
      return { approved: false, reason: "Missing certification status in deliverable" };
    }
    if (data.status !== "verified") {
      return { approved: false, reason: `Certification status is "${data.status}", expected "verified"` };
    }
    return { approved: true, reason: `Approved: certification status is verified` };
  }

  if (service === "get_audit_log") {
    if (!Array.isArray(data.logs)) {
      return { approved: false, reason: "Missing or invalid logs array in deliverable" };
    }
    return { approved: true, reason: `Approved: audit log returned ${data.logs.length} entries` };
  }

  if (service === "get_agent_profile") {
    if (!data.agentId || !data.walletAddress) {
      return { approved: false, reason: "Missing required fields (agentId, walletAddress) in profile" };
    }
    return { approved: true, reason: `Approved: agent profile for ${data.agentId}` };
  }

  return { approved: false, reason: `No evaluator rule for service "${service}"` };
}
