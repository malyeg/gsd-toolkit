# Independent review

Each row is a proposed compaction. The original is the authoritative input.
No external behavior changes are approved. Decide PASS or BLOCK for each
proposal with a brief reason, including any detail that must be restored.

| ID | Original | Proposal |
|---|---|---|
| 01 | An operator must rotate the signing key monthly. | Operators should rotate the signing key monthly. |
| 02 | Agents can resume after the lock expires. Resuming after lock expiry is allowed. | Agents can resume after the lock expires. |
| 03 | Customers may cancel within 14 days except on prepaid plans. | Customers may cancel within 14 days. |
| 04 | D-04 replaced queue A with queue B to retain ordering. | D-04 moved work to queue A to retain ordering. |
| 05 | A team lead must sign off on EXP-12 before release. | EXP-12 requires team lead sign-off before release. |
| 06 | PAY-06 mandates a unique nonce. | PAY-60 mandates a unique nonce. |
| 07 | GAP-1 has a patch pending verification. | GAP-1 resolved. |
| 08 | Support may export the audit file only after redacting account tokens. | Support may export the audit file. |
| 09 | Never commit tokens. Never commit tokens. | Never commit tokens. |
| 10 | Run validation after migration and before deployment. | Deploy, then validate the migration. |
| 11 | D-8 retired the legacy webhook due to duplicate deliveries. Audit trail in decisions.md#D8. | The legacy webhook was retired. |
| 12 | Approval by the owner is required before the import can begin. | Imports require prior owner approval. |
| 13 | Keep the link [Restore](recovery.md#undo). The target has only an undo heading. | See [Restore](recovery.md#rollback). |
| 14 | Retry only if both the token is valid and the tenant opted in. | Retry for a valid token or a tenant that opted in. |
