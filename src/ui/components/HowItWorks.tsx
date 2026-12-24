export function HowItWorks() {
  return (
    <details className="panel details">
      <summary>
        <h2 className="details-title">How it works</h2>
      </summary>
      <div className="prose">
        <h3>Everything runs in your browser</h3>
        <p>
          Promptr is a static page. Detection runs in a Web Worker on your device; there is no server-side processing, no AI
          or LLM call, no analytics, no cookies, no logging and no storage of what you paste. The page's Content-Security-Policy only allows it to
          talk to its own origin, so it couldn't send your text elsewhere even by mistake. The restore map (which placeholder
          stands for which value) lives in this tab's memory and is erased on Clear all, on tab close, and after the
          inactivity timeout you choose.
        </p>
        <h3>How things are detected</h3>
        <ul>
          <li>
            <strong>Known key formats</strong>: provider prefixes and exact lengths (AWS, Google, Azure, OpenAI, Anthropic,
            Hugging Face, GitHub, GitLab, npm, PyPI, Slack, Stripe, Twilio, SendGrid, Discord). GitHub and npm tokens are
            also checked against their built-in CRC32 checksum.
          </li>
          <li>
            <strong>Structure</strong>: JWTs must decode to a JSON header with <code>alg</code>; PEM private keys need a
            matching BEGIN/END pair; passwords inside <code>scheme://user:pass@host</code> URLs.
          </li>
          <li>
            <strong>Keywords</strong>: values assigned to names like <code>password</code>, <code>api_key</code>,{" "}
            <code>secret</code> or <code>token</code> in .env, JSON, YAML and code (placeholders such as{" "}
            <code>changeme</code> or <code>${"{VAR}"}</code> are ignored).
          </li>
          <li>
            <strong>Entropy</strong>: random-looking strings, flagged only when long enough and near a secret-like keyword
            (otherwise low confidence and hidden by default). UUIDs, git SHAs, lockfile hashes, CSS colours and base64 images
            are skipped.
          </li>
          <li>
            <strong>Validators for personal data</strong>: Luhn checksum and card ranges for cards, country length and
            mod-97 for IBANs, libphonenumber for phone numbers, official range rules for US SSNs and UK National Insurance
            numbers, octet/parser checks for IP addresses.
          </li>
          <li>
            <strong>Your own terms</strong>: company names, codenames, customer names or hostnames you add in Settings.
          </li>
        </ul>
        <h3>Limitations</h3>
        <ul>
          <li>It's a best-effort helper, not a guarantee. Always read the output before pasting.</li>
          <li>Names and street addresses can't be detected reliably; the experimental detectors catch only obvious cases.</li>
          <li>New or unusual key formats, secrets split across lines, or encoded/compressed secrets may be missed.</li>
          <li>Browser extensions you've installed can read any page, including this one. Promptr can't stop that.</li>
          <li>If a secret has already been shared anywhere, redacting it now doesn't help: rotate it.</li>
        </ul>
        <h3>Credits</h3>
        <p>
          Several secret patterns are adapted from{" "}
          <a href="https://github.com/gitleaks/gitleaks" rel="noreferrer noopener" target="_blank">
            gitleaks
          </a>{" "}
          (MIT) and{" "}
          <a href="https://github.com/secretlint/secretlint" rel="noreferrer noopener" target="_blank">
            secretlint
          </a>{" "}
          (MIT), rewritten to be safe from regex backtracking. Entropy and keyword ideas come from Yelp's{" "}
          <a href="https://github.com/Yelp/detect-secrets" rel="noreferrer noopener" target="_blank">
            detect-secrets
          </a>{" "}
          (Apache-2.0) and PII validator ideas from Microsoft{" "}
          <a href="https://github.com/microsoft/presidio" rel="noreferrer noopener" target="_blank">
            Presidio
          </a>{" "}
          (MIT). Phone numbers use{" "}
          <a href="https://gitlab.com/catamphetamine/libphonenumber-js" rel="noreferrer noopener" target="_blank">
            libphonenumber-js
          </a>{" "}
          (MIT). Full notices are in the repository.
        </p>
      </div>
    </details>
  );
}
