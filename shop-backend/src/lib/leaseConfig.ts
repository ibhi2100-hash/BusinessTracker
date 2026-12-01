// Generate once using a secure local script.
import {
  generateKeyPairSync,
} from "node:crypto";

import {
  writeFileSync,
} from "node:fs";

const { privateKey, publicKey } = generateKeyPairSync("ed25519", {
  privateKeyEncoding: {
    type: "pkcs8",
    format: "pem",
  },
  publicKeyEncoding: {
    type: "spki",
    format: "pem",
  },
});

writeFileSync("./billing-lease-private.pem", privateKey);
writeFileSync("./billing-lease-public.pem", publicKey);

console.log("Billing lease keys generated.");