# Android vitals

Play Console → **Quality → Android vitals** reports crash and ANR rates from real devices. Google uses these rates for Play ranking and visibility. See #116.

## Status

Doc Keeper ships as a signed APK on GitHub Releases (`scripts/release-android.sh`). It is not yet on a Google Play track (see `prod-checklist.md`, section 1). Vitals only collects data from installs that come through Play, so there is **no baseline yet**. Fill in the baseline table after the first Play release has been live for 28 days.

## Bad-behaviour thresholds (set by Google)

| Metric | Overall | Any single phone model |
| --- | --- | --- |
| User-perceived crash rate | 1.09% | 8% |
| User-perceived ANR rate | 0.47% | 8% |

Exceeding the overall threshold can reduce the app's visibility on Play. Exceeding a per-model threshold can add a warning on that model's store listing. Check the current values in Play Console's vitals overview, because Google can change them.

## Baseline

Record these values 28 days after the first Play production release.

| Date | Version | Crash rate | ANR rate | Worst model (rate) | Notes |
| --- | --- | --- | --- | --- | --- |
| _(none yet: not on Play)_ | | | | | |

## Alerts

In Play Console → **Quality → Android vitals → Overview**, open settings and turn on email alerts for crash rate and ANR rate. Use the overall thresholds above, or lower values set just above the baseline once there is one. Make sure the account owner's notification preferences include **Android vitals**.

## After every release

These checks are part of the release routine. Do them after `scripts/release-android.sh` and Play rollout.

1. 24–48 hours after the rollout reaches users, open Android vitals, filter to the new version code, and compare its crash and ANR rates with the previous version and the baseline.
2. If either rate is above the overall threshold or clearly worse than the previous version, halt the staged rollout. Open the top clusters under **Crashes and ANRs** and file an issue with the stack trace. Don't include document content or personal data from the report.
3. Check the per-model table for any model above 8%.
4. Note the rates in the release's worklog entry.
