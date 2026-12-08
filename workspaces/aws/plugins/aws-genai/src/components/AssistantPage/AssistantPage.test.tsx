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

import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TestApiProvider } from '@backstage/test-utils';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { ChatEvent } from '@alithya-oss/backstage-plugins-aws-genai-common';
import { agentApiRef, ChatServiceUnavailableError } from '../../api';
import { AssistantPageContent } from './AssistantPage';
import { withNarrowViewport } from './__testUtils__/renderPage';

/** A stream the test drives event by event. */
function createStream() {
  const queue: ChatEvent[] = [];
  const waiters: Array<() => void> = [];
  let closed = false;
  let failure: unknown;
  const nudge = () => {
    while (waiters.length) (waiters.shift() as () => void)();
  };
  return {
    push: (event: ChatEvent) =>
      act(async () => {
        queue.push(event);
        nudge();
      }),
    close: () =>
      act(async () => {
        closed = true;
        nudge();
      }),
    fail: (error: unknown) =>
      act(async () => {
        failure = error;
        closed = true;
        nudge();
      }),
    iterable: {
      async *[Symbol.asyncIterator]() {
        while (true) {
          while (queue.length) yield queue.shift() as ChatEvent;
          if (failure) throw failure;
          if (closed) return;
          await new Promise<void>(resolve => waiters.push(resolve));
        }
      },
    } as AsyncGenerator<ChatEvent>,
  };
}

function renderPage(
  stream = createStream(),
  title?: string,
  tools: object[] = [],
) {
  const chatStream = jest.fn().mockReturnValue(stream.iterable);
  const { unmount } = render(
    <TestApiProvider
      apis={[
        [
          agentApiRef,
          {
            chatStream,
            getAgentTools: async () => tools,
            getSearchIndexes: async () => [],
            getConversations: async () => [],
            getModelStatus: async () => ({
              provider: 'ollama',
              status: 'configured',
            }),
          } as any,
        ],
      ]}
    >
      <MemoryRouter initialEntries={['/assistant/general']}>
        <Routes>
          <Route
            path="/assistant/:agentName"
            element={<AssistantPageContent title={title} />}
          />
        </Routes>
      </MemoryRouter>
    </TestApiProvider>,
  );
  return { stream, chatStream, unmount };
}

const readBlob = (blob: Blob) =>
  new Promise<string>(resolve => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.readAsText(blob);
  });
const chunk = (token: string): ChatEvent => ({ type: 'ChunkEvent', token });

describe('AssistantPageContent', () => {
  it('submits on Enter, keeps a newline on Shift+Enter, shows a running run and stops it', async () => {
    const user = userEvent.setup();
    const { chatStream } = renderPage();

    const input = await screen.findByLabelText('Type a message');
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();

    await user.type(input, 'first line{Shift>}{Enter}{/Shift}second line');
    expect(chatStream).not.toHaveBeenCalled();
    expect(input).toHaveValue('first line\nsecond line');

    await user.type(input, '{Enter}');
    expect(await screen.findByText(/first line/)).toBeInTheDocument();
    expect(chatStream).toHaveBeenCalledWith(
      expect.objectContaining({ userMessage: 'first line\nsecond line' }),
      expect.anything(),
    );
    expect(input).toHaveValue('');
    expect(await screen.findByRole('status')).toHaveTextContent(
      'The assistant is working',
    );

    expect(
      screen.queryByRole('button', { name: 'Send' }),
    ).not.toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Stop' }));
    expect(
      await screen.findByRole('button', { name: 'Send' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('renders the reply incrementally, then as formatted markdown once complete', async () => {
    const user = userEvent.setup();
    const { stream } = renderPage();

    await user.type(
      await screen.findByLabelText('Type a message'),
      'hi{Enter}',
    );
    await stream.push(chunk('Hello **wor'));
    expect(await screen.findByText(/Hello \*\*wor/)).toBeInTheDocument();
    expect(screen.getByRole('status')).toBeInTheDocument();

    await stream.push(chunk('ld**'));
    await stream.close();

    const bold = await screen.findByText('world');
    expect(bold.tagName).toBe('STRONG');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.queryByText(/Arguments/)).not.toBeInTheDocument();
  });

  it('lists every invocation with collapsed details that expand independently, copy and flag failures', async () => {
    const user = userEvent.setup();
    const { stream } = renderPage();

    await user.type(
      await screen.findByLabelText('Type a message'),
      'go{Enter}',
    );
    await stream.push({
      type: 'ToolEvent',
      id: 'a',
      name: 'search-catalog',
      input: '{"q":"x"}',
    } as ChatEvent);
    await stream.push({
      type: 'ToolEvent',
      id: 'b',
      name: 'read-docs',
      input: '{"p":1}',
    } as ChatEvent);
    expect(await screen.findByText('search-catalog')).toBeInTheDocument();
    expect(screen.getByText('read-docs')).toBeInTheDocument();
    expect(screen.getAllByText('Running')).toHaveLength(2);
    const triggers = screen.getAllByRole('button', { name: /Arguments/ });
    expect(triggers).toHaveLength(2);
    triggers.forEach(trigger =>
      expect(trigger).toHaveAttribute('aria-expanded', 'false'),
    );

    await stream.push({
      type: 'ToolResultEvent',
      id: 'a',
      output: 'found 3',
      isError: false,
    } as ChatEvent);
    await stream.push({
      type: 'ToolResultEvent',
      id: 'b',
      output: 'denied',
      isError: true,
    } as ChatEvent);
    await stream.push(chunk('done'));
    await stream.close();

    expect(await screen.findByText('Failed')).toBeInTheDocument();
    expect(screen.getAllByText('search-catalog')).toHaveLength(1);

    const [firstArgs] = screen.getAllByRole('button', { name: /Arguments/ });
    await user.click(firstArgs);
    expect(await screen.findByText(/"q": "x"/)).toBeInTheDocument();
    expect(
      screen.getAllByRole('button', { name: /Arguments/ })[1],
    ).toHaveAttribute('aria-expanded', 'false');

    await user.click(screen.getByRole('button', { name: 'Result' }));
    expect(await screen.findByText('found 3')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Copy result' }));
    expect(
      await screen.findByRole('button', { name: 'Copied' }),
    ).toBeInTheDocument();
    expect(await window.navigator.clipboard.readText()).toBe('found 3');

    await user.click(screen.getByRole('button', { name: 'Error' }));
    expect(await screen.findByText('denied')).toBeInTheDocument();
  });

  it('shows reasoning that folds once the answer starts, tool titles and states, and keeps a stopped answer', async () => {
    const user = userEvent.setup();
    const { stream } = renderPage(createStream(), undefined, [
      { name: 'search-catalog', title: 'Search the catalog' },
    ]);
    await user.type(
      await screen.findByLabelText('Type a message'),
      'go{Enter}',
    );
    await stream.push({
      type: 'ReasoningEvent',
      token: 'Looking for components',
    } as ChatEvent);
    const thinking = await screen.findByRole('button', { name: /Thinking/ });
    expect(thinking).toHaveAttribute('aria-expanded', 'true');
    expect(
      await screen.findByText('Looking for components'),
    ).toBeInTheDocument();

    await stream.push({
      type: 'ToolEvent',
      id: 'a',
      name: 'search-catalog',
      input: '{}',
    } as ChatEvent);
    expect(await screen.findByText('Search the catalog')).toBeInTheDocument();
    expect(screen.getByText('Running')).toBeInTheDocument();
    await stream.push({
      type: 'ToolResultEvent',
      id: 'a',
      output: '[]',
      isError: false,
    } as ChatEvent);
    expect(await screen.findByText('Done')).toBeInTheDocument();

    await stream.push(chunk('Found nothing so far'));
    expect(
      await screen.findByRole('button', { name: /Thoughts/ }),
    ).toHaveAttribute('aria-expanded', 'false');
    expect(await screen.findByText(/Found nothing so far/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Stop' }));
    expect(await screen.findByText('Stopped')).toBeInTheDocument();
    expect(screen.getByText(/Found nothing so far/)).toBeInTheDocument();
    expect(screen.queryByText(/Interrupted/)).not.toBeInTheDocument();
  });

  it('shows an agent failure as page state above the composer and keeps the interrupted turn', async () => {
    const user = userEvent.setup();
    const { stream } = renderPage();

    await user.type(
      await screen.findByLabelText('Type a message'),
      'go{Enter}',
    );
    await stream.push(chunk('partial answer'));
    await stream.push({
      type: 'ErrorEvent',
      message: 'model exploded',
    } as ChatEvent);
    await stream.close();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('The agent reported a failure');
    expect(alert).toHaveTextContent('model exploded');
    const kept = screen.getByText('partial answer');
    expect(alert).not.toContainElement(kept);
    expect(
      within(kept.closest('div') as HTMLElement).queryByRole('alert'),
    ).toBeNull();
    expect(screen.getByText(/Interrupted/)).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('tells an unreachable chat service apart from an agent failure', async () => {
    const user = userEvent.setup();
    const { stream } = renderPage();

    await user.type(
      await screen.findByLabelText('Type a message'),
      'go{Enter}',
    );
    await stream.fail(new ChatServiceUnavailableError('503'));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The chat service is unavailable',
    );
  });
  it('lays the conversation out like a chat app: user pill, plain assistant markdown, scroll control, header New chat', async () => {
    const user = userEvent.setup();
    const { stream } = renderPage();
    const scroll = await screen.findByRole('button', {
      name: 'Scroll to bottom',
    });
    // A thread that is at its bottom has nothing to scroll to.
    expect(scroll).toBeDisabled();
    await user.type(
      await screen.findByLabelText('Type a message'),
      'question{Enter}',
    );
    await stream.push(chunk('**answer**'));
    await stream.close();
    const pill = (await screen.findByText('question')).closest('div');
    expect(pill?.className).toMatch(/userBubble/);
    const answer = await screen.findByText('answer');
    expect(answer.closest('[class*="userBubble"]')).toBeNull();
    expect(answer.closest('[class*="assistantTurn"]')).not.toBeNull();
    const card = screen.getByRole('region', { name: 'Conversation' });
    expect(card).toContainElement(answer);
    expect(
      screen.queryByRole('button', { name: 'More options' }),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'New chat' }));
    expect(screen.queryByText('answer')).not.toBeInTheDocument();
    expect(await screen.findByText('How can I help?')).toBeInTheDocument();
  });
  it('renders tables and code blocks, and offers copy and download of a finished answer only', async () => {
    const user = userEvent.setup();
    const createObjectURL = jest.fn().mockReturnValue('blob:answer');
    const revokeObjectURL = jest.fn();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    const clicked: string[] = [];
    jest
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function click(this: HTMLAnchorElement) {
        clicked.push(this.download);
      });
    const markdown =
      '| Name | Size |\n| --- | --- |\n| a | 1 |\n\n```ts\nconst x = 1;\n```';
    const { stream } = renderPage();
    await user.type(
      await screen.findByLabelText('Type a message'),
      'hi{Enter}',
    );
    await stream.push(chunk(markdown));
    expect(await screen.findByRole('table')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Size' })).toBeVisible();
    expect(screen.getByText('const').closest('code')).toHaveClass('hljs');
    expect(screen.queryByRole('button', { name: 'Copy' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Download' })).toBeNull();
    await stream.close();

    await user.click(await screen.findByRole('button', { name: 'Copy' }));
    expect(await window.navigator.clipboard.readText()).toBe(markdown);

    await user.click(screen.getByRole('button', { name: 'Download' }));
    const blob = createObjectURL.mock.calls[0][0] as Blob;
    expect(await readBlob(blob)).toBe(markdown);
    expect(clicked[0]).toMatch(/^new-chat-\d{4}-\d{2}-\d{2}-\d{4}\.md$/);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:answer');

    await user.click(
      screen.getByRole('button', { name: 'Download conversation' }),
    );
    const all = await readBlob(createObjectURL.mock.calls[1][0] as Blob);
    expect(all).toContain('## You\n\nhi');
    expect(all).toContain(`## Assistant\n\n${markdown}`);
  });
  it('shows the agent name or the given title in the header and the conversation title in the card', async () => {
    const { unmount } = renderPage();
    expect(
      await screen.findByRole('heading', { name: 'general', level: 2 }),
    ).toBeInTheDocument();
    const card = screen.getByRole('region', { name: 'Conversation' });
    expect(
      within(card).getByRole('heading', { name: 'New chat' }),
    ).toBeInTheDocument();
    expect(
      window.localStorage.getItem('aws-genai.sidebar.collapsed'),
    ).toBeNull();
    unmount();
    renderPage(createStream(), 'Chat Assistant');
    expect(
      await screen.findByRole('heading', { name: 'Chat Assistant', level: 2 }),
    ).toBeInTheDocument();
  });
  it('opens the filter column as a drawer under the narrow breakpoint', async () => {
    const user = userEvent.setup();
    await withNarrowViewport(async () => {
      renderPage();
      expect(
        screen.queryByRole('navigation', { name: 'Conversations' }),
      ).not.toBeInTheDocument();
      const open = await screen.findByRole('button', { name: 'Conversations' });
      await user.click(open);
      expect(
        await screen.findByRole('navigation', { name: 'Conversations' }),
      ).toBeInTheDocument();
      await user.click(open);
      expect(
        screen.queryByRole('navigation', { name: 'Conversations' }),
      ).not.toBeInTheDocument();
    });
  });
});
