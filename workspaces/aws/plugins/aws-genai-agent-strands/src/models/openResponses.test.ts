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

import { createOpenResponsesModel } from './openResponses';
import { createModel } from './create';
import { describeProviderError } from '../errors';

describe('createOpenResponsesModel', () => {
  it('targets the OpenAI endpoint by default and a gateway when baseUrl is set', () => {
    const openai = createOpenResponsesModel({
      apiKey: 'sk-test-key-123',
      modelId: 'gpt-x',
      maxTokens: 256,
      temperature: 0.3,
      topP: 0.8,
    });
    expect((openai as any)._client.baseURL).toBe('https://api.openai.com/v1');
    expect((openai as any)._client.apiKey).toBe('sk-test-key-123');
    expect(openai.getConfig()).toMatchObject({
      modelId: 'gpt-x',
      maxTokens: 256,
      temperature: 0.3,
      topP: 0.8,
    });

    const gateway = createModel({
      provider: 'open-responses',
      apiKey: 'k',
      modelId: 'm',
      baseUrl: 'https://gateway.example.com/v1',
    });
    expect((gateway as any)._client.baseURL).toBe(
      'https://gateway.example.com/v1',
    );
    expect(gateway.getConfig()).not.toHaveProperty('temperature');
  });

  it('keeps the API key out of the model config and of provider errors', () => {
    const apiKey = 'sk-test-key-123';
    const model = createOpenResponsesModel({ apiKey, modelId: 'gpt-x' });

    expect(JSON.stringify(model.getConfig())).not.toContain(apiKey);
    const error = Object.assign(
      new Error(`401 Incorrect API key provided: ${apiKey}`),
      { status: 401 },
    );
    const message = describeProviderError(error, [apiKey]);
    expect(message).toContain('status 401');
    expect(message).not.toContain(apiKey);
  });
});
