import dotenv from "dotenv";
import { createRequire } from "module";

dotenv.config();

const require = createRequire(import.meta.url);
const AcpModule = require("@virtuals-protocol/acp-node");
const AcpClient = AcpModule.default;
const { AcpContractClientV2, AcpJobPhases, Fare, FareAmount } = AcpModule;
type AcpJob = typeof AcpModule.AcpJob;

const BASE_USDC_ADDRESS = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";

function with0x(value: string): string {
  return value.startsWith("0x") ? value : `0x${value}`;
}

async function main() {
  console.log("Resource API Buyer starting...");

  const privateKey = with0x(process.env.WHITELISTED_WALLET_PRIVATE_KEY || "");
  const buyerWallet = with0x(process.env.BUYER_AGENT_WALLET_ADDRESS || "");
  const sellerWallet = with0x(process.env.SELLER_AGENT_WALLET_ADDRESS || "");
  const evaluatorWallet = process.env.EVALUATOR_AGENT_WALLET_ADDRESS
    ? with0x(process.env.EVALUATOR_AGENT_WALLET_ADDRESS)
    : undefined;
  const entityId = Number(process.env.BUYER_ENTITY_ID || "0");
  const usdcFare = await Fare.fromContractAddress(BASE_USDC_ADDRESS);

  if (!privateKey || !buyerWallet || !sellerWallet || !entityId) {
    throw new Error("Missing required env vars for buyer");
  }

  const acpClient = new AcpClient({
    acpContractClient: await AcpContractClientV2.build(
      privateKey as `0x${string}`,
      entityId,
      buyerWallet as `0x${string}`,
    ),
    onNewTask: async (job: AcpJob) => {
      console.log(`Job ${job.id} phase=${job.phase}`);
      if (job.phase === AcpJobPhases.NEGOTIATION) {
        await job.payAndAcceptRequirement("Payment approved");
      }
    },
    onEvaluate: async (job: AcpJob) => {
      try {
        const payload = JSON.parse(job.deliverable || "{}");
        const ok = payload.status === "OK";
        await job.evaluate(ok, ok ? "Deliverable approved" : "Deliverable rejected");
        console.log("Result:", JSON.stringify(payload, null, 2));
      } catch (error: any) {
        await job.evaluate(false, `Deliverable parse failed: ${error?.message || "unknown error"}`);
      }
    },
  });

  const expiredAt = new Date(Date.now() + 60 * 60 * 1000);
  const jobId = await acpClient.initiateJob(
    sellerWallet as `0x${string}`,
    JSON.stringify({
      service: "get_reputation",
      agentName: process.env.DEMO_AGENT_NAME || "Agent007 Alpha",
    }),
    new FareAmount(0.01, usdcFare),
    evaluatorWallet ? evaluatorWallet as `0x${string}` : undefined,
    expiredAt,
  );
  console.log(`Job created: ${jobId}`);
  process.stdin.resume();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
