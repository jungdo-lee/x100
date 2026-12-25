import dotenv from "dotenv";
import { createRequire } from "module";
import { executeService, makeError, validateRequest } from "./service-core.js";

dotenv.config();

const require = createRequire(import.meta.url);
const AcpModule = require("@virtuals-protocol/acp-node");
const AcpClient = AcpModule.default;
const { AcpContractClientV2, AcpJobPhases } = AcpModule;
type AcpJob = typeof AcpModule.AcpJob;

function with0x(value: string): string {
  return value.startsWith("0x") ? value : `0x${value}`;
}

async function main() {
  console.log("Resource API Seller starting...");

  const privateKey = with0x(process.env.WHITELISTED_WALLET_PRIVATE_KEY || "");
  const sellerWallet = with0x(process.env.SELLER_AGENT_WALLET_ADDRESS || "");
  const entityId = Number(process.env.SELLER_ENTITY_ID || "0");

  if (!privateKey || !sellerWallet || !entityId) {
    throw new Error("Missing required env vars: WHITELISTED_WALLET_PRIVATE_KEY, SELLER_AGENT_WALLET_ADDRESS, SELLER_ENTITY_ID");
  }

  new AcpClient({
    acpContractClient: await AcpContractClientV2.build(
      privateKey as `0x${string}`,
      entityId,
      sellerWallet as `0x${string}`,
    ),
    onNewTask: async (job: AcpJob) => {
      const phase = job.phase;
      const now = new Date().toISOString();
      console.log(`[${now}] Job ${job.id} | phase=${phase}`);

      if (phase === AcpJobPhases.REQUEST || phase === AcpJobPhases.NEGOTIATION) {
        let req: any = job.requirement || (job as any).serviceRequirement || "{}";
        if (typeof req === "object") req = JSON.stringify(req);
        const validation = validateRequest(req);
        if (!validation.valid) {
          await job.reject(`Request rejected: ${validation.error}`);
          return;
        }
        await job.respond(true, "Requirement validated. Ready to serve resource.");
        return;
      }

      if (phase === AcpJobPhases.TRANSACTION) {
        let req: any = job.requirement || (job as any).serviceRequirement || "{}";
        if (typeof req === "object") req = JSON.stringify(req);
        const validation = validateRequest(req);
        if (!validation.valid || !validation.parsed) {
          await job.reject(`Transaction rejected: ${validation.error || "Invalid request"}`);
          return;
        }
        try {
          const result = await executeService(validation.parsed);
          await job.deliver(result);
        } catch (error: any) {
          await job.deliver(
            JSON.stringify(makeError("unknown", "EXECUTION_ERROR", error?.message || "Execution failed")),
          );
        }
      }
    },
    // Fallback self-evaluation: only invoked when Buyer did not specify
    // an external evaluator address. In production, prefer using evaluator.ts
    // as an independent 3rd-party evaluator.
    onEvaluate: async (job: AcpJob) => {
      const deliverable = job.deliverable;
      let isValid = false;
      let reason = "No deliverable";
      if (deliverable) {
        try {
          const parsed = typeof deliverable === "string" ? JSON.parse(deliverable) : deliverable;
          if (parsed.status === "OK") {
            isValid = true;
            reason = "Resource delivered successfully";
          } else {
            reason = parsed.message || parsed.error_code || "Invalid resource response";
          }
        } catch {
          reason = "Deliverable is not valid JSON";
        }
      }
      await job.evaluate(isValid, reason);
      console.log(`Job ${job.id} evaluation=${isValid} reason=${reason}`);
    },
  });

  console.log("Listening for jobs...");
  process.stdin.resume();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
