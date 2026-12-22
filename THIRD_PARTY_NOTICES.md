# Third-party notices

Components bundled or referenced by this repository. License cells stay "TODO: verify" until checked against upstream or an SBOM. This list is not complete: a dependency scan of Dockerfiles, `charts/` and package manifests is still to be done. Not legal advice.

| Component | Usage | License | Source |
| --- | --- | --- | --- |
| whisper.cpp | Git submodule (`whisper.cpp/`) | TODO: verify against `whisper.cpp/LICENSE` | https://github.com/ggml-org/whisper.cpp |
| FFmpeg | Media processing referenced in `docs/guides/on-premises-releases.md` | TODO: verify (build and configuration used in the images) | TODO |
| PostgreSQL / pgvector | Database for local and on-prem setups | TODO: verify | TODO |
| Noto Sans JP / Noto Sans Mono | Web fonts served from the same origin (`apps/web/public/fonts/`); files are the woff2 slices Google Fonts serves (v57 / v37) | SIL Open Font License 1.1 (checked against `google/fonts` `ofl/notosansjp/OFL.txt` and `ofl/notosansmono/OFL.txt`; copies in `apps/web/public/fonts/`) | https://github.com/google/fonts |
| Python wheels and npm packages | Runtime dependencies | TODO: verify with a scripted license scan | package manifests |
