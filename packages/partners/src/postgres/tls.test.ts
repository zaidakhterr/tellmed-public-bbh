import assert from "node:assert/strict";
import { test } from "node:test";
import {
  caText,
  driverHosts,
  pemCertificates,
  planFromEnv,
  type TlsInput,
  type TlsSetting,
  tlsPlan,
} from "./tls.ts";

const remote = "postgresql://app@db.example.test:5432/app";
const local = "postgresql://app@localhost:5432/app";
const caPem = `-----BEGIN CERTIFICATE-----\n${"A".repeat(64)}\n${"B".repeat(10)}==\n-----END CERTIFICATE-----\n`;

const verified: TlsSetting = { rejectUnauthorized: true };

/** Each row: the input, then what postgres.js gets as `ssl`, or how the refusal starts. */
const allowed: [string, TlsInput, TlsSetting][] = [
  ["local, no sslmode: plain", { url: local }, false],
  [
    "127.0.0.1 with sslmode=disable: plain",
    { url: "postgres://a@127.0.0.1/app?sslmode=disable" },
    false,
  ],
  ["::1 is local", { url: "postgres://a@[::1]:5432/app" }, false],
  ["a unix socket is local", { url: "postgres:///app?host=/var/run/postgresql" }, false],
  ["local with sslmode=require keeps it", { url: `${local}?sslmode=require` }, "require"],
  ["local with verify-full verifies", { url: `${local}?sslmode=verify-full` }, verified],
  ["remote, no CA: encrypted, not verified (warned)", { url: remote }, "require"],
  [
    "remote sslmode=require, no CA: encrypted (warned)",
    { url: `${remote}?sslmode=require` },
    "require",
  ],
  [
    "remote verify-ca: the host name is checked too",
    { url: `${remote}?sslmode=verify-ca` },
    verified,
  ],
  ["remote verify-full on Node's roots", { url: `${remote}?sslmode=verify-full` }, verified],
  ["remote with a custom CA", { url: remote, ca: caPem }, { rejectUnauthorized: true, ca: caPem }],
  [
    "sslmode=require can't turn a CA's check off",
    { url: `${remote}?sslmode=require`, ca: caPem },
    { rejectUnauthorized: true, ca: caPem },
  ],
  ["the insecure switch: encrypted, not verified", { url: remote, insecure: "true" }, "require"],
  [
    "the switch with a CA still skips the check",
    { url: remote, ca: caPem, insecure: "true" },
    "require",
  ],
  [
    "the switch allows sslmode=disable",
    { url: `${remote}?sslmode=disable`, insecure: "true" },
    false,
  ],
  // Production: a remote database is always verified.
  ["production, remote, no CA: Node's public roots", { url: remote, production: true }, verified],
  [
    "production, sslmode=require can't turn the check off",
    { url: `${remote}?sslmode=require`, production: true },
    verified,
  ],
  [
    "production, remote with a CA",
    { url: remote, ca: caPem, production: true },
    { rejectUnauthorized: true, ca: caPem },
  ],
  ["production, local stays plain", { url: local, production: true }, false],
  // The hosts postgres.js really connects to decide local or remote.
  [
    "a host parameter naming a remote host makes a localhost URL remote",
    { url: `${local}?host=db.example.test` },
    "require",
  ],
  [
    "in production that remote host is verified",
    { url: `${local}?host=db.example.test`, production: true },
    verified,
  ],
  [
    "a host list with one remote host is remote",
    { url: "postgres://a@localhost,db.example.test/app" },
    "require",
  ],
  [
    "postgres.js takes the last host parameter: a socket first is not enough",
    { url: "postgres:///app?host=/var/run/postgresql&host=db.example.test" },
    "require",
  ],
  ["a remote hostaddr is remote", { url: `${local}?hostaddr=203.0.113.7` }, "require"],
  [
    "no host in the URL: PGHOST decides",
    { url: "postgres:///app", pgHost: "db.example.test" },
    "require",
  ],
  ["no host and no PGHOST: localhost", { url: "postgres:///app" }, false],
  ["a local host parameter on a local URL stays local", { url: `${local}?host=127.0.0.1` }, false],
];

const refused: [string, TlsInput, string][] = [
  [
    "production, the insecure switch",
    { url: remote, insecure: "true", production: true },
    "DATABASE_TLS_INSECURE=true is not accepted in production",
  ],
  [
    "production, the insecure switch with sslmode=disable",
    { url: `${remote}?sslmode=disable`, insecure: "true", production: true },
    "DATABASE_TLS_INSECURE=true is not accepted in production",
  ],
  [
    "remote sslmode=disable",
    { url: `${remote}?sslmode=disable` },
    "DATABASE_URL asks for sslmode=disable",
  ],
  [
    "remote sslmode=prefer",
    { url: `${remote}?sslmode=prefer` },
    "DATABASE_URL asks for sslmode=prefer",
  ],
  [
    "remote sslmode=allow",
    { url: `${remote}?sslmode=allow` },
    "DATABASE_URL asks for sslmode=allow",
  ],
  ["remote ssl=false", { url: `${remote}?ssl=false` }, "DATABASE_URL asks for sslmode=disable"],
  [
    "an unknown sslmode",
    { url: `${remote}?sslmode=maybe` },
    'DATABASE_URL has an unknown sslmode "maybe"',
  ],
  [
    "a switch other than exactly true",
    { url: `${remote}?sslmode=disable`, insecure: "yes" },
    "DATABASE_URL asks for sslmode=disable",
  ],
  ["a URL that does not parse", { url: "not a url at all" }, "DATABASE_URL is not a valid URL"],
  [
    "sslmode=disable on a localhost URL whose host parameter is remote",
    { url: `${local}?host=db.example.test&sslmode=disable` },
    "DATABASE_URL asks for sslmode=disable",
  ],
];

for (const [name, input, ssl] of allowed) {
  test(`allowed: ${name}`, () => {
    const plan = tlsPlan(input);

    assert.ok(plan.ok);
    assert.deepEqual(plan.ssl, ssl);
  });
}

for (const [name, input, start] of refused) {
  test(`refused: ${name}`, () => {
    const plan = tlsPlan(input);

    assert.ok(!plan.ok);
    assert.ok(plan.error.startsWith(start), plan.error);
    assert.ok(
      !plan.error.includes("example.test") && !plan.error.includes("url at all"),
      "the error never repeats the URL",
    );
  });
}

test("an unverified remote plan always comes with a warning; verified and local ones never do", () => {
  for (const input of [{ url: remote }, { url: `${remote}?sslmode=require` }]) {
    const plan = tlsPlan(input);

    assert.ok(plan.ok && plan.warning?.includes("DATABASE_CA_CERT"));
  }

  for (const input of [
    { url: remote, insecure: "true" },
    { url: `${remote}?sslmode=disable`, insecure: "true" },
  ]) {
    const plan = tlsPlan(input);

    assert.ok(plan.ok && plan.warning?.startsWith("DATABASE_TLS_INSECURE=true"));
  }

  for (const input of [
    { url: `${remote}?sslmode=verify-full` },
    { url: local },
    { url: remote, ca: caPem },
  ]) {
    const plan = tlsPlan(input);

    assert.ok(plan.ok && plan.warning === undefined);
  }
});

test("the hosts postgres.js would use, read as it reads them", () => {
  const table: [url: string, pgHost: string | undefined, hosts: string[]][] = [
    [remote, undefined, ["db.example.test"]],
    ["postgres://a@[::1]:5432/app", undefined, ["::1"]],
    ["postgres://a:p@one.test:5432,two.test:5433/app", undefined, ["one.test", "two.test"]],
    [`${remote}?host=other.test`, undefined, ["other.test"]],
    ["postgres:///app?host=/tmp&host=x.test,y.test", undefined, ["x.test", "y.test"]],
    ["postgres:///app", undefined, ["localhost"]],
    ["postgres:///app", "pg.test", ["pg.test"]],
    [`${local}?hostaddr=203.0.113.7`, "pg.test", ["localhost", "203.0.113.7"]],
  ];

  for (const [url, pgHost, hosts] of table) assert.deepEqual(driverHosts(url, pgHost), hosts, url);
});

test("a production plan without a CA names DATABASE_CA_CERT for a database with its own CA", () => {
  const plan = tlsPlan({ url: remote, production: true });

  assert.ok(plan.ok && plan.warning === undefined && plan.describe.includes("DATABASE_CA_CERT"));
});

test("planFromEnv reads NODE_ENV and PGHOST", () => {
  const read = () => "";
  const prod = planFromEnv({ DATABASE_URL: remote, NODE_ENV: "production" }, read);
  const dev = planFromEnv({ DATABASE_URL: remote, NODE_ENV: "development" }, read);

  const viaPgHost = planFromEnv(
    { DATABASE_URL: "postgres:///app", PGHOST: "db.example.test" },
    read,
  );

  assert.ok(prod.ok && dev.ok && viaPgHost.ok);
  assert.deepEqual(prod.ssl, verified);
  assert.equal(dev.ssl, "require");
  assert.equal(viaPgHost.ssl, "require");
});

test("the URL handed on has no TLS parameters left for postgres.js to act on", () => {
  const plan = tlsPlan({
    url: `${remote}?sslmode=require&sslrootcert=/no/such/file.pem&application_name=x`,
  });

  assert.ok(plan.ok);
  assert.equal(plan.url, `${remote}?application_name=x`);
});

test("a PEM certificate reads the same as a file, on one line, or with \\n written out", () => {
  for (const text of [
    caPem,
    caPem.replaceAll("\n", ""),
    caPem.replaceAll("\n", "\\n"),
    caPem.replaceAll("\n", " "),
  ])
    assert.equal(pemCertificates(text), caPem, text.slice(0, 40));

  assert.equal(pemCertificates("no certificate here"), undefined);
});

test("a CA bundle keeps every certificate", () => {
  const two = `${caPem}${caPem.replace("A".repeat(64), "C".repeat(64))}`;

  assert.equal(pemCertificates(two.replaceAll("\n", ""))?.match(/BEGIN CERTIFICATE/g)?.length, 2);
});

test("the CA comes from DATABASE_CA_CERT, as text or a path, else the URL's sslrootcert", () => {
  const files = new Map([["/ca.pem", caPem]]);

  const read = (path: string) => {
    const text = files.get(path);

    if (text === undefined) throw new Error("ENOENT");

    return text;
  };

  assert.deepEqual(caText({ url: remote }, read), { ok: true });
  assert.deepEqual(caText({ url: `${remote}?sslrootcert=system` }, read), { ok: true });
  assert.deepEqual(caText({ caCert: caPem, url: remote }, read), { ok: true, ca: caPem });
  assert.deepEqual(caText({ caCert: "/ca.pem", url: remote }, read), { ok: true, ca: caPem });
  assert.deepEqual(caText({ url: `${remote}?sslrootcert=/ca.pem` }, read), { ok: true, ca: caPem });
  assert.deepEqual(caText({ caCert: "/missing.pem", url: remote }, read), {
    ok: false,
    error: "DATABASE_CA_CERT names a file that can't be read",
  });
  assert.deepEqual(caText({ caCert: "-----BEGIN nonsense", url: remote }, read), {
    ok: false,
    error: "DATABASE_CA_CERT holds no PEM certificate",
  });
});

test("the insecure switch works even when DATABASE_CA_CERT is broken", () => {
  const read = () => {
    throw new Error("ENOENT");
  };

  const broken = { DATABASE_URL: remote, DATABASE_CA_CERT: "-----BEGIN CERTIFI" };

  assert.ok(!planFromEnv(broken, read).ok);

  const back = planFromEnv({ ...broken, DATABASE_TLS_INSECURE: "true" }, read);

  assert.ok(back.ok);
  assert.equal(back.ssl, "require");
  assert.deepEqual(
    planFromEnv({ DATABASE_URL: remote, DATABASE_CA_CERT: caPem }, read),
    tlsPlan({ url: remote, ca: caPem }),
  );
});
