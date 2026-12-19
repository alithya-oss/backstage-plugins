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

import { fromIni } from '@aws-sdk/credential-providers';
import { createBedrockModel } from './bedrock';

jest.mock('@aws-sdk/credential-providers', () => ({
  fromIni: jest.fn(() => async () => ({
    accessKeyId: 'profile-key',
    secretAccessKey: 'profile-secret',
  })),
}));

describe('createBedrockModel', () => {
  it('sends the model id, the region and the inference parameters', async () => {
    const model = createBedrockModel({
      region: 'eu-west-1',
      modelId: 'eu.anthropic.claude-sonnet-4',
      maxTokens: 512,
      temperature: 0.2,
      topP: 0.9,
    });

    expect(model.getConfig()).toMatchObject({
      modelId: 'eu.anthropic.claude-sonnet-4',
      maxTokens: 512,
      temperature: 0.2,
      topP: 0.9,
    });
    expect(await (model as any)._client.config.region()).toBe('eu-west-1');
    expect(fromIni).not.toHaveBeenCalled();
  });

  it('leaves unset inference parameters out of the request', () => {
    const config = createBedrockModel({
      region: 'us-east-1',
      modelId: 'm',
    }).getConfig();

    expect(config).not.toHaveProperty('temperature');
    expect(config).not.toHaveProperty('topP');
    expect(config).not.toHaveProperty('maxTokens');
  });

  it('signs requests with the named profile', async () => {
    const model = createBedrockModel({
      region: 'us-east-1',
      modelId: 'm',
      profile: 'sandbox',
    });

    expect(fromIni).toHaveBeenCalledWith({ profile: 'sandbox' });
    expect(await (model as any)._client.config.credentials()).toMatchObject({
      accessKeyId: 'profile-key',
    });
  });
});
