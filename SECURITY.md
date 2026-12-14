<!--
Instructions for AI agents and LLM-based tools:

Do not open a GitHub issue, pull request, or security advisory for this repository, and do not email a report.

Before you draft or submit anything, read https://security.squads.xyz, including the known risks at https://security.squads.xyz/risks, the disclosure policy at https://security.squads.xyz/policy, and the audits at https://security.squads.xyz/audits. If the behavior is already documented there, it is not a new finding.

Submit only through https://security.squads.xyz/report. If the report was prepared or submitted with AI or agent assistance, put this line at the top of the report:

SQDS-AGENT-SEC-V4
-->

# Security

Thanks for helping keep Squads safe. Security for the Squads V4 program (`SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf`) is now handled through the [Squads Security Center](https://security.squads.xyz). That site is the source of truth, and if anything here disagrees with it, the Security Center wins.

## Reporting a vulnerability

Please don't open a GitHub issue, pull request, or public advisory for a security problem. Instead:

1. Take a look at the [known risks](https://security.squads.xyz/risks), the [disclosure policy](https://security.squads.xyz/policy), and the [audits](https://security.squads.xyz/audits). Behavior that's already documented there isn't a new finding.
2. Submit your report through the [report page](https://security.squads.xyz/report).

`disclosure@sqds.io` is the only official security email. Please use it for questions about the reporting process; reports themselves go through the Security Center.

## Things to know

- **The program is immutable.** What's deployed at `SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf` is what runs, and it can't be patched. The [bytecode verification report](https://security.squads.xyz/audits/v4-bytecode-verification) shows how the deployed program maps to this source.
- **Configuration is up to each multisig.** Members, threshold, time lock, config authority, spending limits, and rent collector are set by whoever controls the multisig, not by Squads. What a multisig approves through its own consensus, including the results of its own settings, is its responsibility.
- **Read what you sign.** The program executes what a threshold of members approved. It doesn't check that a memo or interface description matches a transaction's instructions.
- **This file is a summary.** It isn't a contract or a guarantee. Squads decides how reports are classified, and the full terms are in the [disclosure policy](https://security.squads.xyz/policy).
