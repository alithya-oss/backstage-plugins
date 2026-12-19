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
import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { techdocsGeneratorExtensionPoint } from '@backstage/plugin-techdocs-node';
import { techdocsModuleLikeC4Viewer } from './module';
import { LikeC4ViewerGenerator } from './LikeC4ViewerGenerator';

const start = async (runIn?: string) => {
  const extensionPoint = {
    setTechdocsGenerator: jest.fn(),
    registerGenerator: jest.fn(),
  };
  await startTestBackend({
    extensionPoints: [[techdocsGeneratorExtensionPoint, extensionPoint]],
    features: [
      techdocsModuleLikeC4Viewer,
      mockServices.rootConfig.factory({
        data: { techdocs: { generator: runIn ? { runIn } : {} } },
      }),
    ],
  });
  return extensionPoint;
};

describe('techdocsModuleLikeC4Viewer', () => {
  it('replaces the generator when docs are built locally, and only then', async () => {
    const local = await start('local');
    expect(local.setTechdocsGenerator).toHaveBeenCalledTimes(1);
    expect(local.setTechdocsGenerator.mock.calls[0][0]).toBeInstanceOf(
      LikeC4ViewerGenerator,
    );

    const docker = await start('docker');
    expect(docker.setTechdocsGenerator).not.toHaveBeenCalled();
    const unset = await start();
    expect(unset.setTechdocsGenerator).not.toHaveBeenCalled();
  });
});
