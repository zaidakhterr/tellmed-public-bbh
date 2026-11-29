import assert from "node:assert/strict";
import { test } from "node:test";
import { PartnerNotConfigured } from "@tellmed/partners";
import { HTTPException } from "hono/http-exception";
import { errorAnswer } from "./errorAnswer.ts";

/** An error as postgres.js throws it: name `PostgresError`, the SQLSTATE in `code`. */
function postgresError(code: string, message: string): Error {
  return Object.assign(
    Object.defineProperty(new Error(message), "name", { value: "PostgresError" }),
    {
      code,
    },
  );
}

test("a database error never reaches the client in its own words", () => {
  const leaked = 'relation "staff" column "password_hash" does not exist';
  const answer = errorAnswer(postgresError("42703", leaked));

  assert.deepEqual(answer, { status: 500, body: { error: "internal error" } });
  assert.doesNotMatch(JSON.stringify(answer), /password_hash/);
});

test("a value Postgres can't take (NUL byte, date out of range) is a 400 without its message", () => {
  const nul = errorAnswer(
    postgresError("22021", 'invalid byte sequence for encoding "UTF8": 0x00'),
  );

  const date = errorAnswer(
    postgresError("22008", 'date/time field value out of range: "0000-01-01"'),
  );

  assert.deepEqual(nul, { status: 400, body: { error: "invalid input" } });
  assert.deepEqual(date, { status: 400, body: { error: "invalid input" } });
});

test("a body that is not JSON keeps Hono's 400", () => {
  const answer = errorAnswer(new HTTPException(400, { message: "Malformed JSON in request body" }));

  assert.deepEqual(answer, { status: 400, body: { error: "Malformed JSON in request body" } });
});

test("any other error is a plain 500, and a partner without keys still says which", () => {
  assert.deepEqual(errorAnswer(new Error("at /home/someone/app/src/x.ts:1")), {
    status: 500,
    body: { error: "internal error" },
  });

  const partner = errorAnswer(new PartnerNotConfigured("gemini", ["GEMINI_API_KEY"]));

  assert.equal(partner.status, 503);
  assert.equal(partner.body.partner, "gemini");
});
