import test from "node:test";
import assert from "node:assert/strict";
import { assertValidIncidentTransition } from "../dist/services/p0-governance.js";
import { isAllowedSyntheticUrl } from "../dist/services/p2-observability.js";

test("P0 incident state machine enforces valid lifecycle transitions", () => {
  assert.doesNotThrow(() => assertValidIncidentTransition("open", "acknowledged"));
  assert.doesNotThrow(() => assertValidIncidentTransition("open", "mitigated"));
  assert.doesNotThrow(() => assertValidIncidentTransition("acknowledged", "resolved"));
  assert.doesNotThrow(() => assertValidIncidentTransition("resolved", "open"));

  assert.throws(() => assertValidIncidentTransition("open", "open"), /Invalid incident state transition/);
  assert.throws(() => assertValidIncidentTransition("resolved", "mitigated"), /Invalid incident state transition/);
  assert.throws(() => assertValidIncidentTransition("acknowledged", "open"), /Invalid incident state transition/);
});

test("P2 synthetic URL validator enforces strict SSRF allowlist", () => {
  assert.equal(isAllowedSyntheticUrl("https://insight.arsdatascience.com.br"), true);
  assert.equal(isAllowedSyntheticUrl("https://factory.arsdatascience.com/health"), true);
  assert.equal(isAllowedSyntheticUrl("http://127.0.0.1:4001/health"), true);

  assert.equal(isAllowedSyntheticUrl("http://169.254.169.254/latest/meta-data/"), false);
  assert.equal(isAllowedSyntheticUrl("https://evil.example.com"), false);
  assert.equal(isAllowedSyntheticUrl("file:///etc/passwd"), false);
});
