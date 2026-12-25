import dotenv from "dotenv";
import { createRequire } from "module";
import { evaluateDeliverablePolicy, type TrustGrade } from "./evaluator-policy.js";

dotenv.config();

const require = createRequire(import.meta.url);
const AcpModule = require("@virtuals-protocol/acp-node");
const AcpClient = AcpModule.default;
const { AcpContractClientV2 } = AcpModule;
type AcpJob = typeof AcpModule.AcpJob;

function with0x(value: string): string {
  return value.startsWith("0x") ? value : `0x${value}`;
}

function envGrade(input: string | undefined): TrustGrade {
  const grade = (input || "B").toUpperCase();
  if (grade === "AAA" || grade === "AA" || grade === "A" || grade === "B" || grade === "C") {
    return grade;
  }
  console.warn(`Invalid MIN_TRUST_GRADE="${input}", falling back to "B"`);
  return "B";
}

async function main() {
  console.log("Evaluator Agent007 starting...");

  const privateKey = with0x(process.env.WHITELISTED_WALLET_PRIVATE_KEY || "");
  const evaluatorWallet = with0x(process.env.EVALUATOR_AGENT_WALLET_ADDRESS || "");
  const evaluatorEntityId = Number(process.env.EVALUATOR_ENTITY_ID || "0");
  const minimumGrade = envGrade(process.env.MIN_TRUST_GRADE);
  const minimumScore = Number(process.env.MIN_TRUST_SCORE || "60");

  if (!privateKey || !evaluatorWallet || !evaluatorEntityId) {
    throw new Error("Missing required env vars: WHITELISTED_WALLET_PRIVATE_KEY, EVALUATOR_AGENT_WALLET_ADDRESS, EVALUATOR_ENTITY_ID");
  }

  new AcpClient({
    acpContractClient: await AcpContractClientV2.build(
      privateKey as `0x${string}`,
      evaluatorEntityId,
      evaluatorWallet as `0x${string}`,
    ),
    onEvaluate: async (job: AcpJob) => {
      const decision = evaluateDeliverablePolicy(job.deliverable, minimumGrade, minimumScore);
      await job.evaluate(decision.approved, decision.reason);
      console.log(`Job ${job.id} evaluator decision=${decision.approved} reason=${decision.reason}`);
    },
  });

  console.log(`Evaluator policy active: minimumGrade=${minimumGrade}, minimumScore=${minimumScore}`);
  console.log("Listening for evaluation tasks...");
  process.stdin.resume();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
