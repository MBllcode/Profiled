# Licenses and third-party notices

Profiled's own code is licensed under [MIT](../../LICENSE). Third-party
components keep their original licenses; the project license does not replace them.

[`components.json`](components.json) records the component versions reviewed for
this release and the original license/notice files copied from their npm or NuGet
packages. Native SDL's notice comes from its matching upstream release tag.
The inventory covers the dependencies in the production JavaScript bundle,
the packaged fonts and the published Windows application. Check the bundle and
the published runtime dependencies when updating this list.

The .NET entries record the license snapshot reviewed for the self-contained
Windows runtime. When updating the SDK/runtime or a dependency, review the
upstream terms, refresh the relevant texts and version, and run `npm test`.
Do not edit the original license texts to substitute Profiled's copyright.

`scripts/generate-notices.mjs` prepares separate documents for Profiled's MIT
license and the notices for distributed components.
It runs before UI builds, development startup and tests. Generated outputs are
ignored by Git:

- Offline license pages bundled inside the EXE, accessible from **About** in
  the title bar through **Application license** and **Component licenses**.
- `artifacts/licenses/THIRD_PARTY_NOTICES.txt`, included in release ZIPs together
  with `LICENSE.txt` and the executable.

Profiles can launch applications selected by the user. These applications are
distributed separately and retain their own terms. Names and logos displayed in
Profiled, including assets retained for compatibility with older profiles,
belong to their respective owners.
