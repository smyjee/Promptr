import { describe, expect, it } from "vitest";
import { base62, crc32, githubChecksumOk, ibanOk, ibanWithCheck, luhn, withLuhnDigit } from "./checksums";
import { b64decode, cardBrand, ipv4IsNonPublic, jwtHeaderOk, ninoOk, parseIpv4, parseIpv6, shannon, ssnOk } from "./structure";
import { githubToken } from "../examples";

describe("luhn", () => {
  it("accepts known test numbers", () => {
    expect(luhn("4242424242424242")).toBe(true);
    expect(luhn("5555555555554444")).toBe(true);
    expect(luhn("378282246310005")).toBe(true);
  });
  it("rejects one-digit changes and non-digits", () => {
    expect(luhn("4242424242424241")).toBe(false);
    expect(luhn("42424242424242a2")).toBe(false);
    expect(luhn("")).toBe(false);
  });
  it("withLuhnDigit always produces a valid number", () => {
    for (const p of ["400000000000000", "51051051051051", "3782822463100"]) expect(luhn(withLuhnDigit(p))).toBe(true);
  });
});

describe("crc32 / GitHub checksum", () => {
  it("matches the IEEE reference value", () => {
    expect(crc32("123456789")).toBe(0xcbf43926);
  });
  it("base62 pads to width", () => {
    expect(base62(0, 6)).toBe("000000");
    expect(base62(61, 2)).toBe("0z");
  });
  it("validates generated tokens and rejects tampered ones", () => {
    const t = githubToken("p", 5);
    expect(githubChecksumOk(t)).toBe(true);
    const tampered = t.slice(0, 10) + (t[10] === "A" ? "B" : "A") + t.slice(11);
    expect(githubChecksumOk(tampered)).toBe(false);
    expect(githubChecksumOk(githubToken("p", 5, false))).toBe(false);
  });
});

describe("IBAN", () => {
  it("accepts the documented GB example and built values", () => {
    expect(ibanOk("GB82WEST12345698765432")).toBe(true);
    expect(ibanOk("GB82 WEST 1234 5698 7654 32")).toBe(true);
    expect(ibanOk(ibanWithCheck("DE", "370400440532013000"))).toBe(true);
  });
  it("rejects bad check digits, wrong length and unknown countries", () => {
    expect(ibanOk("GB82WEST12345698765431")).toBe(false);
    expect(ibanOk("GB82WEST1234569876543")).toBe(false);
    expect(ibanOk("ZZ82WEST12345698765432")).toBe(false);
  });
});

describe("SSN", () => {
  it.each(["000123456", "666123456", "900123456", "123004567", "123450000", "078051120"])("rejects %s", (s) => {
    expect(ssnOk(s)).toBe(false);
  });
  it("accepts a valid-range number", () => expect(ssnOk("123456788")).toBe(true));
});

describe("NINO", () => {
  it("accepts valid format", () => expect(ninoOk("AB 12 34 56 C")).toBe(true));
  it.each(["QQ123456C", "BG123456A", "GB123456A", "DA123456A", "AO123456A", "AB123456E", "AB12345C"])("rejects %s", (s) => {
    expect(ninoOk(s)).toBe(false);
  });
});

describe("structure", () => {
  it("decodes base64url and rejects junk", () => {
    expect(b64decode("aGVsbG8")).toBe("hello");
    expect(b64decode("a$b")).toBeNull();
  });
  it("JWT header needs JSON with alg", () => {
    const enc = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, "");
    expect(jwtHeaderOk(enc({ alg: "HS256" }))).toBe(true);
    expect(jwtHeaderOk(enc({ typ: "JWT" }))).toBe(false);
    expect(jwtHeaderOk("eyJub3Rqc29u")).toBe(false);
  });
  it("entropy is 0 for repeated chars and high for random", () => {
    expect(shannon("aaaaaaaa")).toBe(0);
    expect(shannon("abcdefgh")).toBe(3);
  });
  it("IPv4 parsing and ranges", () => {
    expect(parseIpv4("256.1.1.1")).toBeNull();
    expect(parseIpv4("01.1.1.1")).toBeNull();
    expect(ipv4IsNonPublic(parseIpv4("10.1.2.3")!)).toBe(true);
    expect(ipv4IsNonPublic(parseIpv4("172.20.0.1")!)).toBe(true);
    expect(ipv4IsNonPublic(parseIpv4("8.8.8.8")!)).toBe(false);
  });
  it("IPv6 parsing", () => {
    expect(parseIpv6("2001:db8::1")).toBe("2001:db8::1");
    expect(parseIpv6("12:30:45")).toBeNull();
  });
  it("card brands", () => {
    expect(cardBrand("4242424242424242")).toBe("Visa");
    expect(cardBrand("5555555555554444")).toBe("Mastercard");
    expect(cardBrand("378282246310005")).toBe("American Express");
    expect(cardBrand("9999999999999999")).toBeNull();
  });
});
