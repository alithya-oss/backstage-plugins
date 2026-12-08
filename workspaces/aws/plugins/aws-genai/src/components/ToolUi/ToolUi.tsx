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
import {
  Component,
  createContext,
  lazy,
  Suspense,
  useContext,
  type LazyExoticComponent,
  type ReactNode,
} from 'react';
import type { ToolCallMessagePartComponent } from '@assistant-ui/react';
import { useApiHolder } from '@backstage/core-plugin-api';
import { assistantToolUiApiRef } from '../../api/AssistantToolUiApi';
import { ToolCallCard } from '../AssistantPage/ToolCallCard';
import { builtInToolUis } from './builtIn';
import type { ToolUiComponent, ToolUiRegistration } from './types';

/** The action ID behind each tool name, as the thread's tool catalogue has it. */
export const ToolUiContext = createContext<{
  actionIds: ReadonlyMap<string, string>;
}>({ actionIds: new Map() });

function globToRegExp(pattern: string): RegExp {
  const source = pattern
    .split('*')
    .map(part => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*');
  return new RegExp(`^${source}$`);
}

function matches(
  registration: ToolUiRegistration,
  toolName: string,
  actionId: string | undefined,
): boolean {
  return registration.tools.some(pattern => {
    const matcher = globToRegExp(pattern);
    return matcher.test(actionId ?? toolName);
  });
}

const loaded = new WeakMap<
  ToolUiRegistration,
  LazyExoticComponent<ToolUiComponent>
>();

function load(registration: ToolUiRegistration) {
  let component = loaded.get(registration);
  if (!component) {
    component = lazy(async () => ({ default: await registration.component() }));
    loaded.set(registration, component);
  }
  return component;
}

/** Shows the generic card when a tool UI fails to load or to render. */
class ToolUiBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { failed: boolean }
> {
  static getDerivedStateFromError() {
    return { failed: true };
  }
  state = { failed: false };
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/**
 * Renders a tool call with the component registered for its tool, wired in the
 * `tools.Fallback` slot. A call with no registered component, one that waits
 * for a decision, one that failed or has no result yet, and one whose component
 * fails to load or to render, shows the generic tool card.
 */
export const ToolUi: ToolCallMessagePartComponent = props => {
  const { actionIds } = useContext(ToolUiContext);
  const registrations =
    useApiHolder().get(assistantToolUiApiRef)?.getRegistrations() ?? [];
  const card = <ToolCallCard {...props} />;
  const settled =
    props.result !== undefined &&
    !props.isError &&
    (!props.approval || props.approval.approved === true);
  if (!settled) {
    return card;
  }
  const actionId = actionIds.get(props.toolName);
  const registration = [...registrations, ...builtInToolUis].find(candidate =>
    matches(candidate, props.toolName, actionId),
  );
  if (!registration) {
    return card;
  }
  const Loaded = load(registration);
  return (
    <ToolUiBoundary fallback={card}>
      <Suspense fallback={card}>
        <Loaded {...props} />
      </Suspense>
    </ToolUiBoundary>
  );
};
