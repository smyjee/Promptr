/**
 * Masking keeps the shape but hides most of the value. Masked values are
 * one-way: they can't be restored. For secrets, nothing of the secret part is
 * kept (only a known public prefix such as "ghp_"), and the length is fixed so
 * it leaks nothing.
 */
import type { Finding } from "../detect/types";

const STAR = "*";

function keepLast(v: string, keep: number, cls: RegExp): string {
  let seen = 0;
  const total = (v.match(new RegExp(cls.source, "g")) ?? []).length;
  return v.replace(new RegExp(cls.source, "g"), (c) => (++seen > total - keep ? c : STAR));
}

const PREFIX =
  /^(?:github_pat_|sk-ant-[a-z]{2,6}\d{2}-|sk-(?:proj|svcacct|admin)-|(?:sk|rk)_(?:live|test|prod)_|whsec_|xox[a-z]-|xapp-|gh[pousr]_|gl[a-z]{1,5}-|npm_|pypi-|hf_|api_org_|AKIA|ASIA|AIza|SG\.|SK|eyJ)/;

export function mask(f: Finding): string {
  const v = f.value;
  switch (f.type) {
    case "email": {
      const at = v.indexOf("@");
      const local = v.slice(0, at);
      const domain = v.slice(at + 1);
      const dot = domain.lastIndexOf(".");
      return `${local[0]}***@${domain[0]}***${domain.slice(dot)}`;
    }
    case "payment-card":
      return keepLast(v, 4, /\d/);
    case "phone":
      return keepLast(v, 2, /\d/);
    case "us-ssn":
      return keepLast(v, 4, /\d/);
    case "iban":
      return v.slice(0, 2) + keepLast(v.slice(2), 4, /[A-Za-z0-9]/);
    case "uk-nino":
      return v.slice(0, 2) + v.slice(2).replace(/\d/g, STAR);
    case "ipv4":
      return v.split(".")[0] + ".*.*.*";
    case "ipv6":
      return v.split(":")[0] + ":****:****";
    case "mac-address":
      return v.slice(0, 8) + v.slice(8).replace(/[0-9A-Fa-f]/g, STAR);
    case "private-key": {
      const lines = v.split("\n");
      const first = lines[0];
      const last = lines.length > 1 && lines[lines.length - 1].startsWith("-----END") ? lines[lines.length - 1] : "";
      return [first, "****", last].filter(Boolean).join("\n");
    }
    case "custom-term":
    case "person-name":
      return v[0] + "***";
    case "date-of-birth":
      return v.replace(/\d/g, STAR);
    case "street-address":
      return "*** " + (v.split(" ").pop() ?? "");
    default: {
      if (f.category === "secret") {
        const p = PREFIX.exec(v)?.[0] ?? "";
        return p + "********";
      }
      return v[0] + "***";
    }
  }
}
