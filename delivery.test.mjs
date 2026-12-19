import test from "node:test";
import assert from "node:assert/strict";
import { publish, deliver, retryDelay } from "./delivery.mjs";
import { messages, diff } from "./check.mjs";

const noop = async () => {};
const response = (status, delay) => new Response("{}", {
  status, headers: delay ? { "Retry-After": delay } : {},
});

test("daily quota stops immediately, acknowledged products stay delivered", async () => {
  const items = [1, 2, 3].map(n => ({ title: "Item " + n, handle: String(n), price: null }));
  const queue = messages(diff({}, items));
  let calls = 0;
  const send = () => publish("secret", {}, async () =>
    ++calls === 1 ? response(200) : Response.json({ code: 42908 }, { status: 429 }), noop);
  const result = await deliver(queue, send, noop);
  assert.match(result.error.message, /daily quota/);
  assert.equal(calls, 2);
  assert.deepEqual(result.pending, queue.slice(1));
  const seen = [];
  const retry = await deliver(JSON.parse(JSON.stringify(result.pending)),
    (_, opts) => seen.push(opts.title), noop);
  assert.deepEqual(seen, ["New: Item 2", "New: Item 3"]);
  assert.deepEqual(retry.pending, []);
});

test("short throttling and server failures retry with bounded delays", async () => {
  const responses = [response(429, "4"), response(503), response(200)];
  const waits = [];
  await publish("secret", {}, () => responses.shift(), ms => waits.push(ms));
  assert.deepEqual(waits, [4000, 2000]);
  assert.equal(retryDelay(new Date(5000).toUTCString(), 0, 1000), 4000);
});

test("long throttling and permanent errors defer without sleeping", async () => {
  for (const status of [429, 403]) {
    await assert.rejects(publish("secret", {}, () => response(status, "60"), assert.fail), /HTTP/);
  }
});

test("network failure stops after three attempts and hides URL", async () => {
  let count = 0;
  await assert.rejects(publish("secret", {}, () => {
    count++;
    throw new Error("secret");
  }, noop), /^Error: ntfy network failure$/);
  assert.equal(count, 3);
});
