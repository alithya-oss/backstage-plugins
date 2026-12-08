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
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ToolCallCard } from './ToolCallCard';

function card(props: Record<string, unknown>) {
  const respondToApproval = jest.fn().mockResolvedValue(undefined);
  const Card = ToolCallCard as any;
  render(
    <Card
      type="tool-call"
      toolCallId="c1"
      toolName="scaffolder:run"
      argsText='{"template":"service"}'
      respondToApproval={respondToApproval}
      {...props}
    />,
  );
  return { respondToApproval };
}
describe('ToolCallCard approval', () => {
  it('shows the arguments with Approve and Deny while the call waits, and sends the answer', async () => {
    const { respondToApproval } = card({ approval: { id: 'a1' } });
    expect(await screen.findByText('Awaiting approval')).toBeInTheDocument();
    expect(screen.getByText(/"template": "service"/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Approve' }));
    expect(respondToApproval).toHaveBeenCalledWith({ approved: true });
    await userEvent.click(screen.getByRole('button', { name: 'Deny' }));
    expect(respondToApproval).toHaveBeenLastCalledWith({ approved: false });
  });
  it('tells a failed answer apart and keeps it retryable', async () => {
    const respondToApproval = jest.fn().mockRejectedValue(new Error('x'));
    card({ approval: { id: 'a1' }, respondToApproval });
    await userEvent.click(
      await screen.findByRole('button', { name: 'Approve' }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The answer could not be sent',
    );
    expect(screen.getByRole('button', { name: 'Approve' })).toBeEnabled();
  });
  it.each([
    [{ id: 'a1', approved: false }, 'Denied'],
    [{ id: 'a1', resolution: 'expired' }, 'Expired'],
    [{ id: 'a1', resolution: 'cancelled' }, 'Can no longer be approved'],
  ])('offers no decision once the request is %j', async (approval, label) => {
    card({ approval });
    expect(await screen.findByText(label)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Deny' })).toBeNull();
  });
  it('shows the usual state for an approved call and for a call without approval', async () => {
    card({ approval: { id: 'a1', approved: true } });
    expect(await screen.findByText('Running')).toBeInTheDocument();
    card({ result: 'ok' });
    expect(await screen.findByText('Done')).toBeInTheDocument();
  });
});
