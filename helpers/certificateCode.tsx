import { randomInt } from "crypto";
import { CERT_CODE_ALPHABET } from "./courseRules";

// Backend only. e.g. JA-7K3M-QX9P-2WHD (hard to guess, easy to read out over the phone)
export const newCertificateCode = (): string => {
  const part = () =>
    Array.from({ length: 4 }, () => CERT_CODE_ALPHABET[randomInt(CERT_CODE_ALPHABET.length)]).join("");
  return `JA-${part()}-${part()}-${part()}`;
};