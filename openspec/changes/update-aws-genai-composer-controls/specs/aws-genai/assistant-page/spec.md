## MODIFIED Requirements

### Requirement: Run lifecycle and streamed completion

While a run is in flight the page SHALL indicate that the assistant is working
and SHALL offer a way to stop it, and SHALL keep that indication visible until the
run completes, fails or is stopped.

The composer of the Assistant page and of the chat modal SHALL offer a round,
icon-only send control showing an up arrow, with the accessible name "Send",
disabled while the prompt is empty. While a run is in flight the send control
SHALL be replaced by a round, icon-only stop control showing a stop icon in the
theme's danger color, with the accessible name "Stop".

The assistant reply SHALL be rendered incrementally as fragments arrive, in
arrival order, so the rendered text at any moment equals the fragments received so
far. The turn SHALL be marked as still running while fragments arrive and as
complete once the run terminates without failure. Once complete, the reply's
markdown SHALL be rendered as formatted text.

#### Scenario: A run is in progress

- **WHEN** a prompt has been submitted and no reply fragment has arrived yet
- **THEN** the page shows a running indication and the composer shows the Stop
  control in place of Send

#### Scenario: Send is unavailable for an empty prompt

- **WHEN** the composer holds no text and no run is in flight
- **THEN** the round Send control is shown and disabled

#### Scenario: A reply renders incrementally

- **WHEN** reply fragments arrive one after another
- **THEN** the assistant turn grows as each fragment arrives, remains marked as
  running, and its text equals the fragments received so far

#### Scenario: A run completes

- **WHEN** the run ends without reporting a failure
- **THEN** the running indication clears, the assistant turn is marked complete,
  its markdown is rendered as formatted text, and the composer shows Send again

#### Scenario: A run is stopped

- **WHEN** the user activates the Stop control during a run
- **THEN** the request is abandoned, the running indication clears, the partial
  assistant turn stays on screen marked as stopped, and the user can submit again
