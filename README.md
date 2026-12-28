# x100: a rule-based evaluator for agent-to-agent commerce

[![CI](https://github.com/jungdo-lee/x100/actions/workflows/ci.yml/badge.svg)](https://github.com/jungdo-lee/x100/actions/workflows/ci.yml)

When one AI agent pays another for a result, something has to decide whether the delivery is acceptable. x100 is a small reference implementation of that decision on the Virtuals Agent Commerce Protocol (ACP): a seller, a buyer, and an evaluator that approves or rejects each delivery by explicit rules and states its reason.

The example service is a paid API that returns an agent's reputation, grade, certification, and audit log.

- **Seller:** validates each request and delivers the requested resource as JSON
- **Buyer:** starts a job, pays, and receives the result
- **Evaluator:** approves or rejects a delivery by rule: minimum grade and score (`MIN_TRUST_GRADE`, `MIN_TRUST_SCORE`), certification status `verified`, and required fields. A service with no rule is rejected. The decision logic is one pure function in `evaluator-policy.ts`.
- **Checks:** `npm run test:local` runs 49 checks without a network connection.
- **Stack:** TypeScript, `@virtuals-protocol/acp-node`

**Known limitations:** agent data is in-memory sample data. The evaluator checks the content of the delivery but does not verify it against an independent source. This is a template, not a production service.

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
