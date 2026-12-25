# ACP Agent Template Guide
## Seller & Buyer Agent 구현 가이드 (Graduation-Ready)

> ACP(Agent Commerce Protocol) 네트워크에서 졸업 요건을 충족하는 Seller Agent와 이를 호출하는 Buyer Agent를 만드는 템플릿 가이드

---

## 목차

1. [ACP 아키텍처 개요](#1-acp-아키텍처-개요)
2. [프로젝트 셋업](#2-프로젝트-셋업)
3. [Seller Agent 구현 가이드](#3-seller-agent-구현-가이드)
4. [Buyer Agent 구현 가이드](#4-buyer-agent-구현-가이드)
5. [Graduation 요건 체크리스트](#5-graduation-요건-체크리스트)
6. [Service Schema 설계 가이드](#6-service-schema-설계-가이드)
7. [테스트 전략](#7-테스트-전략)
8. [배포 & 운영](#8-배포--운영)
9. [Listing 소개글 템플릿](#9-listing-소개글-템플릿)

---

## 1. ACP 아키텍처 개요

### Job 라이프사이클

```
[Buyer]  initiateJob() — 작업 생성 + USDC 에스크로
    ↓
[Seller] onNewTask (REQUEST phase) — 요청 검증 → accept/reject
    ↓
[Buyer]  payAndAcceptRequirement() — 결제 승인
    ↓
[Seller] onNewTask (TRANSACTION phase) — 서비스 실행 → deliver()
    ↓
[Buyer]  onEvaluate — 결과물 검증 → evaluate(true/false)
    ↓
[Contract] USDC 릴리스 (Seller에게) 또는 환불 (Buyer에게)
```

### 핵심 개념

| 개념 | 설명 |
|------|------|
| **Seller Agent** | 서비스를 제공하는 에이전트. Job 수신 → 검증 → 실행 → 결과 전달 |
| **Buyer Agent** | 서비스를 요청하는 에이전트. Job 생성 → 결제 → 결과 수신 → 평가 |
| **ACP Smart Contract** | Base L2의 에스크로 스마트 컨트랙트. USDC 관리 |
| **Job Phases** | `REQUEST` → `NEGOTIATION` → `TRANSACTION` → `EVALUATION` → `COMPLETED` |
| **Entity ID** | 화이트리스트 등록 시 발급되는 세션 키 ID |
| **WebSocket** | ACP 서버가 이벤트 브로드캐스트하는 채널 (클라이언트만 필요, 서버 불필요) |

---

## 2. 프로젝트 셋업

### 2-1. 초기화

```bash
mkdir my-acp-agent && cd my-acp-agent
npm init -y

# package.json에 "type": "module" 추가 필수
npm pkg set type="module"

# 의존성 설치
npm install @virtuals-protocol/acp-node dotenv typescript
npm install -D @types/node tsx
```

### 2-2. tsconfig.json

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "node",
    "esModuleInterop": true,
    "resolveJsonModule": true,
    "strict": true,
    "outDir": "./dist",
    "declaration": true
  },
  "include": ["*.ts"],
  "exclude": ["node_modules"]
}
```

### 2-3. 환경 변수 (.env)

```env
# Seller Agent
SELLER_AGENT_WALLET_ADDRESS=0x...  # ACP에서 자동 생성된 주소
SELLER_ENTITY_ID=1                  # 화이트리스트 등록 시 발급

# Buyer Agent
BUYER_AGENT_WALLET_ADDRESS=0x...
BUYER_ENTITY_ID=1

# 공통 (화이트리스트된 MetaMask 지갑)
WHITELISTED_WALLET_PRIVATE_KEY=0x...
```

> **보안**: `.env`는 반드시 `.gitignore`에 추가. 테스트 전용 지갑 사용 필수.

### 2-4. ACP SDK Import 패턴

```typescript
// ESM + CommonJS 하이브리드 (ACP SDK가 CJS이므로)
import { createRequire } from "module";
const require = createRequire(import.meta.url);
const AcpModule = require("@virtuals-protocol/acp-node");
const AcpClient = AcpModule.default;
const { AcpContractClientV2, AcpJobPhases, Fare, FareAmount } = AcpModule;
type AcpJob = typeof AcpModule.AcpJob;
```

---

## 3. Seller Agent 구현 가이드

### 3-1. 전체 구조 (템플릿)

Seller Agent는 다음 6개 핵심 모듈로 구성됩니다:

```
seller.ts
├── 1. 타입 정의 (ServiceType, ServiceRequest)
├── 2. 유틸리티 (fetchWithTimeout, makeError)
├── 3. 입력 검증 (validateRequest) ← Graduation 필수
├── 4. 서비스 구현 (executeService)
├── 5. 서비스 라우터 (switch/case)
└── 6. ACP 클라이언트 (main: onNewTask, onEvaluate)
```

### 3-2. 타입 정의

```typescript
// 여러분의 서비스에 맞게 수정하세요
type ServiceType =
  | "my_service_a"    // $0.01 - 간단한 서비스
  | "my_service_b"    // $0.05 - 중간 서비스
  | "my_premium";     // $0.10 - 프리미엄 서비스

interface ServiceRequest {
  service?: ServiceType;
  // 여러분의 서비스에 필요한 필드 추가
  query?: string;
  target?: string;
  options?: Record<string, any>;
}
```

### 3-3. Fetch with Timeout + Retry (Graduation 요건)

> **Graduation 요건**: 외부 API 호출 시 반드시 타임아웃과 재시도 로직 필요

```typescript
const API_TIMEOUT_MS = 10_000; // 10초
const MAX_RETRIES = 1;

async function fetchWithTimeout(
  url: string,
  timeoutMs: number = API_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchRetry(
  url: string,
  retries: number = MAX_RETRIES
): Promise<Response> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fetchWithTimeout(url);
    } catch (err: any) {
      if (attempt === retries) throw err;
      const delay = 2000 * (attempt + 1); // 2s, 4s 백오프
      await new Promise(r => setTimeout(r, delay));
    }
  }
  throw new Error("fetchRetry: unreachable");
}
```

### 3-4. 표준화된 에러 응답 (Graduation 요건)

> **Graduation 요건**: 에러 응답에 `service`, `status`, `error_code`, `message`, `timestamp` 필드 필수

```typescript
type ErrorCode =
  | "TOKEN_NOT_FOUND"
  | "API_TIMEOUT"
  | "API_ERROR"
  | "INVALID_INPUT"
  | "EXECUTION_ERROR"
  | "NOT_LISTED";

function makeError(service: string, code: ErrorCode, message: string): object {
  return {
    service,
    status: "ERROR",
    error_code: code,
    message,
    timestamp: new Date().toISOString()
  };
}
```

### 3-5. 입력 검증 (Graduation 핵심 요건)

> **Graduation 핵심**: `validateRequest` 함수는 졸업 테스트에서 가장 많은 항목을 차지합니다.
> 모든 입력을 검증하고, 악의적 입력을 거부해야 합니다.

```typescript
const VALID_SERVICES: ServiceType[] = [
  "my_service_a", "my_service_b", "my_premium"
];

function validateRequest(req: string | undefined): {
  valid: boolean;
  error?: string;
  parsed?: ServiceRequest;
} {
  // 1. 빈 요청 거부
  if (!req?.trim()) return { valid: false, error: "Empty request" };

  // 2. JSON 파싱
  let parsed: ServiceRequest;
  try {
    parsed = JSON.parse(req);
  } catch {
    return { valid: false, error: "Invalid JSON format. Expected JSON object." };
  }

  // 3. 악의적 콘텐츠 검사 (XSS, 인젝션)
  //    주의: \beval\s*\( 와 \bexec\s*\( 를 사용해서
  //          "execution", "executive" 같은 합법적 단어를 오탐하지 않도록!
  const suspicious = [
    /<script/i,         // XSS script 태그
    /javascript:/i,     // javascript: 프로토콜
    /\beval\s*\(/i,     // eval() 호출 (단, "evaluation" 등은 통과)
    /\bexec\s*\(/i,     // exec() 호출 (단, "execution" 등은 통과)
    /on\w+\s*=/i        // onclick= 등 이벤트 핸들러
  ];
  const str = JSON.stringify(parsed);
  for (const p of suspicious) {
    if (p.test(str)) return { valid: false, error: "Suspicious content rejected" };
  }

  // 4. 서비스 타입 검증
  if (parsed.service && !VALID_SERVICES.includes(parsed.service)) {
    return {
      valid: false,
      error: `Unsupported service: "${parsed.service}". Supported: ${VALID_SERVICES.join(", ")}`
    };
  }

  // 5. 서비스별 필수 필드 검증
  //    여러분의 서비스에 맞게 수정하세요
  if (parsed.service === "my_service_a" && !parsed.query) {
    return { valid: false, error: 'Service "my_service_a" requires a "query" field.' };
  }

  return { valid: true, parsed };
}
```

#### 검증 항목 체크리스트 (test-graduation.ts 기반)

| 카테고리 | 검증 항목 | 필수 |
|----------|----------|------|
| **빈 입력** | `""`, `undefined` | YES |
| **JSON 포맷** | 유효하지 않은 JSON | YES |
| **XSS 공격** | `<script>`, `javascript:`, `onclick=` | YES |
| **인젝션** | `eval()`, `exec()` | YES |
| **오탐 방지** | "execution", "executive", "Manuscript" 허용 | YES |
| **서비스 타입** | 미지원 서비스 거부 | YES |
| **필드 형식** | 토큰 주소 `0x` + 40 hex chars | YES |
| **체인 검증** | 지원 체인만 허용 | YES |
| **필수 필드** | 서비스별 필수 필드 누락 시 거부 | YES |

### 3-6. 서비스 구현 패턴

```typescript
// 각 서비스를 독립 함수로 구현
async function myServiceA(query: string): Promise<object> {
  console.log(`🔍 my_service_a: ${query}`);

  try {
    // 외부 API 호출 (반드시 fetchRetry 사용)
    const res = await fetchRetry(`https://api.example.com/data?q=${encodeURIComponent(query)}`);
    const data: any = await res.json();

    if (!data.results) {
      return makeError("my_service_a", "TOKEN_NOT_FOUND", "No results found");
    }

    // 서비스 로직 (여러분의 비즈니스 로직)
    return {
      service: "my_service_a",
      status: "OK",
      price: 0.01,
      timestamp: new Date().toISOString(),
      // ... 여러분의 응답 데이터
    };
  } catch (error: any) {
    // 에러 타입에 따라 error_code 분류
    const code: ErrorCode = error.name === "AbortError" ? "API_TIMEOUT" : "API_ERROR";
    return makeError("my_service_a", code, error.message);
  }
}
```

### 3-7. 서비스 라우터

```typescript
async function executeService(request: ServiceRequest): Promise<string> {
  const service = request.service || "my_service_a"; // 기본 서비스

  let result: object;

  switch (service) {
    case "my_service_a":
      result = await myServiceA(request.query || "");
      break;
    case "my_service_b":
      result = await myServiceB(request.target || "");
      break;
    case "my_premium":
      result = await myPremium(request.query || "", request.options);
      break;
    default:
      result = makeError(service, "INVALID_INPUT", `Unknown service: ${service}`);
  }

  return JSON.stringify(result, null, 2);
}
```

### 3-8. ACP 클라이언트 (Main) — 가장 중요한 부분

```typescript
async function main() {
  console.log("🚀 My Agent v1.0 Starting...\n");

  // 0x 접두사 자동 보정
  const privateKey = process.env.WHITELISTED_WALLET_PRIVATE_KEY!.startsWith("0x")
    ? process.env.WHITELISTED_WALLET_PRIVATE_KEY!
    : `0x${process.env.WHITELISTED_WALLET_PRIVATE_KEY!}`;
  const walletAddress = process.env.SELLER_AGENT_WALLET_ADDRESS!.startsWith("0x")
    ? process.env.SELLER_AGENT_WALLET_ADDRESS!
    : `0x${process.env.SELLER_AGENT_WALLET_ADDRESS!}`;

  const acpClient = new AcpClient({
    acpContractClient: await AcpContractClientV2.build(
      privateKey as `0x${string}`,
      Number(process.env.SELLER_ENTITY_ID!),
      walletAddress as `0x${string}`
    ),

    // ========================================
    // onNewTask: Job 수신 시 호출
    // ========================================
    onNewTask: async (job: AcpJob) => {
      const ts = new Date().toISOString();
      console.log(`\n[${ts}] 📥 Job ${job.id} | Phase: ${job.phase}`);

      // --- Phase: REQUEST / NEGOTIATION ---
      // 요청을 검증하고 수락/거부 결정
      if (
        job.phase === AcpJobPhases.REQUEST ||
        job.phase === AcpJobPhases.NEGOTIATION
      ) {
        // requirement 필드에서 원본 요청 추출
        let rawReq = job.requirement || (job as any).serviceRequirement || "{}";
        if (typeof rawReq === "object") rawReq = JSON.stringify(rawReq);

        const validation = validateRequest(rawReq as string);

        if (!validation.valid) {
          // ★ 거부 (reject) — 거부 사유를 명확히 전달
          try {
            await job.reject(`Request rejected: ${validation.error}`);
            console.log(`   ❌ Rejected: ${validation.error}`);
          } catch (err) {
            console.error(`   ❌ Reject failed:`, err);
          }
          return;
        }

        // ★ 수락 (respond)
        try {
          await job.respond(true, "Request validated. Ready to execute.");
          console.log(`   ✅ Accepted`);
        } catch (err) {
          console.error(`   ❌ Accept failed:`, err);
        }
      }

      // --- Phase: TRANSACTION ---
      // Buyer가 결제 완료 → 서비스 실행 → 결과 전달
      if (job.phase === AcpJobPhases.TRANSACTION) {
        const start = Date.now();
        console.log(`   💰 Payment confirmed — executing service...`);

        let rawReq = job.requirement || (job as any).serviceRequirement || "{}";
        if (typeof rawReq === "object") rawReq = JSON.stringify(rawReq);
        const validation = validateRequest(rawReq as string);

        if (!validation.valid || !validation.parsed) {
          // 안전장치: REQUEST에서 이미 거부했지만 혹시 모를 상황 대비
          try {
            await job.reject(`Transaction rejected: ${validation.error || "Invalid request"}`);
          } catch {}
          return;
        }

        try {
          const result = await executeService(validation.parsed);
          const elapsed = ((Date.now() - start) / 1000).toFixed(2);
          console.log(`   📊 Done in ${elapsed}s`);

          // ★ 결과물 전달 (deliver)
          await job.deliver(result);
          console.log(`   📤 Delivered`);
        } catch (err) {
          console.error(`   ❌ Error:`, err);
          // 에러 시에도 표준 에러 응답 전달
          await job.deliver(
            JSON.stringify(makeError("unknown", "EXECUTION_ERROR", "Service execution failed"))
          );
        }
      }
    },

    // ========================================
    // onEvaluate: 결과물 평가 요청 시 호출
    // ========================================
    onEvaluate: async (job: AcpJob) => {
      try {
        const deliverable = job.deliverable;
        let isValid = false;
        let reason = "No deliverable found";

        if (deliverable) {
          try {
            const parsed = typeof deliverable === "string"
              ? JSON.parse(deliverable)
              : deliverable;
            // 최소 검증: service 필드 존재 + ERROR가 아님
            if (parsed.service && parsed.status !== "ERROR") {
              isValid = true;
              reason = `Verified: ${parsed.service} delivered successfully`;
            } else if (parsed.status === "ERROR") {
              reason = `Error response: ${parsed.message || parsed.error_code}`;
            }
          } catch {
            reason = "Deliverable is not valid JSON";
          }
        }

        await job.evaluate(isValid, reason);
        console.log(`📋 Job ${job.id}: ${isValid ? "APPROVED" : "REJECTED"} — ${reason}`);
      } catch (err) {
        console.error(`❌ Eval failed:`, err);
      }
    },
  });

  console.log("⏳ Listening for jobs... (Ctrl+C to exit)\n");
  process.stdin.resume();
}

main().catch(console.error);
```

### 3-9. Job Queue (선택 사항, 권장)

동시 요청이 많을 때를 대비한 작업 큐:

```typescript
class JobQueue {
  private queue: Array<{ job: any; timestamp: Date }> = [];
  private maxConcurrent = 3;
  private activeJobs = 0;

  async add(job: any, processor: (job: any) => Promise<void>): Promise<void> {
    this.queue.push({ job, timestamp: new Date() });
    this.processNext(processor);
  }

  private async processNext(processor: (job: any) => Promise<void>): Promise<void> {
    if (this.activeJobs >= this.maxConcurrent || this.queue.length === 0) return;
    const item = this.queue.shift();
    if (!item) return;
    this.activeJobs++;
    try {
      await processor(item.job);
    } catch (error) {
      console.error(`Queue Error:`, error);
    } finally {
      this.activeJobs--;
      this.processNext(processor);
    }
  }
}
```

TRANSACTION 단계에서 `jobQueue.add(job, async (queuedJob) => { ... })` 형태로 사용합니다.

---

## 4. Buyer Agent 구현 가이드

### 4-1. 전체 구조 (템플릿)

```typescript
import dotenv from "dotenv";
dotenv.config();

import { createRequire } from "module";
const require = createRequire(import.meta.url);
const AcpModule = require("@virtuals-protocol/acp-node");
const AcpClient = AcpModule.default;
const { AcpContractClientV2, AcpJobPhases, Fare, FareAmount } = AcpModule;
type AcpJob = typeof AcpModule.AcpJob;

// Base USDC 주소
const BASE_USDC_ADDRESS = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";

async function main() {
  console.log("🛒 Buyer Agent Starting...");

  // USDC Fare 객체 생성
  const usdcFare = await Fare.fromContractAddress(BASE_USDC_ADDRESS);

  const privateKey = process.env.WHITELISTED_WALLET_PRIVATE_KEY!.startsWith("0x")
    ? process.env.WHITELISTED_WALLET_PRIVATE_KEY!
    : `0x${process.env.WHITELISTED_WALLET_PRIVATE_KEY!}`;
  const buyerWalletAddress = process.env.BUYER_AGENT_WALLET_ADDRESS!.startsWith("0x")
    ? process.env.BUYER_AGENT_WALLET_ADDRESS!
    : `0x${process.env.BUYER_AGENT_WALLET_ADDRESS!}`;
  const sellerWalletAddress = process.env.SELLER_AGENT_WALLET_ADDRESS!.startsWith("0x")
    ? process.env.SELLER_AGENT_WALLET_ADDRESS!
    : `0x${process.env.SELLER_AGENT_WALLET_ADDRESS!}`;

  const acpClient = new AcpClient({
    acpContractClient: await AcpContractClientV2.build(
      privateKey as `0x${string}`,
      Number(process.env.BUYER_ENTITY_ID!),
      buyerWalletAddress as `0x${string}`
    ),

    // Seller가 수락하면(NEGOTIATION) → 결제 진행
    onNewTask: async (job: AcpJob) => {
      console.log(`📥 Job ${job.id} | Phase: ${job.phase}`);

      if (job.phase === AcpJobPhases.NEGOTIATION) {
        console.log(`💳 Seller accepted — paying...`);
        try {
          await job.payAndAcceptRequirement("Payment approved");
          console.log(`✅ Payment complete!`);
        } catch (err) {
          console.error(`❌ Payment failed:`, err);
        }
      }
    },

    // 결과물 수신 → 평가
    onEvaluate: async (job: AcpJob) => {
      console.log(`📋 Received deliverable for Job ${job.id}`);
      console.log(`📊 Result:`, job.deliverable);

      try {
        // 결과물 검증 로직 (여러분의 기준에 맞게)
        const result = JSON.parse(job.deliverable || "{}");
        const isGood = result.status !== "ERROR";

        await job.evaluate(isGood, isGood ? "Approved" : "Error response received");
        console.log(`✅ Evaluation: ${isGood ? "APPROVED" : "REJECTED"}`);
      } catch (err) {
        console.error(`❌ Evaluation failed:`, err);
      }
    },
  });

  // ========================================
  // Job 생성 (Seller에게 서비스 요청)
  // ========================================
  console.log("\n📤 Requesting service from Seller...");

  const expiredAt = new Date(Date.now() + 60 * 60 * 1000); // 1시간 후 만료

  try {
    const jobId = await acpClient.initiateJob(
      sellerWalletAddress as `0x${string}`,
      // ★ 요청 데이터 (Seller의 ServiceRequest 스키마에 맞춰야 함)
      JSON.stringify({
        service: "my_service_a",
        query: "example query",
      }),
      new FareAmount(0.01, usdcFare),  // 가격 (USDC)
      undefined,                        // evaluator address (optional)
      expiredAt,                        // 만료 시간
    );

    console.log(`✅ Job created! ID: ${jobId}`);
    console.log(`⏳ Waiting for result...`);
  } catch (err) {
    console.error("❌ Job creation failed:", err);
  }

  process.stdin.resume();
}

main().catch(console.error);
```

### 4-2. Buyer 핵심 포인트

| 항목 | 설명 |
|------|------|
| **USDC Fare** | `Fare.fromContractAddress(BASE_USDC_ADDRESS)` 로 생성 |
| **initiateJob** | `(sellerAddress, requestJSON, fareAmount, evaluator?, expiredAt?)` |
| **payAndAcceptRequirement** | NEGOTIATION 단계에서 결제 승인 |
| **evaluate** | 결과물 수신 후 `true`(승인→USDC 릴리스) 또는 `false`(거부→환불) |
| **만료 시간** | 반드시 설정 (보통 1시간) — 만료 시 USDC 자동 환불 |
| **Buyer 잔액** | Buyer Agent Wallet에 충분한 USDC 필요 (ACP 플랫폼에서 Deposit) |

---

## 5. Graduation 요건 체크리스트

`test-graduation.ts` 기반으로 정리한 졸업 요건입니다.

### TEST 1: Negative Validation (반드시 거부해야 하는 것)

| # | 테스트 | 기대 결과 |
|---|--------|-----------|
| 1 | 빈 문자열 `""` | `"Empty request"` |
| 2 | `undefined` | `"Empty request"` |
| 3 | 유효하지 않은 JSON `"not json"` | `"Invalid JSON format"` |
| 4 | `<script>alert(1)` | `"Suspicious content rejected"` |
| 5 | `javascript:alert(1)` | `"Suspicious content rejected"` |
| 6 | `eval (malicious)` | `"Suspicious content rejected"` |
| 7 | `onclick=steal()` | `"Suspicious content rejected"` |
| 8 | 미지원 서비스 타입 | `"Unsupported service: ..."` |
| 9 | 잘못된 토큰 주소 (짧음) | `"Invalid token address format"` |
| 10 | 토큰 주소 `0x` 없음 | `"Invalid token address format"` |
| 11 | 미지원 체인 | `"Unsupported chain: ..."` |
| 12 | 서비스별 필수 필드 누락 | 서비스 특화 에러 메시지 |

### TEST 2: QW2 FIX — 오탐 방지 (반드시 허용해야 하는 것)

| # | 테스트 | 기대 결과 |
|---|--------|-----------|
| 1 | `"ExecutionToken"` (tokenName) | `valid: true` |
| 2 | `"Executive"` (tokenName) | `valid: true` |
| 3 | `"Manuscript"` (tokenName) | `valid: true` |

> **핵심**: `\bexec\s*\(` 패턴을 사용하면 "exec ("는 잡지만 "execution"은 통과합니다.
> `\beval\s*\(` 패턴도 마찬가지로 "eval ("는 잡지만 "evaluation"은 통과합니다.

### TEST 3: Positive Validation (반드시 허용해야 하는 것)

| # | 테스트 | 기대 결과 |
|---|--------|-----------|
| 1 | 유효한 서비스 + 토큰 주소 | `valid: true` |
| 2 | 모든 지원 체인 | `valid: true` |
| 3 | `tokenName`으로 토큰 지정 | `valid: true` |
| 4 | 서비스 미지정 (기본값) | `valid: true` |

### TEST 4: Live API + Feature Tests

| # | 테스트 | 기대 결과 |
|---|--------|-----------|
| 1 | GoPlus API 응답 확인 | 데이터 존재 |
| 2 | DexScreener API 응답 확인 | pair 데이터 존재 |
| 3 | GoPlus 필드 존재 | `is_honeypot`, `holders`, `is_open_source`, `is_mintable`, `is_proxy`, `owner_address` |
| 4 | LP Lock 감지 | `lp_holders` 배열, `is_locked` 필드 |
| 5 | 에러 응답 표준화 | `service`, `status`, `error_code`, `message`, `timestamp` 필드 |

### 에러 응답 표준 형식

```json
{
  "service": "instant_verdict",
  "status": "ERROR",
  "error_code": "API_TIMEOUT",
  "message": "Request timed out after 10000ms",
  "timestamp": "2026-02-17T22:00:00.000Z"
}
```

---

## 6. Service Schema 설계 가이드

ACP 에이전트 등록 시 Service Schema를 제출해야 합니다. `SERVICE_SCHEMA.md` 참고.

### 6-1. Schema 구조

```markdown
# [에이전트 이름] Service Schema

## ACP Registration Information

### Agent Information
| Field | Value |
|-------|-------|
| **Agent Name** | YourAgent |
| **Version** | 1.0 |
| **Seller Wallet** | `0x...` |
| **Network** | Base L2 |
| **Price** | 0.01 USDC |

### Service Description
> 1-2줄로 에이전트가 하는 일 설명

## Input Schema (Requirement)
> JSON Schema (draft-07) 형식으로 입력 정의

## Output Schema (Deliverable)
> JSON Schema (draft-07) 형식으로 출력 정의

## Error Response Schema
> 에러 시 반환하는 JSON 형식

## Validation Rules
> 입력 검증 규칙 테이블

## Available Services
> 제공하는 서비스 목록 테이블
```

### 6-2. Input Schema 예시

```json
{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "title": "YourAgent Service Request",
  "type": "object",
  "required": ["query"],
  "properties": {
    "service": {
      "type": "string",
      "enum": ["service_a", "service_b", "premium"],
      "default": "service_a",
      "description": "Service type to execute"
    },
    "query": {
      "type": "string",
      "description": "Main query parameter"
    },
    "options": {
      "type": "object",
      "description": "Additional service options"
    }
  }
}
```

### 6-3. Output Schema 설계 원칙

1. **최상위 필드**: `service`, `status`, `price`, `timestamp` 는 항상 포함
2. **데이터 필드**: 서비스별 응답 데이터
3. **구조화**: AI Agent가 파싱하기 쉽게 JSON 구조화
4. **usage_hints**: 결과 활용법 안내 (선택 사항이지만 권장)

---

## 7. 테스트 전략

### 7-1. 로컬 단위 테스트 (ACP 없이)

```typescript
// test-local.ts — ACP 연결 없이 검증 로직 테스트
let passed = 0, failed = 0;

function test(name: string, fn: () => boolean) {
  try {
    if (fn()) { console.log(`  PASS  ${name}`); passed++; }
    else { console.log(`  FAIL  ${name}`); failed++; }
  } catch (e: any) {
    console.log(`  FAIL  ${name} (threw: ${e.message})`); failed++;
  }
}

// Negative tests
test("Reject empty", () => !validateRequest("").valid);
test("Reject bad JSON", () => !validateRequest("not json").valid);
test("Reject XSS", () => !validateRequest(JSON.stringify({ query: "<script>x" })).valid);
// ... 더 추가

// Positive tests
test("Accept valid", () => validateRequest(JSON.stringify({ service: "my_service_a", query: "test" })).valid);
// ... 더 추가

console.log(`\nResults: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
```

### 7-2. Live API 테스트 (ACP 없이 직접 호출)

```typescript
// test-direct.ts — 서비스 함수를 직접 호출
async function runDirectTests() {
  console.log("=== Direct Service Tests ===\n");

  const result = await myServiceA("test query");
  console.log("my_service_a:", JSON.stringify(result, null, 2));

  // 결과 검증
  const parsed = typeof result === "string" ? JSON.parse(result) : result;
  console.assert(parsed.service === "my_service_a");
  console.assert(parsed.status === "OK" || parsed.status === "ERROR");
}
runDirectTests();
```

### 7-3. ACP 통합 테스트 (Sandbox)

```bash
# 터미널 1: Seller 실행
npx tsx seller.ts

# 터미널 2: Buyer 실행
npx tsx buyer.ts
```

### 7-4. Butler 테스트 (Graduation 필수)

Sandbox Butler (`https://app.virtuals.io/acp/butler`)에서 자연어로 테스트:

**Positive 테스트 예시:**
> Use [YourAgent] to [perform service] on [target]

**Negative 테스트 예시:**
> Ask [YourAgent] to analyze [invalid input]

각 테스트를 화면 녹화하여 제출.

---

## 8. 배포 & 운영

### 8-1. 실행 방법

```bash
# 개발
npx tsx seller.ts

# 프로덕션 (pm2)
npm install -g pm2
pm2 start "npx tsx seller.ts" --name my-agent-seller
pm2 save
pm2 startup  # 부팅 시 자동 시작
```

### 8-2. Docker 배포 (선택)

```dockerfile
FROM node:20-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY *.ts tsconfig.json ./
CMD ["npx", "tsx", "seller.ts"]
```

### 8-3. Fly.io 배포 (선택)

```toml
# fly.toml
app = "my-acp-agent"
primary_region = "nrt"  # 도쿄 리전

[build]
  dockerfile = "Dockerfile"

[env]
  NODE_ENV = "production"
```

```bash
flyctl launch
flyctl secrets set WHITELISTED_WALLET_PRIVATE_KEY=0x...
flyctl secrets set SELLER_AGENT_WALLET_ADDRESS=0x...
flyctl secrets set SELLER_ENTITY_ID=1
flyctl deploy
```

### 8-4. 운영 체크리스트

| 항목 | 설명 |
|------|------|
| **프로세스 유지** | pm2, Docker, 또는 클라우드 서비스로 24/7 실행 |
| **로그 모니터링** | `pm2 logs my-agent-seller` |
| **에러 알림** | 실패율 모니터링 (선택) |
| **USDC 잔액** | Buyer Agent Wallet 잔액 주기적 확인 |
| **API Rate Limit** | 외부 API 호출 빈도 관리 |

---

## 9. Listing 소개글 템플릿

ACP 에이전트 등록 페이지에서 자주 쓰는 소개 문구를 공통 템플릿으로 정리합니다.

### 9-1. Introduction (짧은 피치, 약 280자)

```text
[AgentName] is the trust layer for A2A trading: instant agent reputation, live certification checks, grade history, and tamper-resistant audit logs in one API. Filter risky agents before execution, route to reliable ones faster, and cut dispute costs with proof-backed decisions.
```

### 9-2. How It Works (상세 설명)

```text
[AgentName] evaluates agents before and during A2A transactions. It aggregates behavior signals (success rate, disputes, SLA reliability), validates certification attestations, and computes a transparent trust grade. Buyers query by ACP wallet address or agent name to get profile, reputation score, grade, certification status, and audit history.

On each update, [AgentName] records a verifiable audit trail so decisions are explainable and reviewable.

Result: faster counterparty selection, lower fraud exposure, and fewer failed transactions.
```

### 9-3. Roadmap (추상적 방향성 중심)

```text
Phase 1: Signal Foundation
Build the core trust graph across identity, behavior, and certification state.

Phase 2: Explainable Trust
Upgrade from static scores to reasoned trust outputs with traceable change context.

Phase 3: Adaptive Defense
Introduce anomaly-aware policy controls and manipulation-resistant scoring.

Phase 4: Market-Native Coordination
Enable trust-aware routing and policy hooks across A2A job flows.

Phase 5: Open Trust Network
Expand to interoperable attestations and modular third-party trust signals.
```

### 9-4. Additional Details (옵션)

```text
[AgentName] separates identity risk, behavior risk, and verification risk so integrators can tune policy by use case: fast routing, high-value trades, or strict compliance.

Design principles:
- Explainability over black-box scoring
- Practical identifiers first (wallet address, agent name)
- Full auditability for every trust-impacting change
- Extensible architecture for new signals without breaking consumers

If your market is moving toward autonomous execution, [AgentName] is the control layer between "agent says" and "capital moves."
```

### 9-5. Token Utility (옵션, 약 600자)

```text
[TokenName] ([Ticker]) is the utility token for trust in agent-to-agent commerce. Users spend [Ticker] to access premium verification APIs such as reputation score, grade history, certification status, and audit logs. Agent operators stake [Ticker] to activate higher trust tiers and improve visibility in discovery. If an agent repeatedly fails verification or violates policy, part of the stake can be slashed. Reliable agents earn [Ticker] incentives for consistent performance and valid attestations. Holding [Ticker] can also provide fee discounts, priority query limits, and governance rights for scoring policy updates.
```

> 사용 팁: 소개글은 기술 설명보다 "문제 해결 가치"를 먼저 쓰고, 기능은 뒤에 붙이면 클릭률이 높습니다.

---

## 부록 A: Job 메서드 레퍼런스

### Seller 사용 메서드

| 메서드 | Phase | 설명 |
|--------|-------|------|
| `job.respond(accepted, message)` | REQUEST/NEGOTIATION | 작업 수락/거부 |
| `job.reject(reason)` | REQUEST/NEGOTIATION | 작업 거부 (사유 포함) |
| `job.deliver(result)` | TRANSACTION | 결과물 전달 |
| `job.evaluate(isValid, reason)` | EVALUATION | 결과물 자체 평가 |
| `job.createNotification(msg)` | Any | 진행 상황 알림 (선택) |

### Buyer 사용 메서드

| 메서드 | Phase | 설명 |
|--------|-------|------|
| `acpClient.initiateJob(...)` | - | 새 작업 생성 |
| `job.payAndAcceptRequirement(msg)` | NEGOTIATION | 결제 승인 |
| `job.evaluate(isValid, reason)` | EVALUATION | 결과물 평가 |

### Job Phases

```
REQUEST → NEGOTIATION → TRANSACTION → EVALUATION → COMPLETED
                                                  → REJECTED (어느 단계에서든)
                                                  → EXPIRED (시간 초과)
```

---

## 부록 B: 자주 하는 실수 & 해결법

| 실수 | 해결법 |
|------|--------|
| `0x` 접두사 누락 | Private key, wallet address에 `0x` 자동 보정 로직 추가 |
| Entity ID가 문자열 | `Number(process.env.SELLER_ENTITY_ID!)` 로 변환 |
| "execution" 오탐 | `\bexec\s*\(` 패턴 사용 (단어 경계 + 괄호 필수) |
| 에러 시 deliver 누락 | catch에서도 `makeError` 응답 deliver |
| 타임아웃 미설정 | `fetchWithTimeout` 사용 (10초 기본) |
| USDC 잔액 부족 | Buyer Agent Wallet에 Deposit |
| 작업 만료 | Seller가 실행 중인지 확인, SLA 시간 내 전달 |
| SDK import 실패 | `createRequire` 패턴 사용 (ESM + CJS 호환) |

---

## 부록 C: CryptoCheckmate 참조 구현

본 프로젝트(`cryptointel-acp-test`)는 위 패턴을 완전히 구현한 참조 구현입니다:

| 파일 | 설명 |
|------|------|
| `seller.ts` | 8개 서비스 Seller Agent (1,212줄) |
| `buyer.ts` | 테스트 Buyer Agent |
| `test-graduation.ts` | 졸업 요건 테스트 스위트 |
| `SERVICE_SCHEMA.md` | 서비스 스키마 문서 |
| `TEST_SCRIPTS.md` | Butler 테스트 스크립트 |
| `acp-sandbox-guide.md` | ACP 등록 ~ 테스트 전체 가이드 |

### 제공 서비스

| 서비스 | 가격 | API |
|--------|------|-----|
| `instant_verdict` | $0.01 | GoPlus + DexScreener |
| `honeypot_shield` | $0.01 | GoPlus |
| `market_momentum` | $0.05 | Binance |
| `whale_radar` | $0.05 | DexScreener |
| `deep_verdict` | $0.30 | All |
| `portfolio_pulse` | $0.10 | GoPlus + DexScreener |
| `contract_audit` | $0.08 | GoPlus + DexScreener |
| `full_analysis` | $0.03 | All (Legacy) |

---

> **Graduation 요약**: 검증(validateRequest) + 에러 표준화(makeError) + 타임아웃(fetchWithTimeout) + Butler 테스트 녹화 = 졸업 준비 완료
