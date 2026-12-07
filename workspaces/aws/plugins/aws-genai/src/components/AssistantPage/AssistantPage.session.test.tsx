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
import { renderPage } from './__testUtils__/renderPage';

describe('AssistantPageContent session parameter', () => {
  it('opens the conversation named by the session parameter', async () => {
    const { api } = renderPage(
      {
        getConversationTurns: jest.fn().mockResolvedValue([
          { role: 'user', content: 'who owns payments?' },
          { role: 'assistant', content: 'The payments team.' },
        ]),
      },
      [],
      '/assistant/general?session=s1',
    );

    expect(await screen.findByText('The payments team.')).toBeInTheDocument();
    expect(screen.getByText('who owns payments?')).toBeInTheDocument();
    expect(api.getConversationTurns).toHaveBeenCalledTimes(1);
    expect(api.getConversationTurns).toHaveBeenCalledWith('general', 's1');
  });
});
