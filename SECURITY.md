# Security policy

## Supported versions

Security fixes target the current `main` branch. Older snapshots and app builds should be updated before reporting a vulnerability. This volunteer-maintained project does not offer a guaranteed response or remediation SLA.

## Reporting a vulnerability

Use this repository's **Security → Report a vulnerability** private reporting option when available. If that option is unavailable, open a minimal issue asking the repository owner for a private reporting channel, without publishing vulnerability details.

Do not post credentials, personal data, working attack payloads against the public service, or private logs in public issues. Include affected versions, a minimal local reproduction, expected/observed behavior and impact through the private channel. Test only against systems you control; do not probe other players or production infrastructure.

## Supply-chain verification

Container base images are pinned by manifest digest. The committed Gradle wrapper JAR is required bootstrap tooling, not an arbitrary release binary; its SHA-256 matches the official Gradle 8.14.3 wrapper checksum and is checked by wrapper-validation CI. Gradle also verifies the distribution archive checksum. See `https://github.com/hapheus/sudoku-shift/issues/51` for the dated verification and remaining repository-level controls.

## Scorecard triage (2026-11-30)

| Finding | Disposition |
| --- | --- |
| [BinaryArtifactsID #19](https://github.com/hapheus/sudoku-shift/security/code-scanning/19) | Retain the Gradle wrapper bootstrap JAR. Its SHA-256 is `7d3a4ac4de1c32b59bc6a4eb8ecb8e612ccd0cf1ae1e99f66902da64df296172`. The required quality check runs Gradle wrapper validation. |
| [CIIBestPracticesID #12](https://github.com/hapheus/sudoku-shift/security/code-scanning/12) | The project has no OpenSSF Best Practices badge. Obtaining one requires a separate project assessment and application. |
| [MaintainedID #11](https://github.com/hapheus/sudoku-shift/security/code-scanning/11) | The scanner attributes this result to the repository being under 90 days old. It was created on 2026-11-13. Reassess after the repository reaches the scanner's age threshold. |
| [FuzzingID #4](https://github.com/hapheus/sudoku-shift/security/code-scanning/4) | The project has deterministic protocol and domain regression tests. A maintained continuous fuzzing integration remains an open decision. |
| [BranchProtectionID #2](https://github.com/hapheus/sudoku-shift/security/code-scanning/2) | The active `main` ruleset requires two approvals, code-owner review and required checks. The current scan reports a missing file, but `.github/CODEOWNERS` exists, its three owners have write access, and GitHub reports zero parsing errors on `main`. Treat the missing-file finding as a scanner discrepancy. |
