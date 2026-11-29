import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { subscribeTrainEvents } from '../src/entities/train/api/trainEventStream.ts';
import { applyTrainDeltas } from '../src/entities/train/model/applyTrainDeltas.ts';

class VisibilityDocument extends EventTarget {
  visibilityState = 'visible';
  setVisibility(state) {
    this.visibilityState = state;
    this.dispatchEvent(new Event('visibilitychange'));
  }
}

class FakeEventSource extends EventTarget {
  static instances = [];
  closed = false;
  constructor(url) {
    super();
    this.url = url;
    FakeEventSource.instances.push(this);
  }
  close() { this.closed = true; }
  emit(type, data) {
    const event = new MessageEvent(type, { data: JSON.stringify(data) });
    this.dispatchEvent(event);
    if (type === 'error') this.onerror?.(event);
    if (type === 'open') this.onopen?.(event);
  }
}

let originalDocument;
let originalEventSource;
let dispose;

beforeEach(() => {
  originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  originalEventSource = Object.getOwnPropertyDescriptor(globalThis, 'EventSource');
  Object.defineProperty(globalThis, 'document', { value: new VisibilityDocument(), configurable: true });
  Object.defineProperty(globalThis, 'EventSource', { value: FakeEventSource, configurable: true });
  FakeEventSource.instances = [];
});

afterEach(() => {
  dispose?.();
  dispose = undefined;
  if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument);
  else delete globalThis.document;
  if (originalEventSource) Object.defineProperty(globalThis, 'EventSource', originalEventSource);
  else delete globalThis.EventSource;
});

function connect() {
  let trains = {};
  let snapshots = 0;
  let resets = 0;
  let connectionState;
  dispose = subscribeTrainEvents('/api/train/events/compact', {
    onConnecting() { connectionState = 'connecting'; }, onOpen() {},
    onError() { connectionState = 'reconnecting'; },
    onReset() { resets += 1; },
    onSnapshot(data) {
      snapshots += 1;
      connectionState = 'live';
      trains = Object.fromEntries(data.trains.map(train => [train.id, train]));
    },
    onDelta(delta) { trains = applyTrainDeltas(trains, [delta]); },
  });
  return { state: () => trains, snapshots: () => snapshots, resets: () => resets, connectionState: () => connectionState };
}

test('preserves unchanged fields, zero and null, and removes optional fields in order', () => {
  const train = { id: '1', type: 'KTX', speedKmh: 100, delay: 5, nextStation: { name: '부산' } };
  const original = { '1': train };
  const next = applyTrainDeltas(original, [
    { type: 'patched', data: { id: '1', changes: { speedKmh: 0, delay: 0 }, unset: ['nextStation'] } },
    { type: 'patched', data: { id: '1', changes: { speedKmh: null } } },
    { type: 'created', data: { train: { id: '2', type: 'ITX' } } },
    { type: 'removed', data: { id: '2' } },
  ]);
  assert.deepEqual(next, { '1': { id: '1', type: 'KTX', speedKmh: null, delay: 0 } });
  assert.equal(train.nextStation.name, '부산');
  assert.equal(train.speedKmh, 100);
});

test('pauses hidden tabs and replaces stale state with a fresh snapshot on return', () => {
  const client = connect();
  const first = FakeEventSource.instances[0];
  first.emit('snapshot', { trains: [{ id: '1', speedKmh: 10 }], polledAt: 'a' });
  first.emit('patched', { id: '1', changes: { speedKmh: 20 }, polledAt: 'b' });
  assert.equal(client.state()['1'].speedKmh, 20);

  document.setVisibility('hidden');
  assert.equal(first.closed, true);
  first.emit('patched', { id: '1', changes: { speedKmh: 999 } });
  assert.equal(client.state()['1'].speedKmh, 20);
  document.setVisibility('visible');
  document.setVisibility('visible');
  assert.equal(FakeEventSource.instances.length, 2);
  const second = FakeEventSource.instances[1];
  assert.equal(client.connectionState(), 'connecting');
  assert.equal(client.state()['1'].speedKmh, 20);
  second.emit('patched', { id: '1', changes: { speedKmh: 888 } });
  assert.equal(client.state()['1'].speedKmh, 20);
  second.emit('snapshot', { trains: [{ id: '2', speedKmh: 30 }], polledAt: 'c' });
  second.emit('patched', { id: '2', changes: { speedKmh: 40 }, polledAt: 'd' });
  assert.deepEqual(client.state(), { '2': { id: '2', speedKmh: 40 } });
  assert.equal(client.snapshots(), 2);
  assert.equal(client.connectionState(), 'live');
});

test('waits for a new snapshot after an automatic EventSource reconnect', () => {
  const client = connect();
  const source = FakeEventSource.instances[0];
  source.emit('open');
  assert.equal(client.connectionState(), 'connecting');
  source.emit('patched', { id: '1', changes: { delay: 99 } });
  assert.deepEqual(client.state(), {});
  source.emit('snapshot', { trains: [{ id: '1', delay: 1 }] });
  source.emit('error');
  assert.equal(client.connectionState(), 'reconnecting');
  assert.equal(client.state()['1'].delay, 1);
  source.emit('open');
  assert.equal(client.connectionState(), 'reconnecting');
  source.emit('patched', { id: '1', changes: { delay: 99 } });
  assert.equal(client.state()['1'].delay, 1);
  source.emit('snapshot', { trains: [{ id: '1', delay: 2 }] });
  source.emit('patched', { id: '1', changes: { delay: 3 } });
  assert.equal(client.state()['1'].delay, 3);
  assert.equal(client.resets(), 1);
  assert.equal(client.connectionState(), 'live');
});

test('does not connect while initially hidden or after disposal', () => {
  document.setVisibility('hidden');
  connect();
  assert.equal(FakeEventSource.instances.length, 0);
  document.setVisibility('visible');
  const source = FakeEventSource.instances[0];
  dispose();
  assert.equal(source.closed, true);
  document.setVisibility('hidden');
  document.setVisibility('visible');
  assert.equal(FakeEventSource.instances.length, 1);
});
