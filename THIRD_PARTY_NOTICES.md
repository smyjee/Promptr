# Third-party notices

Promptr includes or adapts the following third-party work. Their licenses apply to those parts only; no license is granted for Promptr's own code.

## Bundled into the app

| Component | License | Copyright | Use |
|---|---|---|---|
| [React / React DOM](https://github.com/facebook/react) | MIT | Meta Platforms, Inc. and affiliates | UI |
| [libphonenumber-js](https://gitlab.com/catamphetamine/libphonenumber-js) | MIT | (c) 2016 @catamphetamine | Phone number detection and validation (worker only, "min" metadata) |
| [Inter](https://github.com/rsms/inter) via Fontsource | SIL OFL 1.1 | 2016 The Inter Project Authors | UI font, self-hosted |
| [JetBrains Mono](https://github.com/JetBrains/JetBrainsMono) via Fontsource | SIL OFL 1.1 | 2020 The JetBrains Mono Project Authors | Monospace font, self-hosted |

The full license texts ship in each package under `node_modules/` and the OFL fonts' licenses are reproduced in their Fontsource packages.

## Detection rules: patterns adapted (rewritten for linear-time safety)

| Project | License | Copyright | What was used |
|---|---|---|---|
| [gitleaks](https://github.com/gitleaks/gitleaks) | MIT | (c) 2019 Zachary Rice | Token prefixes, lengths and character sets for provider rules. Each adapted rule names its gitleaks rule id in its `source` field (see `docs/DETECTORS.md`). Patterns were rewritten with bounded quantifiers and pass Promptr's ReDoS lint. |
| [secretlint](https://github.com/secretlint/secretlint) | MIT | (c) 2019 azu | Cross-checked provider token formats. |

```
MIT License — gitleaks
Copyright (c) 2019 Zachary Rice

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

The secretlint MIT license text is identical apart from its copyright line, `Copyright (c) 2019 azu`.

## Ideas only (no code or patterns copied)

| Project | License | What informed Promptr |
|---|---|---|
| [Yelp detect-secrets](https://github.com/Yelp/detect-secrets) | Apache-2.0 | Entropy thresholds for base64/hex strings and the idea of a keyword detector. |
| [Microsoft Presidio](https://github.com/microsoft/presidio) | MIT | Validator-plus-context approach for PII (checksum, then nearby keywords raise confidence). |
| GitHub's published token format | — | CRC32/base62 checksum in GitHub and npm tokens, used to tell real-shaped tokens from look-alikes. |

## Deliberately not used

[TruffleHog](https://github.com/trufflesecurity/trufflehog) is AGPL-3.0. No code, patterns or detectors were taken from it.
