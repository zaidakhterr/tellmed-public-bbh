import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";

// The module reads the page's globals; in a test the process stands in for the window.
Object.assign(globalThis, { window: globalThis });

const { earlyFetch } = await import("./early.ts");

const asked: string[] = [];

mock.method(globalThis, "fetch", async (input: string | URL | Request) => {
  asked.push(String(input));

  return new Response("asked now");
});

function startedEarly(answers: Record<string, Promise<Response>>) {
  window.tellmedEarly = new Map(Object.entries(answers));
}

beforeEach(() => {
  asked.length = 0;
  window.tellmedEarly = undefined;
});

test("an early answer stands in for the first GET of its address, once", async () => {
  startedEarly({ "/api/patient/me": Promise.resolve(new Response("early")) });

  const first = await earlyFetch("/api/patient/me", { method: "GET" });
  const second = await earlyFetch("/api/patient/me", { method: "GET" });

  assert.equal(await first.text(), "early");
  assert.equal(await second.text(), "asked now");
  assert.deepEqual(asked, ["/api/patient/me"]);
});

test("another address is asked for in the usual way and leaves the early one waiting", async () => {
  startedEarly({ "/api/patient/me": Promise.resolve(new Response("early")) });

  const other = await earlyFetch("/api/clinic/me", { method: "GET" });

  assert.equal(await other.text(), "asked now");
  assert.equal(window.tellmedEarly?.size, 1);
});

test("anything but a GET drops every early answer: a sign-in changes them", async () => {
  startedEarly({
    "/api/clinic/me": Promise.resolve(new Response("signed out", { status: 401 })),
    "/api/clinic/doctors": Promise.resolve(new Response("signed out", { status: 401 })),
  });

  await earlyFetch("/api/clinic/login", { method: "POST" });

  const doctors = await earlyFetch("/api/clinic/doctors", { method: "GET" });

  assert.equal(doctors.status, 200);
  assert.deepEqual(asked, ["/api/clinic/login", "/api/clinic/doctors"]);
});

test("an early request that failed is asked for again", async () => {
  const failed = Promise.reject(new Error("offline"));

  failed.catch(() => {});
  startedEarly({ "/api/patient/me": failed });

  const answer = await earlyFetch("/api/patient/me", { method: "GET" });

  assert.equal(await answer.text(), "asked now");
});

test("without the page's script the client just fetches", async () => {
  const answer = await earlyFetch("/api/patient/me", { method: "GET" });

  assert.equal(await answer.text(), "asked now");
});
