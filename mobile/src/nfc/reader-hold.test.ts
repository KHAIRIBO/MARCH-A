import { createReaderHold } from "./reader-hold";

function setup() {
  const calls: string[] = [];
  const hold = createReaderHold({
    register: async () => { calls.push("register"); },
    unregister: async () => { calls.push("unregister"); },
    releaseDelayMs: 1500,
  });
  return { hold, calls };
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

test("turns reader mode on once for several holders", async () => {
  const { hold, calls } = setup();
  hold.hold();
  hold.hold();
  await hold.ready();
  expect(calls).toEqual(["register"]);
});

test("keeps reader mode on while the next screen takes over, then turns it off", async () => {
  const { hold, calls } = setup();
  const releaseRead = hold.hold();
  await hold.ready();
  releaseRead();               // the Pay screen read the badge…
  const releaseConfirm = hold.hold(); // …and the confirm screen holds before the delay ends
  jest.advanceTimersByTime(5000);
  expect(calls).toEqual(["register"]);
  releaseConfirm();
  jest.advanceTimersByTime(1499);
  expect(calls).toEqual(["register"]);
  jest.advanceTimersByTime(1);
  await Promise.resolve();
  expect(calls).toEqual(["register", "unregister"]);
});

test("registers again after it was turned off", async () => {
  const { hold, calls } = setup();
  hold.hold()();
  jest.advanceTimersByTime(1500);
  await Promise.resolve();
  hold.hold();
  await hold.ready();
  expect(calls).toEqual(["register", "unregister", "register"]);
});

test("releasing twice does not drop another holder", async () => {
  const { hold, calls } = setup();
  const release = hold.hold();
  hold.hold();
  release();
  release();
  jest.advanceTimersByTime(5000);
  expect(calls).toEqual(["register"]);
});
