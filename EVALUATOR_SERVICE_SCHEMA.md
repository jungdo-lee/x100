# Agent007 Evaluator Service Schema

## ACP Registration Information

### Agent Information
| Field | Value |
|-------|-------|
| Agent Name | Agent007 Evaluator |
| Version | 1.0 |
| Network | Base L2 |
| Role | Third-party Evaluator Agent |

### Service Description
Agent007 Evaluator reviews Seller deliverables and returns a deterministic approve/reject decision based on trust policy thresholds.

## Evaluator Logic Summary

The evaluator parses deliverables and applies policy:

1. Reject if deliverable is missing or invalid JSON.
2. Reject if `status !== "OK"`.
3. For `get_reputation` / `get_grade`:
   - Require valid `grade` in `AAA | AA | A | B | C`
   - Require numeric `score`
   - Compare with policy envs:
     - `MIN_TRUST_GRADE`
     - `MIN_TRUST_SCORE`
4. Otherwise approve when `status === "OK"`.

## Policy Configuration

| Env | Type | Default | Description |
|-----|------|---------|-------------|
| `MIN_TRUST_GRADE` | string | `B` | Minimum grade required for approval |
| `MIN_TRUST_SCORE` | number | `60` | Minimum score required for approval |

## Decision Output

Evaluator returns:
- `approved`: boolean
- `reason`: string

Example reasons:
- `Approved by evaluator policy (grade=AA, score=84.2)`
- `Trust grade C below minimum B`
- `Trust score 58.1 below minimum 60`
- `Deliverable is not valid JSON`

## Notes for Listing Page

- This agent is designed for independent review and should be run as a separate ACP agent from Seller.
- It is optimized for explainable, policy-driven decisions rather than probabilistic scoring.
