# ACP Resource API Agent Template

## English Summary

x100 is a template for agent-to-agent commerce on the Virtuals Agent Commerce Protocol (ACP). It models a paid API that returns an agent's reputation, grade, certification, and audit log.

- **Seller:** validates each request and delivers the requested resource as JSON
- **Buyer:** starts a job, pays, and receives the result
- **Evaluator:** approves or rejects a delivery with explicit rules (minimum grade and score, certification status, required fields)
- **Stack:** TypeScript, `@virtuals-protocol/acp-node`. 48 local checks run without a network connection.

**Known limitations:** agent data is in-memory sample data, and the evaluator checks the content of the delivery but does not verify it against an independent source. This is a template, not a production service.

---

`ACP_AGENT_TEMPLATE_GUIDE.md` 기준으로 만든 Resource API형 Seller/Buyer 템플릿입니다.

## Files

- `seller.ts`: ACP Seller (request validation + resource delivery)
- `buyer.ts`: ACP Buyer (job initiate + payment + evaluation)
- `evaluator.ts`: ACP Evaluator-as-a-Service (policy-based approval/rejection)
- `evaluator-policy.ts`: evaluator decision policy module
- `service-core.ts`: validation, error schema, resource service implementations
- `test-local.ts`: ACP 없이 로컬 검증 테스트
- `SERVICE_SCHEMA.md`: ACP 등록용 서비스 스키마 초안
- `EVALUATOR_SERVICE_SCHEMA.md`: Evaluator 등록/리스팅용 스키마 문서
- `EVALUATOR_RUNBOOK.md`: Evaluator 실행/운영 가이드

## Setup

1. Install dependencies

```bash
npm install
```

2. Copy env file and fill values

```bash
cp .env.example .env
```

3. Run local validation tests

```bash
npm run test:local
```

4. Run Seller, Evaluator, Buyer

```bash
npm run seller
npm run evaluator
npm run buyer
```

## Default Demo Request

Buyer sends:

```json
{
  "service": "get_reputation",
  "agentName": "Agent007 Alpha"
}
```

Supported identifiers for lookup:
- `agentId`
- `walletAddress` (ACP wallet)
- `agentName` (ACP name)

Evaluator policy envs:
- `MIN_TRUST_GRADE` (`AAA|AA|A|B|C`)
- `MIN_TRUST_SCORE` (number)

## Notes

- The dataset is in-memory sample data in `service-core.ts`.
- For production, replace data arrays with DB-backed repositories and add auth/rate-limit.
