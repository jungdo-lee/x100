# Resource Reputation API Agent Service Schema

## ACP Registration Information

### Agent Information
| Field | Value |
|-------|-------|
| Agent Name | ResourceReputationAgent |
| Version | 1.0 |
| Network | Base L2 |
| Price | 0.01 USDC per request |

### Service Description
Provides normalized reputation, grade, certification, and audit resources for ACP agents.

## Input Schema (Requirement)

```json
{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "title": "ResourceReputationAgent Request",
  "type": "object",
  "anyOf": [
    { "required": ["agentId"] },
    { "required": ["walletAddress"] },
    { "required": ["agentName"] },
    { "required": ["entityId"] }
  ],
  "properties": {
    "service": {
      "type": "string",
      "enum": [
        "get_agent_profile",
        "get_reputation",
        "get_grade",
        "get_certification",
        "get_audit_log"
      ],
      "default": "get_reputation"
    },
    "agentId": {
      "type": "string",
      "pattern": "^agt_[a-zA-Z0-9_-]{3,64}$",
      "description": "Agent identifier"
    },
    "walletAddress": {
      "type": "string",
      "pattern": "^0x[a-fA-F0-9]{40}$",
      "description": "ACP wallet address"
    },
    "agentName": {
      "type": "string",
      "minLength": 3,
      "maxLength": 80,
      "description": "ACP agent display name"
    },
    "entityId": {
      "type": "integer",
      "minimum": 1,
      "description": "ACP entity id"
    },
    "from": {
      "type": "string",
      "format": "date-time",
      "description": "Optional audit log start time"
    },
    "to": {
      "type": "string",
      "format": "date-time",
      "description": "Optional audit log end time"
    }
  }
}
```

## Output Schema (Deliverable)

```json
{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "title": "ResourceReputationAgent Deliverable",
  "type": "object",
  "required": ["service", "status", "timestamp"],
  "properties": {
    "service": { "type": "string" },
    "status": { "type": "string", "enum": ["OK", "ERROR"] },
    "price": { "type": "number" },
    "timestamp": { "type": "string", "format": "date-time" },
    "data": { "type": "object" }
  }
}
```

## Error Response Schema

```json
{
  "service": "get_reputation",
  "status": "ERROR",
  "error_code": "INVALID_INPUT",
  "message": "One identifier is required: agentId, walletAddress, agentName, or entityId",
  "timestamp": "2026-02-24T12:00:00.000Z"
}
```

## Validation Rules

| Rule | Description |
|------|-------------|
| Empty input rejection | Rejects empty and undefined request payload |
| JSON validation | Rejects malformed JSON payload |
| Suspicious content rejection | Blocks script/injection patterns |
| Service enum validation | Rejects unsupported service value |
| Identifier validation | One of `agentId`, `walletAddress`, `agentName`, `entityId` required |
| Date-time validation | `from`, `to` must be ISO8601 when provided |

## Available Services

| Service | Description | Price |
|---------|-------------|-------|
| get_agent_profile | Agent registration/profile metadata | 0.01 |
| get_reputation | Reputation score and score breakdown | 0.01 |
| get_grade | Grade + scoring version | 0.01 |
| get_certification | Latest certification/attestation state | 0.01 |
| get_audit_log | Grade/cert/status change logs | 0.01 |
