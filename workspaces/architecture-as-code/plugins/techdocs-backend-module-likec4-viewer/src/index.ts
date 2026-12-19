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

/**
 * TechDocs backend module that publishes the full LikeC4 viewer.
 *
 * @packageDocumentation
 */

export { techdocsModuleLikeC4Viewer as default } from './module';
export { LikeC4ViewerGenerator } from './LikeC4ViewerGenerator';
export type {
  CommandRunner,
  LikeC4ViewerGeneratorOptions,
} from './LikeC4ViewerGenerator';
