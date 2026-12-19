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

import { FileStorage, type SnapshotStorage } from '@strands-agents/sdk';
import { S3Storage } from '@strands-agents/sdk/session/s3-storage';
import { S3Client } from '@aws-sdk/client-s3';
import { fromIni } from '@aws-sdk/credential-providers';
import { StrandsStateConfig } from '../config';

type SessionManagerStorage = Extract<
  StrandsStateConfig,
  { type: 'session-manager' }
>['storage'];

/**
 * Builds the snapshot storage named by `state.sessionManager`: an S3 bucket or
 * a local directory. The database storage is built by the module, not here.
 *
 * @internal
 */
export function createSessionManagerStorage(
  storage: SessionManagerStorage,
): SnapshotStorage {
  if (storage.type === 'file') {
    return new FileStorage(storage.directory);
  }
  const { bucket, prefix, region, profile } = storage;
  if (profile) {
    // The SDK refuses a region next to a client, so the region goes in the client.
    return new S3Storage({
      bucket,
      prefix,
      s3Client: new S3Client({
        region: region ?? 'us-east-1',
        credentials: fromIni({ profile }),
      }),
    });
  }
  return new S3Storage({ bucket, prefix, region });
}
