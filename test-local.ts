import { executeService, validateRequest } from "./service-core.js";
import { evaluateDeliverablePolicy } from "./evaluator-policy.js";

let passed = 0;
let failed = 0;

function test(name: string, fn: () => boolean) {
  try {
    if (fn()) {
      passed++;
      console.log(`PASS ${name}`);
    } else {
      failed++;
      console.log(`FAIL ${name}`);
    }
  } catch (error: any) {
    failed++;
    console.log(`FAIL ${name} (${error?.message || "error"})`);
  }
}

async function asyncTest(name: string, fn: () => Promise<boolean>) {
  try {
    if (await fn()) {
      passed++;
      console.log(`PASS ${name}`);
    } else {
      failed++;
      console.log(`FAIL ${name}`);
    }
  } catch (error: any) {
    failed++;
    console.log(`FAIL ${name} (${error?.message || "error"})`);
  }
}

async function run() {
  // ===== Validation: Negative =====
  console.log("\n--- Validation: Negative ---");
  test("Reject empty input", () => !validateRequest("").valid);
  test("Reject undefined input", () => !validateRequest(undefined).valid);
  test("Reject bad JSON", () => !validateRequest("not json").valid);
  test("Reject suspicious script tag", () => !validateRequest(JSON.stringify({ query: "<script>x" })).valid);
  test("Reject javascript: protocol", () => !validateRequest(JSON.stringify({ query: "javascript:alert(1)" })).valid);
  test("Reject eval() call", () => !validateRequest(JSON.stringify({ query: "eval (malicious)" })).valid);
  test("Reject onclick handler", () => !validateRequest(JSON.stringify({ query: "onclick=steal()" })).valid);
  test("Reject unsupported service", () => !validateRequest(JSON.stringify({ service: "hack_me", agentId: "agt_abc_123" })).valid);
  test("Reject invalid agentId", () => !validateRequest(JSON.stringify({ service: "get_reputation", agentId: "bad-id" })).valid);
  test("Reject invalid walletAddress (short)", () => !validateRequest(JSON.stringify({ walletAddress: "0x123" })).valid);
  test("Reject invalid walletAddress (no 0x)", () => !validateRequest(JSON.stringify({ walletAddress: "1111111111111111111111111111111111111111" })).valid);
  test("Reject invalid agentName (too short)", () => !validateRequest(JSON.stringify({ agentName: "ab" })).valid);
  test("Reject invalid entityId (zero)", () => !validateRequest(JSON.stringify({ entityId: 0 })).valid);
  test("Reject invalid entityId (negative)", () => !validateRequest(JSON.stringify({ entityId: -5 })).valid);
  test("Reject invalid entityId (float)", () => !validateRequest(JSON.stringify({ entityId: 1.5 })).valid);
  test("Reject request without identifier", () => !validateRequest(JSON.stringify({ service: "get_reputation" })).valid);
  test("Reject invalid from date", () => !validateRequest(JSON.stringify({ service: "get_audit_log", agentId: "agt_abc_123", from: "not-a-date" })).valid);

  // ===== Validation: False Positive Prevention =====
  console.log("\n--- Validation: False Positive Prevention ---");
  test("Accept execution word in agentId", () => validateRequest(JSON.stringify({ service: "get_reputation", agentId: "agt_execution_123" })).valid);
  test("Accept evaluation word in agentName", () => validateRequest(JSON.stringify({ service: "get_reputation", agentName: "Evaluation Agent X" })).valid);
  test("Accept executive word in agentName", () => validateRequest(JSON.stringify({ service: "get_reputation", agentName: "Executive Manager" })).valid);

  // ===== Validation: Positive =====
  console.log("\n--- Validation: Positive ---");
  test("Accept valid request by agentId", () => validateRequest(JSON.stringify({ service: "get_reputation", agentId: "agt_alpha_001" })).valid);
  test("Accept valid request by walletAddress", () =>
    validateRequest(JSON.stringify({ service: "get_reputation", walletAddress: "0x1111111111111111111111111111111111111111" })).valid);
  test("Accept valid request by agentName", () =>
    validateRequest(JSON.stringify({ service: "get_reputation", agentName: "Agent007 Alpha" })).valid);
  test("Accept valid request by entityId", () =>
    validateRequest(JSON.stringify({ service: "get_reputation", entityId: 101 })).valid);
  test("Accept default service (no service field)", () =>
    validateRequest(JSON.stringify({ agentId: "agt_alpha_001" })).valid);
  test("Accept all service types", () => {
    const services = ["get_agent_profile", "get_reputation", "get_grade", "get_certification", "get_audit_log"];
    return services.every((s) => validateRequest(JSON.stringify({ service: s, agentId: "agt_abc_123" })).valid);
  });

  // ===== Service Execution =====
  console.log("\n--- Service Execution ---");
  await asyncTest("get_reputation returns OK", async () => {
    const result = JSON.parse(await executeService({ service: "get_reputation", agentId: "agt_alpha_001" }));
    return result.status === "OK" && result.data.agentId === "agt_alpha_001" && typeof result.data.score === "number";
  });

  await asyncTest("get_agent_profile returns OK", async () => {
    const result = JSON.parse(await executeService({ service: "get_agent_profile", agentId: "agt_alpha_001" }));
    return result.status === "OK" && result.data.agentId === "agt_alpha_001" && result.data.walletAddress !== undefined;
  });

  await asyncTest("get_grade returns OK with grade and scoreVersion", async () => {
    const result = JSON.parse(await executeService({ service: "get_grade", agentId: "agt_alpha_001" }));
    return result.status === "OK" && result.data.grade !== undefined && result.data.scoreVersion === "v1.0";
  });

  await asyncTest("get_certification returns OK", async () => {
    const result = JSON.parse(await executeService({ service: "get_certification", agentId: "agt_alpha_001" }));
    return result.status === "OK" && result.data.status === "verified";
  });

  await asyncTest("get_audit_log returns OK with logs array", async () => {
    const result = JSON.parse(await executeService({ service: "get_audit_log", agentId: "agt_alpha_001" }));
    return result.status === "OK" && Array.isArray(result.data.logs) && result.data.count >= 0;
  });

  await asyncTest("get_audit_log filters by date range", async () => {
    const result = JSON.parse(await executeService({
      service: "get_audit_log",
      agentId: "agt_alpha_001",
      from: "2026-02-22T00:00:00.000Z",
      to: "2026-02-24T00:00:00.000Z",
    }));
    return result.status === "OK" && result.data.logs.every((l: any) => {
      const ts = new Date(l.createdAt).getTime();
      return ts >= new Date("2026-02-22T00:00:00.000Z").getTime() && ts <= new Date("2026-02-24T00:00:00.000Z").getTime();
    });
  });

  await asyncTest("Nonexistent agent returns NOT_LISTED error", async () => {
    const result = JSON.parse(await executeService({ service: "get_reputation", agentId: "agt_nonexistent_999" }));
    return result.status === "ERROR" && result.error_code === "NOT_LISTED";
  });

  await asyncTest("Lookup by walletAddress works", async () => {
    const result = JSON.parse(await executeService({ service: "get_reputation", walletAddress: "0x2222222222222222222222222222222222222222" }));
    return result.status === "OK" && result.data.agentId === "agt_beta_002";
  });

  await asyncTest("Lookup by entityId works", async () => {
    const result = JSON.parse(await executeService({ service: "get_reputation", entityId: 102 }));
    return result.status === "OK" && result.data.agentId === "agt_beta_002";
  });

  await asyncTest("Error response has standard fields", async () => {
    const result = JSON.parse(await executeService({ service: "get_reputation", agentId: "agt_nonexistent_999" }));
    return result.service !== undefined && result.status === "ERROR" && result.error_code !== undefined && result.message !== undefined && result.timestamp !== undefined;
  });

  // ===== Evaluator Policy =====
  console.log("\n--- Evaluator Policy ---");
  test("Evaluator rejects missing deliverable", () => {
    return evaluateDeliverablePolicy(undefined).approved === false;
  });

  test("Evaluator rejects invalid JSON", () => {
    return evaluateDeliverablePolicy("not json").approved === false;
  });

  test("Evaluator rejects ERROR status", () => {
    const d = JSON.stringify({ service: "get_reputation", status: "ERROR", error_code: "NOT_LISTED", message: "Not found" });
    return evaluateDeliverablePolicy(d).approved === false;
  });

  await asyncTest("Evaluator approves strong reputation", async () => {
    const result = await executeService({ service: "get_reputation", agentId: "agt_alpha_001" });
    return evaluateDeliverablePolicy(result, "B", 60).approved === true;
  });

  await asyncTest("Evaluator rejects strict score threshold", async () => {
    const result = await executeService({ service: "get_reputation", agentId: "agt_alpha_001" });
    return evaluateDeliverablePolicy(result, "AAA", 95).approved === false;
  });

  await asyncTest("Evaluator validates get_certification (verified)", async () => {
    const result = await executeService({ service: "get_certification", agentId: "agt_alpha_001" });
    return evaluateDeliverablePolicy(result).approved === true;
  });

  test("Evaluator rejects get_certification (failed status)", () => {
    const d = JSON.stringify({ service: "get_certification", status: "OK", data: { status: "failed" } });
    return evaluateDeliverablePolicy(d).approved === false;
  });

  test("Evaluator rejects get_certification (missing status)", () => {
    const d = JSON.stringify({ service: "get_certification", status: "OK", data: {} });
    return evaluateDeliverablePolicy(d).approved === false;
  });

  await asyncTest("Evaluator validates get_audit_log", async () => {
    const result = await executeService({ service: "get_audit_log", agentId: "agt_alpha_001" });
    return evaluateDeliverablePolicy(result).approved === true;
  });

  test("Evaluator rejects get_audit_log (missing logs)", () => {
    const d = JSON.stringify({ service: "get_audit_log", status: "OK", data: {} });
    return evaluateDeliverablePolicy(d).approved === false;
  });

  await asyncTest("Evaluator validates get_agent_profile", async () => {
    const result = await executeService({ service: "get_agent_profile", agentId: "agt_alpha_001" });
    return evaluateDeliverablePolicy(result).approved === true;
  });

  test("Evaluator rejects get_agent_profile (missing fields)", () => {
    const d = JSON.stringify({ service: "get_agent_profile", status: "OK", data: { agentName: "Test" } });
    return evaluateDeliverablePolicy(d).approved === false;
  });

  test("Evaluator rejects a service with no rule", () => {
    const d = JSON.stringify({ service: "get_unknown", status: "OK", data: {} });
    return evaluateDeliverablePolicy(d).approved === false;
  });

  // ===== Summary =====
  console.log(`\nResults: ${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
