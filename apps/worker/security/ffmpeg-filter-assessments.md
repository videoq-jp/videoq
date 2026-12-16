# FFmpeg 9.1 filter assessments

FFmpeg 9.1 has unfixed heap out-of-bounds writes in ten libavfilter filters
(published 2026-12-13; no fixed release yet). The on-prem worker image builds FFmpeg 9.1
from the checksum-pinned source with

```
--disable-filter=adrawgraph,dctdnoiz,drawgraph,headphone,removelogo,showfreqs,showvolume,stereo3d,v360,waveform
```

so these filters are not compiled into the shipped `ffmpeg` and `ffprobe`.
The image only uses `select`, `scale`, `settb` and `aresample` in its fixed filter graphs.

| CVE | Filter | Source |
|---|---|---|
| [CVE-2026-151019](https://www.cve.org/CVERecord?id=CVE-2026-151019) | drawgraph, adrawgraph | `libavfilter/f_drawgraph.c` |
| [CVE-2026-151021](https://www.cve.org/CVERecord?id=CVE-2026-151021) | v360 | `libavfilter/vf_v360.c` |
| [CVE-2026-151025](https://www.cve.org/CVERecord?id=CVE-2026-151025) | stereo3d | `libavfilter/vf_stereo3d.c` |
| [CVE-2026-151029](https://www.cve.org/CVERecord?id=CVE-2026-151029) | showfreqs | `libavfilter/avf_showfreqs.c` |
| [CVE-2026-151034](https://www.cve.org/CVERecord?id=CVE-2026-151034) | showvolume | `libavfilter/avf_showvolume.c` |
| [CVE-2026-151035](https://www.cve.org/CVERecord?id=CVE-2026-151035) | removelogo | `libavfilter/vf_removelogo.c` |
| [CVE-2026-151036](https://www.cve.org/CVERecord?id=CVE-2026-151036) | waveform | `libavfilter/vf_waveform.c` |
| [CVE-2026-151040](https://www.cve.org/CVERecord?id=CVE-2026-151040) | headphone | `libavfilter/af_headphone.c` |
| [CVE-2026-151041](https://www.cve.org/CVERecord?id=CVE-2026-151041) | dctdnoiz | `libavfilter/vf_dctdnoiz.c` |
| [CVE-2026-151042](https://www.cve.org/CVERecord?id=CVE-2026-151042) | dctdnoiz | `libavfilter/vf_dctdnoiz.c` |

How the assessment is enforced:

- The image build (`apps/worker/Dockerfile.onprem`) fails if any of these filters' object files exists,
  or if a listed source file is missing (a renamed filter cannot pass silently).
- `verify_ffmpeg.py` runs in the final image and fails unless the build configuration
  carries the flag, `ffmpeg -filters` lists none of these filters, and the
  filters the pipeline needs are still present.
- `ffmpeg-filters.openvex.json` marks only these CVEs as `not_affected`
  (`vulnerable_code_not_present`) for `pkg:generic/ffmpeg@9.1`. Other versions,
  filters and findings remain blocking. `grype.json` expires the assessment on
  2027-03-16 so it is revisited; upgrade FFmpeg and remove it once a fixed
  release exists.
- The prebuilt Lambda worker binary keeps these filters and is not covered by
  this on-prem assessment. See the Lambda section below.

## Lambda worker image

The Lambda image ships the prebuilt FFmpeg 9.1 binary pinned in
`ffmpeg-lambda/pins.json`, which still contains these filters.
`ffmpeg-filters-lambda.openvex.json` marks the same CVEs as `not_affected`
(`vulnerable_code_not_in_execute_path`), referenced from `candidate-grype.json`
and `production-grype.json` with the same 2027-03-16 expiry:

- Every ffmpeg command in `worker_python` uses a filter graph fixed in code
  (`select`, `scale`, `settb`, `aresample`) and takes no filter text from users
  or media.
- Inputs are limited by `-format_whitelist`, so `lavfi` and movie-style inputs
  cannot build a filter graph.
- `tests/test_ffmpeg_runtime_probe.py` fails if worker code names any of these
  filters, so a new command using them cannot keep this assessment silently.

This is weaker than the on-prem build, where the code is absent. Replace the
pinned binary with a fixed release as soon as one exists.

Original scan evidence: CI run `49767349304`, job `153317141450`
(`On-prem Validation / Lifecycle rehearsal`).
