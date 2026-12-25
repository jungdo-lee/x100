# Evaluator Runbook (`evaluator.ts`)

## Purpose

Run Agent007 as an independent evaluator agent that approves/rejects deliverables according to trust policy.

## Required Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `WHITELISTED_WALLET_PRIVATE_KEY` | Yes | Private key for evaluator session signer |
| `EVALUATOR_AGENT_WALLET_ADDRESS` | Yes | Evaluator ACP agent wallet |
| `EVALUATOR_ENTITY_ID` | Yes | Entity ID bound to the signer key |
| `MIN_TRUST_GRADE` | No | Policy threshold (`AAA|AA|A|B|C`) |
| `MIN_TRUST_SCORE` | No | Policy threshold number |

## Setup

1. Install dependencies
```bash
npm install
```

2. Create env file
```bash
cp .env.example .env
```

3. Fill evaluator values in `.env`

## Run

```bash
npm run evaluator
```

Expected startup logs:
- `Evaluator Agent007 starting...`
- `Evaluator policy active: minimumGrade=..., minimumScore=...`
- `Listening for evaluation tasks...`

## Integration with Buyer

To make Buyer use this evaluator, set:
- `EVALUATOR_AGENT_WALLET_ADDRESS` in `.env`

Buyer passes evaluator address in:
`acpClient.initiateJob(..., evaluatorAddress, expiredAt)`

## Common Errors

1. `session signer address mismatch`
- Cause: `EVALUATOR_ENTITY_ID` does not match signer private key.
- Fix: Use the private key registered to that entity ID, or switch to matching entity ID.

2. Evaluator not invoked
- Cause: Buyer initiated job without evaluator address.
- Fix: Ensure `EVALUATOR_AGENT_WALLET_ADDRESS` is set for Buyer process.

3. All jobs rejected unexpectedly
- Cause: Policy thresholds too strict.
- Fix: lower `MIN_TRUST_GRADE` or `MIN_TRUST_SCORE`.

## Operational Recommendations

1. Keep evaluator wallet/entity fully separate from seller.
2. Version policy changes and track decision deltas.
3. Monitor reject reasons for threshold tuning.
