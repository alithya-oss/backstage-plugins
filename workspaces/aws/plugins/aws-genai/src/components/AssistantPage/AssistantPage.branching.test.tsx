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
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ChatEvent } from '@alithya-oss/backstage-plugins-aws-genai-common';
import { renderPage } from './__testUtils__/renderPage';

const branches = {
  sessionId: 's1',
  headId: 'a1b',
  turns: [
    {
      id: 'u1',
      parentId: null,
      role: 'user',
      content: 'who owns payments?',
      canBranch: true,
    },
    {
      id: 'a1',
      parentId: 'u1',
      role: 'assistant',
      content: 'The payments team.',
      canBranch: true,
    },
    {
      id: 'a1b',
      parentId: 'u1',
      role: 'assistant',
      content: 'Team Payments owns it.',
      canBranch: true,
    },
    {
      id: 'u2',
      parentId: 'a1',
      role: 'user',
      content: 'and billing?',
      canBranch: false,
    },
    {
      id: 'a2',
      parentId: 'u2',
      role: 'assistant',
      content: 'Billing too.',
      canBranch: false,
    },
  ],
};

describe('AssistantPageContent branching', () => {
  it('opens on the saved branch, switches versions, edits and regenerates', async () => {
    const chatStream = jest.fn().mockImplementation(async function* chat() {
      yield { type: 'ResponseEvent', sessionId: 's1' } as ChatEvent;
      yield { type: 'ChunkEvent', token: 'A fresh answer.' } as ChatEvent;
      yield {
        type: 'DoneEvent',
        finishReason: 'stop',
        messageId: 'm',
      } as ChatEvent;
    });
    const setConversationHead = jest.fn().mockResolvedValue(undefined);
    const { api } = renderPage(
      {
        chatStream,
        getConversationBranches: jest.fn().mockResolvedValue(branches),
        setConversationHead,
      },
      [],
      '/assistant/general?session=s1',
    );
    expect(
      await screen.findByText('Team Payments owns it.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Billing too.')).not.toBeInTheDocument();
    expect(api.getConversationTurns).not.toHaveBeenCalled();
    expect(screen.getByText('2', { exact: false })).toBeInTheDocument();

    // Back to the first answer, which a later message followed.
    await userEvent.click(
      screen.getByRole('button', { name: 'Previous version' }),
    );
    expect(await screen.findByText('Billing too.')).toBeInTheDocument();
    expect(
      screen.queryByText('Team Payments owns it.'),
    ).not.toBeInTheDocument();
    expect(setConversationHead).toHaveBeenCalledWith('general', 's1', 'a2');
    // That later exchange can no longer be branched: one Edit, one Regenerate.
    expect(screen.getAllByRole('button', { name: 'Edit' })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: 'Regenerate' })).toHaveLength(
      1,
    );

    // Regenerate the first answer.
    await userEvent.click(screen.getByRole('button', { name: 'Regenerate' }));
    expect(await screen.findByText('A fresh answer.')).toBeInTheDocument();
    expect(chatStream.mock.calls[0][0]).toMatchObject({
      userMessage: '',
      sessionId: 's1',
      parentMessageId: 'u1',
      regenerate: true,
    });

    // Edit the first question.
    await userEvent.click(screen.getByRole('button', { name: 'Edit' }));
    const input = await screen.findByRole('textbox', { name: 'Edit message' });
    await userEvent.clear(input);
    await userEvent.type(input, 'who owns billing?');
    await userEvent.click(
      screen.getByRole('button', { name: 'Send edited message' }),
    );
    expect(await screen.findByText('who owns billing?')).toBeInTheDocument();
    expect(chatStream.mock.calls[1][0]).toMatchObject({
      userMessage: 'who owns billing?',
      parentMessageId: null,
    });
  });

  it('edits the last message on Up in the empty composer, only when it can, and leaves the key alone otherwise', async () => {
    const user = userEvent.setup();
    const chatStream = jest.fn().mockImplementation(async function* chat() {
      yield { type: 'ResponseEvent', sessionId: 's1' } as ChatEvent;
      // A run that is still in flight.
      await new Promise(() => {});
    });
    renderPage(
      {
        chatStream,
        getConversationBranches: jest.fn().mockResolvedValue(branches),
        setConversationHead: jest.fn().mockResolvedValue(undefined),
      },
      [],
      '/assistant/general?session=s1',
    );
    expect(
      await screen.findByText('Team Payments owns it.'),
    ).toBeInTheDocument();
    const composer = screen.getByLabelText('Type a message');

    // Text in the composer: the key moves the caret, nothing opens.
    await user.type(composer, 'draft{ArrowUp}');
    expect(
      screen.queryByRole('textbox', { name: 'Edit message' }),
    ).not.toBeInTheDocument();
    await user.clear(composer);

    // Empty composer: the last question opens for editing, focused.
    await user.type(composer, '{ArrowUp}');
    const edit = await screen.findByRole('textbox', { name: 'Edit message' });
    expect(edit).toHaveValue('who owns payments?');
    expect(edit).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    // On the other branch the last question can no longer be edited.
    await user.click(screen.getByRole('button', { name: 'Previous version' }));
    expect(await screen.findByText('Billing too.')).toBeInTheDocument();
    await user.type(composer, '{ArrowUp}');
    expect(
      screen.queryByRole('textbox', { name: 'Edit message' }),
    ).not.toBeInTheDocument();

    // During a run nothing opens either.
    await user.click(screen.getByRole('button', { name: 'Next version' }));
    expect(
      await screen.findByText('Team Payments owns it.'),
    ).toBeInTheDocument();
    await user.type(composer, 'more{Enter}');
    expect(
      await screen.findByRole('button', { name: 'Stop' }),
    ).toBeInTheDocument();
    await user.type(composer, '{ArrowUp}');
    expect(
      screen.queryByRole('textbox', { name: 'Edit message' }),
    ).not.toBeInTheDocument();
  });
});
