# B0028-02e — Make owner-bound provenance feedback explicit

## Root cause

After C2d forwarded the exact task contract, the model still submitted wrong provenance
values. The owner returned generic `PROVENANCE_INVALID` feedback that said to copy values
from bounded context but did not state the exact required profile ID, declaration version,
or context digest. The model failed to converge within the bounded correction budget.

## Required work

- Keep exact owner-bound provenance validation unchanged.
- Make the retryable correction feedback explicitly state the expected non-secret
  `profileId`, declaration version, and context digest.
- Keep the feedback bounded and do not expose credentials, raw context, or authority.
- Add focused regression coverage for the explicit feedback values.

## Planned commit

`B0028-C2e: Make P9-76 provenance correction feedback explicit`

## Status

`proven` in `42cb3b4`. Focused feedback regression passed and the final live run
exercised the explicit correction contract before bounded terminal rejection.
