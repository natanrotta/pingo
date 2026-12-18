// Capture once before the router or telemetry sees the fragment. Never persist a credential.
const match = /^#invite=([\w-]{43})$/.exec(window.location.hash);
export let invitation = match?.[1];
if (invitation)
  window.history.replaceState(
    window.history.state,
    "",
    window.location.pathname + window.location.search,
  );
export function dismissInvitation() {
  invitation = undefined;
}
