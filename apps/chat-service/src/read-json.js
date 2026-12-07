import { readFileSync } from "node:fs";

export function readBundledJson(name) {
  const candidates = [
    new URL(`../../../contracts/${name}`, import.meta.url),
    new URL(`./${name}`, import.meta.url),
  ];
  for (const url of candidates) {
    try {
      return JSON.parse(readFileSync(url, "utf8"));
    } catch (error) {
      if (error && error.code === "ENOENT") continue;
      throw error;
    }
  }
  throw new Error(`Missing ${name}`);
}
