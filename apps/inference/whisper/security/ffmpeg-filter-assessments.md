# FFmpeg 9.1 filter assessments

FFmpeg 9.1 has unfixed heap out-of-bounds writes in ten libavfilter filters
(published 2026-12-13; no fixed release yet). The local Whisper gateway image builds FFmpeg 9.1
from the checksum-pinned source with

```
--disable-filter=adrawgraph,dctdnoiz,drawgraph,headphone,removelogo,showfreqs,showvolume,stereo3d,v360,waveform
```

so these filters are not compiled into the shipped `ffmpeg` and `ffprobe`.
The image only uses `aresample` and `dynaudnorm` in its fixed filter graphs.

The build additionally uses an allowlist, so a filter that gets its own CVE later is not
compiled in unless the gateway needs it:

```
--disable-filters --enable-filter=abuffer,abuffersink,aformat,anull,aresample,buffer,buffersink,color,dynaudnorm,format,null,scale,sine,testsrc
```

This leaves 22 of FFmpeg's roughly 445 filters (the 14 above plus `alphamerge`, `atrim`, `crop`,
`hflip`, `rotate`, `transpose`, `trim` and `vflip`, which FFmpeg's configure enables as their
dependencies). `sine`, `color` and `testsrc` exist only so `verify_ffmpeg.py` can create test media.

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

- The image build (`apps/inference/whisper/Dockerfile`) fails if any of these filters' object files exists,
  or if a listed source file is missing (a renamed filter cannot pass silently).
- `verify_ffmpeg.py` runs in the final image and fails unless the build configuration
  carries the flags (the disabled list and the allowlist), `ffmpeg -filters` lists none of
  these filters and nothing outside the allowlist, and the filters the pipeline needs are
  still present.
- `ffmpeg-filters.openvex.json` marks only these CVEs as `not_affected`
  (`vulnerable_code_not_present`) for `pkg:generic/ffmpeg@9.1`. Other versions,
  filters and findings remain blocking. `cpu-grype.json` expires the assessment on
  2027-01-19T14:00Z (kept short of 2027-03-16 for the temporary SQLite FTS5 assessment, #2182) so it is revisited; upgrade FFmpeg and remove it once a fixed
  release exists.
- The prebuilt Lambda worker binary keeps these filters and is not covered.

Original scan evidence: CI run `49767349304`, job `153317141450`
(`On-prem Validation / Lifecycle rehearsal`).
