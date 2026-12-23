/**
 * "Try an example" text. Everything here is fake: documented example values
 * (AWS's AKIAIOSFODNN7EXAMPLE, Stripe's 4242 test card, the GB82 WEST example
 * IBAN, 555-01xx and Ofcom drama phone numbers, TEST-NET IPs, example.com)
 * plus token-shaped strings generated at runtime from random bytes.
 */
import { ex } from "../detect/examples";

export const SAMPLE_CUSTOM_TERM = "Project Bluebird";

export function sampleText(): string {
  return [
    "Subject: Help debugging our staging deploy (SAMPLE: every value below is fake)",
    "",
    "Hi! Our deploy for Project Bluebird fails. Context below.",
    "",
    `Contact: ${ex.email()}, phone ${ex.phoneUs()}, UK office ${ex.phoneGb()}.`,
    `Customer card on file: ${ex.card()}; refunds go to IBAN GB82 WEST 1234 5698 7654 32.`,
    `Payroll check: SSN 123-45-6788 (US), NI number AB 12 34 56 C (UK).`,
    "",
    "# .env",
    `AWS_ACCESS_KEY_ID=${ex.awsKeyId()}`,
    `AWS_SECRET_ACCESS_KEY=${ex.awsSecret()}`,
    `OPENAI_API_KEY=${ex.openaiKey()}`,
    `ANTHROPIC_API_KEY=${ex.anthropicKey()}`,
    `GITHUB_TOKEN=${ex.githubPat()}`,
    `STRIPE_SECRET_KEY=${ex.stripeLive()}`,
    `SLACK_WEBHOOK_URL=${ex.slackWebhook()}`,
    `DATABASE_URL=${ex.dbUrl()}`,
    `SESSION_SECRET=${ex.entropyNearKeyword().split(": ")[1]}`,
    "",
    "# log",
    `2026-12-01T10:15:02Z ERROR auth failed for ${ex.ipv4()} (device ${ex.mac()})`,
    `curl -H "Authorization: Bearer ${ex.jwt()}" https://api.example.com/v1/orders`,
    "",
    ex.pem(),
  ].join("\n");
}
