/** One file to scan: its name, and its text when it is a text file. */
export interface ScanFile {
  readonly name: string;
  readonly text?: string;
  /** Every byte of the file, one character each: a secret is looked for in pictures too. */
  readonly bytes?: string;
}

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/;
const USERS = /\/Users\//;
const IPV4 = /(?<![\d.])(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?!\.?\d)/g;

/** Whether an address is private or link-local: 10/8, 172.16/12, 192.168/16, 169.254/16. */
export function isPrivateIPv4(octets: readonly number[]): boolean {
  const [a = 0, b = 0] = octets;
  return (
    a === 10 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254)
  );
}

/** What kinds of personal data `text` holds: an email, a `/Users/` path, a private IPv4. */
export function findings(text: string): string[] {
  const found: string[] = [];
  if (EMAIL.test(text)) found.push('an email address');
  if (USERS.test(text)) found.push('a /Users/ path');
  for (const match of text.matchAll(IPV4)) {
    const octets = match.slice(1, 5).map(Number);
    if (octets.every((octet) => octet <= 255) && isPrivateIPv4(octets)) {
      found.push('a private IP address');
      break;
    }
  }
  return found;
}

/**
 * What would be uploaded that must not be: one line per file name or text that holds an email,
 * a `/Users/` path or a private IP address (127.0.0.1 is allowed). A line says where, and what
 * kind, never the value itself, so the report does not repeat what it found. With `token`, the
 * run's pairing token, no name, text or byte of a file may hold it.
 */
export function scanFiles(files: readonly ScanFile[], token?: string): string[] {
  const problems: string[] = [];
  files.forEach((file, index) => {
    for (const kind of findings(file.name)) {
      problems.push(`file name #${index + 1} holds ${kind}`);
    }
    if (file.text !== undefined) {
      for (const kind of findings(file.text)) problems.push(`${file.name} holds ${kind}`);
    }
    if (token && [file.name, file.text, file.bytes].some((part) => part?.includes(token))) {
      problems.push(`file #${index + 1} holds the pairing token`);
    }
  });
  return problems;
}
