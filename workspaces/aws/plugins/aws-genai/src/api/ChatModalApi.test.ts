/*
 * Copyright 2026 The Alithya Authors
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
import { DefaultChatModalApi } from './ChatModalApi';

describe('DefaultChatModalApi', () => {
  it('opens, keeps the request while closed, and starts a new chat only for a different context', () => {
    const api = new DefaultChatModalApi();
    const listener = jest.fn();
    const unsubscribe = api.subscribe(listener);
    const payments = {
      surface: 'entity' as const,
      context: { kind: 'entity' as const, entityRef: 'component:default/a' },
    };
    expect(api.getState()).toEqual({ isOpen: false, isRunning: false });
    const { open, close, setRunning } = api;
    open(payments);
    expect(api.getState()).toMatchObject({ isOpen: true, request: payments });
    close();
    expect(api.getState()).toMatchObject({ isOpen: false, request: payments });
    const first = api.getState().request;
    open({ ...payments });
    expect(api.getState().request).toBe(first);
    const other = {
      surface: 'entity' as const,
      context: { kind: 'entity' as const, entityRef: 'component:default/b' },
    };
    open(other);
    expect(api.getState().request).toBe(other);
    setRunning(true);
    expect(api.getState().isRunning).toBe(true);
    const calls = listener.mock.calls.length;
    close();
    close();
    expect(listener.mock.calls.length).toBe(calls + 1);
    unsubscribe();
    open(payments);
    expect(listener.mock.calls.length).toBe(calls + 1);
  });
});
