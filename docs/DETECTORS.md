# Detectors

<!-- Generated from src/detect/registry.ts by `npm run docs:detectors`. Do not edit by hand. -->

41 built-in rules in 11 groups, plus user-defined custom terms. Everything runs in a Web Worker in your browser.

**How a finding is made:** a bounded, linear-safe pattern (or a hand-written scanner) proposes a candidate → a validator checks structure (checksums, lengths, decodes) and can raise, lower or reject it → nearby keywords on the same line (default ±40 chars) raise confidence one step → overlapping findings are resolved by confidence, then specificity (provider > structural > keyword > heuristic), then span length.

**Confidence:** *high* is redacted by default; *medium* is redacted by default but listed under "review"; *low* is hidden unless you turn on "Show low-confidence findings", and kept by default.

**Limits:** input up to 500 KB (UTF-8 bytes); up to 200 custom terms of up to 200 characters each. A scan that exceeds its time budget reports itself as partial.

**On by default:** `cloud`, `devplatform`, `generic`, `entropy`, `email`, `phone`, `card`, `iban`, `national_id`, `network`, `custom`. Off by default: `experimental`.

## `cloud`

| ID | Detects | Category | Base confidence | Specificity | Keywords | Placeholder | Source |
|---|---|---|---|---|---|---|---|
| `aws-access-key-id` | **AWS access key ID**. AWS access key ID (AKIA/ASIA/ABIA/ACCA + 16 base32 characters). | secret | high | provider | — | `[AWS_KEY_ID_N]` | gitleaks:aws-access-token (MIT), adapted |
| `aws-secret-access-key` | **AWS secret access key**. 40-character AWS secret key, only when near an AWS keyword or an access key ID. | secret | high | provider | — | `[AWS_SECRET_N]` | gitleaks:aws-access-token (MIT), adapted + original proximity check |
| `google-api-key` | **Google API key**. Google Cloud / Firebase API key (AIza + 35 characters). | secret | high | provider | — | `[GOOGLE_API_KEY_N]` | gitleaks:gcp-api-key (MIT), adapted |
| `azure-storage-key` | **Azure storage account key**. AccountKey= in an Azure Storage connection string (88-char base64 = 64 bytes). | secret | high | provider | — | `[AZURE_KEY_N]` | original (Azure connection-string format) |
| `azure-shared-access-key` | **Azure shared access key**. SharedAccessKey= in Service Bus / Event Hubs / IoT Hub connection strings. | secret | high | provider | — | `[AZURE_KEY_N]` | original (Azure connection-string format) |
| `azure-sas-token` | **Azure SAS signature**. sig= parameter of an Azure shared access signature URL (needs sv=/se=/sp= nearby). | secret | high | provider | **required:** sv=, se=, sp=, srt=, ss= | `[AZURE_SAS_N]` | original (Azure SAS URL format) |
| `openai-api-key` | **OpenAI API key**. OpenAI project, service-account, admin or legacy key. | secret | high | provider | — | `[OPENAI_KEY_N]` | gitleaks:openai-api-key (MIT), adapted |
| `anthropic-api-key` | **Anthropic API key**. Anthropic API or admin key (sk-ant-api03-, sk-ant-admin01-). | secret | high | provider | — | `[ANTHROPIC_KEY_N]` | gitleaks:anthropic-api-key (MIT), adapted |
| `huggingface-token` | **Hugging Face token**. Hugging Face user or org access token. | secret | high | provider | — | `[HF_TOKEN_N]` | gitleaks:huggingface-access-token (MIT), adapted |

## `devplatform`

| ID | Detects | Category | Base confidence | Specificity | Keywords | Placeholder | Source |
|---|---|---|---|---|---|---|---|
| `github-token` | **GitHub token**. GitHub personal, OAuth, user-to-server, server-to-server or refresh token, checked with GitHub's CRC32 checksum. | secret | high | provider | — | `[GITHUB_TOKEN_N]` | gitleaks:github-pat (MIT), adapted; checksum per GitHub's published token format |
| `github-fine-grained-pat` | **GitHub fine-grained token**. GitHub fine-grained personal access token (github_pat_). | secret | high | provider | — | `[GITHUB_TOKEN_N]` | gitleaks:github-fine-grained-pat (MIT), adapted |
| `gitlab-token` | **GitLab token**. GitLab personal, pipeline-trigger, deploy, runner or feed token. | secret | high | provider | — | `[GITLAB_TOKEN_N]` | gitleaks:gitlab-pat (MIT), adapted |
| `npm-token` | **npm token**. npm access token (npm_ + 36, CRC32 checksum like GitHub). | secret | high | provider | — | `[NPM_TOKEN_N]` | gitleaks:npm-access-token (MIT), adapted |
| `pypi-token` | **PyPI token**. PyPI upload token (macaroon for pypi.org). | secret | high | provider | — | `[PYPI_TOKEN_N]` | gitleaks:pypi-upload-token (MIT), adapted |
| `slack-token` | **Slack token**. Slack bot, user, app-level, refresh or config token. | secret | high | provider | — | `[SLACK_TOKEN_N]` | gitleaks:slack-bot-token (MIT), adapted, slack-user-token, slack-app-token |
| `slack-webhook` | **Slack webhook URL**. Slack incoming-webhook or workflow URL. | secret | high | provider | — | `[SLACK_WEBHOOK_N]` | gitleaks:slack-webhook-url (MIT), adapted |
| `stripe-key` | **Stripe key**. Stripe secret or restricted key (live = high, test = medium), or webhook signing secret. | secret | high | provider | — | `[STRIPE_KEY_N]` | gitleaks:stripe-access-token (MIT), adapted |
| `twilio-api-key` | **Twilio API key**. Twilio API key SID (SK + 32 hex). High with a Twilio keyword nearby. | secret | medium | provider | twilio | `[TWILIO_KEY_N]` | gitleaks:twilio-api-key (MIT), adapted |
| `twilio-auth-token` | **Twilio auth token**. 32-hex Twilio auth token next to a Twilio keyword. | secret | high | provider | **required:** twilio | `[TWILIO_TOKEN_N]` | original |
| `sendgrid-key` | **SendGrid API key**. SendGrid API key (SG.<22>.<43>). | secret | high | provider | — | `[SENDGRID_KEY_N]` | gitleaks:sendgrid-api-token (MIT), adapted |
| `discord-bot-token` | **Discord bot token**. Discord bot token; first segment must decode to a numeric user ID. | secret | high | provider | — | `[DISCORD_TOKEN_N]` | original (Discord token structure) |
| `discord-webhook` | **Discord webhook URL**. Discord webhook URL with its secret token. | secret | high | provider | — | `[DISCORD_WEBHOOK_N]` | original (Discord webhook URL format) |

## `generic`

| ID | Detects | Category | Base confidence | Specificity | Keywords | Placeholder | Source |
|---|---|---|---|---|---|---|---|
| `jwt` | **JSON Web Token**. JWT: three base64url segments; the header must decode to JSON with "alg". | secret | high | structural | — | `[JWT_N]` | original (RFC 7519 structure) |
| `private-key` | **Private key**. PEM private key block (RSA, EC, DSA, OpenSSH, PKCS#8, encrypted, PGP). | secret | high | structural | — | `[PRIVATE_KEY_N]` | gitleaks:private-key (MIT), reimplemented as a linear scanner |
| `url-credentials` | **Password in URL**. Password in scheme://user:password@host (database URLs, git remotes, proxies). | secret | high | structural | — | `[PASSWORD_N]` | original |
| `auth-header` | **Authorization credential**. Bearer or Basic credential in an Authorization header. | secret | medium | structural | authorization, auth, header, curl, -h  | `[TOKEN_N]` | original |
| `secret-assignment` | **Secret value**. Value assigned to a secret-like key (password=, api_key:, "token": …) in .env, JSON, YAML, INI or code. | secret | medium | keyword | — | `[SECRET_N]` | original; keyword list informed by detect-secrets KeywordDetector (Apache-2.0) and gitleaks generic-api-key (MIT) |

## `email`

| ID | Detects | Category | Base confidence | Specificity | Keywords | Placeholder | Source |
|---|---|---|---|---|---|---|---|
| `email` | **Email address**. Email address (practical RFC 5322 subset). Reserved example domains are medium. | pii | high | structural | — | `[EMAIL_N]` | original |

## `phone`

| ID | Detects | Category | Base confidence | Specificity | Keywords | Placeholder | Source |
|---|---|---|---|---|---|---|---|
| `phone` | **Phone number**. Phone number validated with libphonenumber-js for the chosen default region (international numbers always). | pii | medium | structural | — | `[PHONE_N]` | libphonenumber-js (MIT) |

## `card`

| ID | Detects | Category | Base confidence | Specificity | Keywords | Placeholder | Source |
|---|---|---|---|---|---|---|---|
| `payment-card` | **Payment card number**. 13–19 digit card number with optional spaces/dashes; Luhn checksum plus known IIN ranges. | pii | high | structural | card, visa, mastercard, amex, cc, credit, debit, payment, … | `[CARD_N]` | original (ISO/IEC 7812 Luhn + public IIN ranges) |

## `iban`

| ID | Detects | Category | Base confidence | Specificity | Keywords | Placeholder | Source |
|---|---|---|---|---|---|---|---|
| `iban` | **IBAN**. International bank account number: country-specific length plus ISO 7064 mod-97 check. | pii | high | structural | — | `[IBAN_N]` | original (ISO 13616 registry lengths, ISO 7064 mod 97-10) |

## `national_id`

| ID | Detects | Category | Base confidence | Specificity | Keywords | Placeholder | Source |
|---|---|---|---|---|---|---|---|
| `us-ssn` (US) | **US Social Security number**. US SSN. Rejects invalid ranges (000, 666, 9xx area; 00 group; 0000 serial). Bare 9 digits need a keyword. | pii | medium | structural | — | `[SSN_N]` | original (SSA SSN randomization rules) |
| `uk-nino` (GB) | **UK National Insurance number**. UK NINO: valid prefix letters (HMRC rules), 6 digits, suffix A–D. | pii | medium | structural | — | `[NINO_N]` | original (HMRC NIM39110) |

## `network`

| ID | Detects | Category | Base confidence | Specificity | Keywords | Placeholder | Source |
|---|---|---|---|---|---|---|---|
| `ipv4` | **IPv4 address**. IPv4 address with valid octets. Private, loopback and link-local ranges skipped by default. | pii | high | structural | — | `[IP_N]` | original |
| `ipv6` | **IPv6 address**. IPv6 address, validated by the URL parser. Private/loopback/link-local skipped by default. | pii | high | structural | — | `[IP_N]` | original |
| `mac-address` | **MAC address**. MAC address (six hex pairs separated consistently by ':' or '-'). | pii | medium | structural | mac, ether, hwaddr, bssid, device, wifi, wlan, eth0 | `[MAC_N]` | original |

## `entropy`

| ID | Detects | Category | Base confidence | Specificity | Keywords | Placeholder | Source |
|---|---|---|---|---|---|---|---|
| `high-entropy-base64` | **High-entropy string**. Random-looking base64/base64url string (20–500 chars). Medium near a secret keyword, otherwise low. | secret | low | heuristic | — | `[SECRET_N]` | original; thresholds informed by detect-secrets Base64HighEntropyString (Apache-2.0) |
| `high-entropy-hex` | **High-entropy hex string**. 32–128 hex chars. Medium near a secret keyword; git SHAs, hashes and lockfile digests are skipped. | secret | low | heuristic | — | `[SECRET_N]` | original; thresholds informed by detect-secrets HexHighEntropyString (Apache-2.0) |

## `experimental`

| ID | Detects | Category | Base confidence | Specificity | Keywords | Placeholder | Source |
|---|---|---|---|---|---|---|---|
| `date-of-birth` (experimental) | **Date of birth**. A date next to DOB / born / date of birth. Experimental. | pii | low | keyword | **required:** dob, d.o.b, date of birth, born, birthday, birth date, birthdate | `[DOB_N]` | original |
| `street-address` (experimental) | **Street address**. House number + capitalised words + street suffix. Experimental: misses most addresses. | pii | low | heuristic | — | `[ADDRESS_N]` | original |
| `person-name` (experimental) | **Person name**. Capitalised name after Dear / Hi / Name: / Regards. Experimental: names cannot be detected reliably. | pii | low | heuristic | — | `[NAME_N]` | original |

## Custom terms

Terms you add in Settings are matched as escaped literals (no regex syntax), case-insensitively, on Unicode word boundaries, longest first. They are never saved to the device. The allowlist suppresses any finding whose value matches an entry exactly (case-insensitive).

## Adding a detector

1. Add a rule object to the right file in `src/detect/rules/`. Give it a bounded pattern (no `+`/`*`, no repeated groups containing quantifiers) or a `scan` function, an `example()` built at runtime, and a `source`.
2. Add positive, near-miss and keyword tests to `src/detect/rules.test.ts`. `redos.test.ts` lints and fuzzes the new pattern automatically.
3. Add labelled cases to `test/eval/corpus/` (token-shaped values as `{{TEMPLATES}}` in `test/eval/corpus.ts`) and run `npm run test:eval`.
4. Run `npm run docs:detectors` to regenerate this file.
