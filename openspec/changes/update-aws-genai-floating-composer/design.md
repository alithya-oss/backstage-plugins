## Context

`Thread.tsx` renders the conversation in a scrolling `ThreadPrimitive.Viewport`
whose `.column` is at most `48rem` wide and centered. The composer sits in
`.floating`, absolutely positioned over the bottom of the thread root, and
`.floatingInner` is also at most `48rem` wide and centered, so the composer is as
wide as the text. The viewport keeps `12rem` of bottom padding so the last
message clears the composer. `Composer.module.css` gives the composer's `.root`
the opaque `--bui-bg-neutral-1` background. The chat modal renders the same
`Thread` and `Composer`.

Editing a user message uses assistant-ui's edit composer: `ActionBarPrimitive.Edit`
calls the message composer's `beginEdit()`, the thread then renders
`UserEditComposer` in place of the message, and `BranchAction` hides Edit when
the message's metadata says `canBranch: false`.

## Goals / Non-Goals

**Goals:**

- One CSS change applies the inset and blur to the page and the modal.
- The Up arrow shortcut goes through the same edit composer as the Edit button.

**Non-Goals:**

- Terminal-style recall of earlier prompts into the composer.
- Editing any message other than the last user message of the shown branch.

## Decisions

**Inset with `ch` on the floating container.** `.floatingInner` gets
`width: calc(min(48rem, 100%) - 8ch)`, which keeps it centered under the
`48rem` column and four characters narrower on each side, at any width. `ch` is
measured in the composer's own font, so the inset follows the text size.
Alternative: a fixed pixel margin, which would not track the font.

**Translucency with `color-mix` and `backdrop-filter`.** The composer's `.root`
background becomes `color-mix(in srgb, var(--bui-bg-neutral-1) 72%,
transparent)` with `backdrop-filter: blur(12px)`. Both derive from the theme
token, so light and dark themes keep their own color. Where `backdrop-filter` is
not supported the background is simply translucent; the text behind stays
readable as the composer is still mostly opaque.

**The notice under the composer gets the same background.** The notice sits
below the composer, outside its box, so text scrolling behind it collided with
it. It becomes a centered pill with the composer's translucent, blurred
background. Alternative: an opaque band across the bottom, which would hide the
ends of the lines the inset keeps visible.

**The scroll-to-bottom arrow sits further above the composer.** Its gap grows
from `--bui-space-2` to `--bui-space-6`, so it no longer crowds the composer's
top edge now that the text behind the composer shows through.

**The shortcut calls `beginEdit()` on the last user message.** `Composer.tsx`
passes an `onKeyDown` handler to `ComposerPrimitive.Input`. On a plain Up arrow,
not during IME composition, with an empty composer and no run in flight, it
looks up the last message with the `user` role in `aui.thread.getState().messages`,
checks the same `canBranch !== false` rule as `BranchAction`, calls
`aui.thread.message({ id }).composer().beginEdit()` and prevents the default
action. Otherwise it returns and the key behaves as usual. Alternative:
assistant-ui's experimental `unstable_useComposerInputHistory`, which recalls the
text into the composer and sends it as a new message rather than a new version.
It does not match the requested behavior and its API may change.

**The edit field takes the focus when it opens.** `EditComposer` focuses its
input from an effect when it mounts, so the keyboard user can type at once. The
form only opens on a user request, Edit or the Up arrow, so this does not move
the focus unasked. The lint rule against `autoFocus` rules out the attribute
itself. This also focuses the field after a click on Edit.

## Risks / Trade-offs

- [Blurred text behind a translucent composer lowers the contrast of the input
  text] → the background stays at 72% of the theme surface, and the theme check
  in the tasks covers light and dark.
- [The shortcut steals the Up arrow from a user who wants to move the caret] → it
  acts only when the composer is empty, where the caret cannot move up.
- [Focusing the edit field moves the focus away from the Edit button] → the
  edit form is what the user asked for, and Cancel returns to the message.
