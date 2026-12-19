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

import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '../..');
const pkg = JSON.parse(
  fs.readFileSync(path.join(root, 'package.json'), 'utf8'),
);

describe('config schema', () => {
  it('is declared, published and marks the API key secret', () => {
    expect(pkg.configSchema).toBe('config.d.ts');
    expect(pkg.files).toContain('config.d.ts');

    const schema = fs.readFileSync(path.join(root, pkg.configSchema), 'utf8');
    expect(schema).toMatch(/@visibility secret\s+\*\/\s+apiKey: string/);
  });
});
