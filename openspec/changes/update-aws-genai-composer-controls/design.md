## Context

The composer in `AssistantPage/Composer.tsx` is shared by the Assistant page and
the chat modal. It renders Send as a Backstage UI `ButtonIcon` (primary,
`RiSendPlane2Line`) and, while a run is in flight, a secondary destructive
`Button` reading "Cancel" inside `ComposerPrimitive.Cancel`. The floating chat
modal trigger in `ChatModal/ChatModalHost.tsx` is a primary `Button` reading
"Ask" with `RiSparklingLine`, or `RiLoader4Line` while running, positioned by the
`.trigger` class of `ChatModal.module.css`.

Backstage UI 0.20 `ButtonIcon` takes `variant`, `size` and `icon` but no
`destructive` option. The theme provides `--bui-radius-full` and
`--bui-fg-danger`.

## Goals / Non-Goals

**Goals:**

- The three controls are round icon-only `ButtonIcon`s with the accessible names
  "Ask the assistant", "Send" and "Stop".
- Colors and radius come from theme tokens, so light and dark themes keep working.

**Non-Goals:**

- Changing the historical chat page's send button or the edit form's "Send
  edited message" button.
- Changing what Stop does. `ComposerPrimitive.Cancel` keeps handling it.

## Decisions

**Keep Backstage UI `ButtonIcon` and round it with a CSS module class.** A
`.round` class sets `border-radius: var(--bui-radius-full)`. Alternative: a
custom `<button>` styled from scratch. That would lose the focus ring, pressed
and disabled states, and the `isDisabled` handling that `ComposerPrimitive.Send`
relies on.

**Stop is a secondary `ButtonIcon` colored by a `.stop` class.** The class sets
`color: var(--bui-fg-danger)` so the icon takes the danger color, matching the
red of today's Cancel. A primary variant would fill the button with the accent
color and compete with Send. Alternative: keep the destructive `Button` with only
an icon. `Button` without text needs extra overrides to become round, while
`ButtonIcon` is the icon-only component of the library.

**Icons:** `RiArrowUpLine` for Send, `RiStopCircleLine` for Stop, and the existing
`RiSparklingLine` and `RiLoader4Line` for the trigger. They come from
`@remixicon/react`, already a dependency.

**The trigger keeps its position.** Only the component changes. The `.trigger`
class keeps `position: fixed` and its offsets, and gains the `.round` radius.

## Risks / Trade-offs

- [Icon-only controls depend on their accessible names] → each keeps an
  `aria-label`, and the tests find them by role and name.
- [Renaming "Cancel" to "Stop" breaks adopters' tests that look the button up by
  name] → the changeset says so.
- [`--bui-fg-danger` on a secondary button may lack contrast in a custom theme]
  → it is the token the library uses for destructive text, and the check in the
  tasks covers the default light and dark themes.
